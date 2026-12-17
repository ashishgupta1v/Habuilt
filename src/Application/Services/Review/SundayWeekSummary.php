<?php

declare(strict_types=1);

namespace App\Services\Review;

use DateInterval;
use DateTimeImmutable;

final class SundayWeekSummary
{
    /**
     * @param array<int, array{habit_id?: string, completed_on?: string}> $checkIns
     * @param array<int, string|array<string, mixed>> $habitIds
     */
    public function summarize(array $checkIns, array $habitIds, string $today, array $history, string $currentDate): array
    {
        $todayDate = new DateTimeImmutable($today);
        $weekStart = $todayDate->modify('monday this week');
        $done = [];
        foreach ($checkIns as $row) {
            $date = substr((string) ($row['completed_on'] ?? ''), 0, 10);
            $habitId = trim((string) ($row['habit_id'] ?? ''));
            if ($date !== '' && $habitId !== '' && $date <= $today) {
                $done[$date][$habitId] = true;
            }
        }

        $completed = 0;
        $scheduledCompleted = 0;
        $unknownDays = 0;
        $open = 0;
        $missed = 0;
        $days = [];
        for ($offset = 0; $offset < 7; $offset++) {
            $dayDate = $weekStart->add(new DateInterval('P'.$offset.'D'));
            $key = $dayDate->format('Y-m-d');
            $isToday = $key === $today;
            $isFuture = $key > $today;
            $definitions = $key >= $currentDate ? $habitIds : HabitScheduleHistory::onDate($history, $key);
            $scheduled = [];
            foreach ($this->habitEntries($definitions ?? []) as $entry) {
                if (!$entry['archived'] && $this->scheduledOn($entry['definition'], $dayDate)) {
                    $scheduled[$entry['id']] = true;
                }
            }
            $checkInsOnDay = $done[$key] ?? [];
            $dayCompleted = count($checkInsOnDay);
            $dayScheduledCompleted = count(array_intersect_key($scheduled, $checkInsOnDay));
            if (!$isFuture) {
                $completed += $dayCompleted;
                $scheduledCompleted += $dayScheduledCompleted;
                $unknownDays += (int) ($definitions === null);
                $unkept = count($scheduled) - $dayScheduledCompleted;
                if ($isToday) {
                    $open += $unkept;
                } else {
                    $missed += $unkept;
                }
            }

            $days[] = [
                'date' => $key,
                'label' => $dayDate->format('D'),
                'day' => (int) $dayDate->format('j'),
                'scheduled' => count($scheduled),
                'completed' => $dayCompleted,
                'scheduledCompleted' => $dayScheduledCompleted,
                'scheduleKnown' => $definitions !== null,
                'isToday' => $isToday,
                'isFuture' => $isFuture,
            ];
        }

        $streak = 0;
        $cursor = isset($done[$today]) ? $todayDate : $todayDate->sub(new DateInterval('P1D'));
        while (isset($done[$cursor->format('Y-m-d')])) {
            $streak++;
            $cursor = $cursor->sub(new DateInterval('P1D'));
            if ($streak > 3660) {
                break;
            }
        }

        $start = $weekStart->format('Y-m-d');
        $title = $this->weekTitle($start, $today);
        $share = "{$title}\nCompleted: {$completed}\nOpen today: {$open}\nMissed: {$missed}\nStreak: {$streak} days";
        if ($unknownDays > 0) {
            $share .= "\nSchedule history unavailable for {$unknownDays} ".($unknownDays === 1 ? 'day' : 'days');
        }

        return [
            'title' => $title,
            'week_start' => $start,
            'week_end' => $today,
            'completed_slots' => $completed,
            'scheduled_completed_slots' => $scheduledCompleted,
            'unknown_schedule_days' => $unknownDays,
            'open_slots' => $open,
            'missed_slots' => $missed,
            'streak' => $streak,
            'days' => $days,
            'share_text' => $share,
        ];
    }

    /**
     * @param array<string, mixed> $habit
     */
    public function scheduledOn(array $habit, DateTimeImmutable $date): bool
    {
        $dateKey = $date->format('Y-m-d');
        $pausedUntil = is_string($habit['pausedUntil'] ?? null) ? trim($habit['pausedUntil']) : '';
        if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $pausedUntil) === 1 && $dateKey < $pausedUntil) {
            return false;
        }
        $skipped = $habit['skippedDates'] ?? null;
        if (is_array($skipped) && in_array($dateKey, $skipped, true)) {
            return false;
        }
        $dow = (int) $date->format('w');
        $scheduleType = $habit['scheduleType'] ?? $habit['schedule'] ?? null;
        $daysOfWeek = $this->numberList($habit['daysOfWeek'] ?? null);
        $customDays = $this->numberList($habit['customDays'] ?? null);
        if ($customDays === [] && $scheduleType === 'custom') {
            $customDays = $this->numberList($habit['days'] ?? null);
        }
        $days = $this->numberList($habit['days'] ?? null);

        if ($daysOfWeek !== []) {
            return in_array($dow, $daysOfWeek, true);
        }
        if ($scheduleType === 'weekdays') {
            return $dow >= 1 && $dow <= 5;
        }
        if ($scheduleType === 'weekends') {
            return $dow === 0 || $dow === 6;
        }
        if ($scheduleType === 'custom' && $customDays !== []) {
            $customDow = $dow === 0 ? 7 : $dow;

            return in_array($customDow, $customDays, true) || in_array($dow, $customDays, true);
        }
        if (!isset($habit['scheduleType']) && !isset($habit['daysOfWeek']) && $days !== []) {
            return in_array($dow, $days, true);
        }

        return true;
    }

    /**
     * @param array<int, string|array<string, mixed>> $habits
     * @return array<int, array{id: string, archived: bool, definition: array<string, mixed>}>
     */
    private function habitEntries(array $habits): array
    {
        $entries = [];
        foreach ($habits as $habit) {
            if (is_string($habit) || is_int($habit)) {
                $id = trim((string) $habit);
                if ($id === '') {
                    continue;
                }
                $entries[] = ['id' => $id, 'archived' => false, 'definition' => ['id' => $id]];
                continue;
            }
            if (!is_array($habit)) {
                continue;
            }
            $id = trim((string) ($habit['id'] ?? $habit['habit_id'] ?? ''));
            if ($id === '') {
                continue;
            }
            $entries[] = [
                'id' => $id,
                'archived' => ($habit['archived'] ?? false) === true,
                'definition' => $habit,
            ];
        }

        return $entries;
    }

    /**
     * @return array<int, int>
     */
    private function numberList(mixed $value): array
    {
        if (!is_array($value) || $value === []) {
            return [];
        }
        $numbers = [];
        foreach ($value as $item) {
            if (is_int($item) || (is_string($item) && is_numeric($item))) {
                $numbers[] = (int) $item;
            }
        }

        return $numbers;
    }

    private function weekTitle(string $start, string $end): string
    {
        try {
            $startDate = new DateTimeImmutable($start);
            $endDate = new DateTimeImmutable($end);
        } catch (\Throwable) {
            return 'This week';
        }
        if ($startDate->format('Y-m-d') === $endDate->format('Y-m-d')) {
            return 'Week of '.$startDate->format('j M');
        }
        if ($startDate->format('M Y') === $endDate->format('M Y')) {
            return 'Week of '.$startDate->format('j').'-'.$endDate->format('j M');
        }

        return 'Week of '.$startDate->format('j M').'-'.$endDate->format('j M');
    }
}
