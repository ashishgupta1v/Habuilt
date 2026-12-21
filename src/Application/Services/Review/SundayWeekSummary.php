<?php

declare(strict_types=1);

namespace App\Services\Review;

use App\Services\Product\AppearancePreferences;
use DateInterval;
use DateTimeImmutable;

final class SundayWeekSummary
{
    /**
     * @param array<int, array{habit_id?: string, completed_on?: string}> $checkIns
     * @param array<int, string|array<string, mixed>> $habitIds
     */
    public function summarize(
        array $checkIns,
        array $habitIds,
        string $today,
        array $history,
        string $currentDate,
        string $weekStartDay = 'mon',
    ): array {
        $todayDate = new DateTimeImmutable($today);
        $weekStart = AppearancePreferences::startOfWeek($todayDate, $weekStartDay);
        $done = [];
        foreach ($checkIns as $row) {
            $date = substr((string) ($row['completed_on'] ?? ''), 0, 10);
            $habitId = trim((string) ($row['habit_id'] ?? ''));
            if ($date !== '' && $habitId !== '' && $date <= $today) {
                $done[$date][$habitId] = true;
            }
        }

        $current = $this->summarizeWindow($done, $habitIds, $todayDate, $weekStart, $history, $currentDate);
        $lastWeekStart = $weekStart->sub(new DateInterval('P7D'));
        $lastSameDay = $todayDate->sub(new DateInterval('P7D'));
        $lastSame = $this->summarizeWindow($done, $habitIds, $lastSameDay, $lastWeekStart, $history, $currentDate);
        $lastFullEnd = $lastWeekStart->add(new DateInterval('P6D'));
        $lastFull = $this->summarizeWindow($done, $habitIds, $lastFullEnd, $lastWeekStart, $history, $currentDate);
        $elapsedDays = ((int) $weekStart->diff($todayDate)->days) + 1;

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
        $completed = $current['completed'];
        $open = $current['open'];
        $missed = $current['missed'];
        $unknownDays = $current['unknownDays'];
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
            'scheduled_completed_slots' => $current['scheduledCompleted'],
            'unknown_schedule_days' => $unknownDays,
            'open_slots' => $open,
            'missed_slots' => $missed,
            'streak' => $streak,
            'days' => $current['days'],
            'weekly_goals' => $current['weeklyGoals'],
            'last_week' => [
                'week_start' => $lastWeekStart->format('Y-m-d'),
                'week_end' => $lastSameDay->format('Y-m-d'),
                'elapsed_days' => $elapsedDays,
                'completed_slots' => $lastSame['completed'],
                'scheduled_completed_slots' => $lastSame['scheduledCompleted'],
                'open_slots' => $lastSame['open'],
                'missed_slots' => $lastSame['missed'],
                'unknown_schedule_days' => $lastSame['unknownDays'],
                'full_week_completed_slots' => $lastFull['completed'],
                'full_week_scheduled_completed_slots' => $lastFull['scheduledCompleted'],
            ],
            'habit_comparisons' => $lastSame['byHabit'],
            'share_text' => $share,
        ];
    }

    /**
     * @param array<string, array<string, true>> $done
     * @param array<int, string|array<string, mixed>> $habitIds
     * @param array<int, mixed> $history
     * @return array{
     *   completed: int,
     *   scheduledCompleted: int,
     *   unknownDays: int,
     *   open: int,
     *   missed: int,
     *   days: array<int, array<string, mixed>>,
     *   weeklyGoals: array<int, array<string, mixed>>,
     *   byHabit: array<string, array{kept: int, scheduled: int, missed: int, scheduleKnown: bool}>
     * }
     */
    private function summarizeWindow(
        array $done,
        array $habitIds,
        DateTimeImmutable $anchorDate,
        DateTimeImmutable $weekStart,
        array $history,
        string $currentDate,
    ): array {
        $anchor = $anchorDate->format('Y-m-d');
        $completed = 0;
        $scheduledCompleted = 0;
        $unknownDays = 0;
        $open = 0;
        $missed = 0;
        $days = [];
        $weeklyTrackers = [];
        $byHabit = [];

        for ($offset = 0; $offset < 7; $offset++) {
            $dayDate = $weekStart->add(new DateInterval('P'.$offset.'D'));
            $key = $dayDate->format('Y-m-d');
            $isToday = $key === $anchor;
            $isFuture = $key > $anchor;
            $definitions = $key >= $currentDate ? $habitIds : HabitScheduleHistory::onDate($history, $key);
            $scheduled = [];
            foreach ($this->habitEntries($definitions ?? []) as $entry) {
                if ($entry['archived']) {
                    continue;
                }
                $id = $entry['id'];
                $target = $this->weeklyTarget($entry['definition']);
                if ($target !== null) {
                    if (!isset($weeklyTrackers[$id])) {
                        $weeklyTrackers[$id] = [
                            'id' => $id,
                            'name' => (string) ($entry['definition']['name'] ?? $id),
                            'target' => $target,
                            'activeDays' => 0,
                            'activeDaysLeft' => 0,
                            'scheduleKnown' => $definitions !== null,
                        ];
                    } else {
                        $weeklyTrackers[$id]['target'] = $target;
                        $weeklyTrackers[$id]['scheduleKnown'] = $weeklyTrackers[$id]['scheduleKnown'] && ($definitions !== null);
                        if (isset($entry['definition']['name']) && is_string($entry['definition']['name']) && $entry['definition']['name'] !== '') {
                            $weeklyTrackers[$id]['name'] = $entry['definition']['name'];
                        }
                    }
                    if ($this->activeOn($entry['definition'], $dayDate)) {
                        $weeklyTrackers[$id]['activeDays']++;
                        $keptOnThisDay = !$isFuture && isset($done[$key][$id]);
                        if (($isFuture || $isToday) && !$keptOnThisDay) {
                            $weeklyTrackers[$id]['activeDaysLeft']++;
                        }
                    }
                    continue;
                }
                if ($this->scheduledOn($entry['definition'], $dayDate)) {
                    $scheduled[$id] = true;
                    if (!$isFuture) {
                        if (!isset($byHabit[$id])) {
                            $byHabit[$id] = ['kept' => 0, 'scheduled' => 0, 'missed' => 0, 'scheduleKnown' => true];
                        }
                        $byHabit[$id]['scheduled']++;
                        if (isset($done[$key][$id])) {
                            $byHabit[$id]['kept']++;
                        } elseif (!$isToday) {
                            $byHabit[$id]['missed']++;
                        }
                    }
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

        $weeklyGoals = [];
        foreach ($weeklyTrackers as $id => $tracker) {
            $keptThisWeek = 0;
            for ($offset = 0; $offset < 7; $offset++) {
                $key = $weekStart->add(new DateInterval('P'.$offset.'D'))->format('Y-m-d');
                if ($key <= $anchor && isset($done[$key][$id])) {
                    $keptThisWeek++;
                }
            }
            $target = $tracker['target'];
            $effectiveTarget = min($target, max($tracker['activeDays'], min($target, $keptThisWeek)));
            $remaining = max(0, $effectiveTarget - $keptThisWeek);
            $openForHabit = min($remaining, $tracker['activeDaysLeft']);
            $missedForHabit = max(0, $remaining - $tracker['activeDaysLeft']);

            $scheduledCompleted += min($keptThisWeek, $effectiveTarget);
            $open += $openForHabit;
            $missed += $missedForHabit;

            if ($effectiveTarget > 0 || $keptThisWeek > 0) {
                $weeklyGoals[] = [
                    'id' => $id,
                    'name' => $tracker['name'],
                    'target' => $target,
                    'effective_target' => $effectiveTarget,
                    'kept' => $keptThisWeek,
                    'remaining' => $remaining,
                    'open' => $openForHabit,
                    'missed' => $missedForHabit,
                    'met' => $remaining === 0,
                    'active_days_left' => $tracker['activeDaysLeft'],
                ];
                $byHabit[$id] = [
                    'kept' => $keptThisWeek,
                    'scheduled' => $effectiveTarget,
                    'missed' => $missedForHabit,
                    'scheduleKnown' => $tracker['scheduleKnown'],
                ];
            }
        }

        return [
            'completed' => $completed,
            'scheduledCompleted' => $scheduledCompleted,
            'unknownDays' => $unknownDays,
            'open' => $open,
            'missed' => $missed,
            'days' => $days,
            'weeklyGoals' => $weeklyGoals,
            'byHabit' => $byHabit,
        ];
    }

    /**
     * @param array<string, mixed> $habit
     */
    public function weeklyTarget(array $habit): ?int
    {
        $type = $habit['scheduleType'] ?? $habit['schedule'] ?? null;
        if ($type !== 'weekly') {
            return null;
        }
        $raw = $habit['weeklyTarget'] ?? 3;
        $num = is_int($raw) || (is_string($raw) && is_numeric($raw)) ? (int) $raw : 3;

        return max(1, min(6, $num));
    }

    /**
     * @param array<string, mixed> $habit
     */
    public function activeOn(array $habit, DateTimeImmutable $date): bool
    {
        $dateKey = $date->format('Y-m-d');
        $startsOn = is_string($habit['startsOn'] ?? null) ? trim($habit['startsOn']) : '';
        if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $startsOn) === 1 && $dateKey < $startsOn) {
            return false;
        }
        $endsOn = is_string($habit['endsOn'] ?? null) ? trim($habit['endsOn']) : '';
        if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $endsOn) === 1 && $dateKey > $endsOn) {
            return false;
        }
        $pausedUntil = is_string($habit['pausedUntil'] ?? null) ? trim($habit['pausedUntil']) : '';
        if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $pausedUntil) === 1 && $dateKey < $pausedUntil) {
            return false;
        }
        $skipped = $habit['skippedDates'] ?? null;
        if (is_array($skipped) && in_array($dateKey, $skipped, true)) {
            return false;
        }

        return true;
    }

    /**
     * @param array<string, mixed> $habit
     * @param array<string, array<string, true>> $completedByDate
     */
    public function isDueOnDateWithQuota(array $habit, DateTimeImmutable $date, array $completedByDate, string $weekStartDay = 'mon'): bool
    {
        if (!$this->scheduledOn($habit, $date)) {
            return false;
        }
        $target = $this->weeklyTarget($habit);
        if ($target === null) {
            return true;
        }
        $habitId = strtolower(trim((string) ($habit['id'] ?? $habit['habit_id'] ?? '')));
        $dateKey = $date->format('Y-m-d');
        if ($habitId !== '' && isset($completedByDate[$dateKey][$habitId])) {
            return true;
        }
        $weekStart = AppearancePreferences::startOfWeek($date, $weekStartDay);
        $kept = 0;
        $activeDays = 0;
        for ($offset = 0; $offset < 7; $offset++) {
            $day = $weekStart->add(new DateInterval('P'.$offset.'D'));
            $k = $day->format('Y-m-d');
            if ($this->activeOn($habit, $day)) {
                $activeDays++;
            }
            if ($habitId !== '' && isset($completedByDate[$k][$habitId])) {
                $kept++;
            }
        }
        $effectiveTarget = min($target, max($activeDays, min($target, $kept)));

        return $effectiveTarget > 0 && $kept < $effectiveTarget;
    }

    /**
     * @param array<string, mixed> $habit
     */
    public function scheduledOn(array $habit, DateTimeImmutable $date): bool
    {
        if (!$this->activeOn($habit, $date)) {
            return false;
        }
        if ($this->weeklyTarget($habit) !== null) {
            return true;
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
