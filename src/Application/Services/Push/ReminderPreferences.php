<?php

declare(strict_types=1);

namespace App\Services\Push;

use App\Services\Review\SundayWeekSummary;
use DateInterval;
use DateTimeImmutable;
use DateTimeZone;

/**
 * Pure server-side normalization and minute-matching for quiet hours,
 * lead-time offsets, lockscreen name masking, snoozes, and grouped pushes.
 */
final class ReminderPreferences
{
    public const VALID_OFFSETS = [0, 5, 10, 15];

    public static function defaults(): array
    {
        return [
            'leadMinutes' => 0,
            'quietEnabled' => false,
            'quietStart' => '22:00',
            'quietEnd' => '06:00',
            'hideHabitNames' => false,
            'snoozedUntil' => [],
        ];
    }

    /**
     * @return array{
     *   leadMinutes: int,
     *   quietEnabled: bool,
     *   quietStart: string,
     *   quietEnd: string,
     *   hideHabitNames: bool,
     *   snoozedUntil: array<string, array{date: string, epochMs: int}>
     * }
     */
    public static function normalize(mixed $raw): array
    {
        if (is_string($raw)) {
            $decoded = json_decode($raw, true);
            $raw = is_array($decoded) ? $decoded : [];
        }
        if (!is_array($raw)) {
            $raw = [];
        }

        $lead = (int) ($raw['leadMinutes'] ?? 0);
        if (!in_array($lead, self::VALID_OFFSETS, true)) {
            $lead = 0;
        }

        $quietStart = self::normalizeClock($raw['quietStart'] ?? null, '22:00');
        $quietEnd = self::normalizeClock($raw['quietEnd'] ?? null, '06:00');
        $snoozed = [];
        if (isset($raw['snoozedUntil']) && is_array($raw['snoozedUntil'])) {
            foreach ($raw['snoozedUntil'] as $habitId => $entry) {
                $id = trim((string) $habitId);
                if ($id === '' || !is_array($entry)) {
                    continue;
                }
                $date = trim((string) ($entry['date'] ?? ''));
                $epochMs = (int) ($entry['epochMs'] ?? 0);
                if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $date) === 1 && $epochMs > 0) {
                    $snoozed[$id] = ['date' => $date, 'epochMs' => $epochMs];
                }
            }
        }

        return [
            'leadMinutes' => $lead,
            'quietEnabled' => (bool) ($raw['quietEnabled'] ?? false),
            'quietStart' => $quietStart,
            'quietEnd' => $quietEnd,
            'hideHabitNames' => (bool) ($raw['hideHabitNames'] ?? false),
            'snoozedUntil' => $snoozed,
        ];
    }

    public static function normalizeClock(mixed $value, string $fallback): string
    {
        $clock = is_string($value) ? trim($value) : '';
        if (preg_match('/^([01]?\d|2[0-3]):([0-5]\d)$/', $clock, $m) !== 1) {
            return $fallback;
        }

        return sprintf('%02d:%02d', (int) $m[1], (int) $m[2]);
    }

    public static function parseClockMinutes(?string $clock): ?int
    {
        if ($clock === null) {
            return null;
        }
        if (preg_match('/^([01]?\d|2[0-3]):([0-5]\d)$/', trim($clock), $m) !== 1) {
            return null;
        }

        return ((int) $m[1] * 60) + (int) $m[2];
    }

    public static function isMinuteInQuietHours(int $minuteOfDay, bool $enabled, string $start, string $end): bool
    {
        if (!$enabled) {
            return false;
        }
        $startMins = self::parseClockMinutes($start);
        $endMins = self::parseClockMinutes($end);
        if ($startMins === null || $endMins === null || $startMins === $endMins) {
            return false;
        }
        if ($startMins < $endMins) {
            return $minuteOfDay >= $startMins && $minuteOfDay < $endMins;
        }

        return $minuteOfDay >= $startMins || $minuteOfDay < $endMins;
    }

    public static function resolveTimeZone(?string $zone): DateTimeZone
    {
        $candidate = is_string($zone) ? trim($zone) : '';
        if ($candidate !== '' && in_array($candidate, DateTimeZone::listIdentifiers(DateTimeZone::ALL_WITH_BC), true)) {
            return new DateTimeZone($candidate);
        }

        return new DateTimeZone('UTC');
    }

    /**
     * @param array<string, mixed> $habit
     */
    public static function cleanHabitName(array $habit): string
    {
        $raw = trim((string) ($habit['name'] ?? 'Habit'));
        $cleaned = trim((string) preg_replace('/^\d{1,2}:\d{2}\s*/', '', $raw));

        return $cleaned !== '' ? $cleaned : ($raw !== '' ? $raw : 'Habit');
    }

    /**
     * @param array<string, mixed> $habit
     */
    public static function habitStartClock(array $habit): ?string
    {
        if (($habit['isTimed'] ?? true) === false) {
            return null;
        }
        $start = trim((string) ($habit['startTime'] ?? ''));
        if ($start === '' && is_string($habit['time'] ?? null) && self::parseClockMinutes($habit['time']) !== null) {
            $start = $habit['time'];
        }
        if ($start === '' && isset($habit['timing']) && is_array($habit['timing'])) {
            if (($habit['timing'][0] ?? true) === false) {
                return null;
            }
            $start = trim((string) ($habit['timing'][1] ?? ''));
        }
        if ($start === '' && preg_match('/^(\d{1,2}:\d{2})\b/', trim((string) ($habit['name'] ?? '')), $m) === 1) {
            $start = $m[1];
        }
        $mins = self::parseClockMinutes($start);

        return $mins === null ? null : sprintf('%02d:%02d', intdiv($mins, 60), $mins % 60);
    }

    /**
     * @param array<string, mixed> $habit
     * @param array<string, mixed> $prefs
     */
    public static function effectiveLeadMinutes(array $habit, array $prefs): ?int
    {
        if (($habit['reminderMuted'] ?? false) === true) {
            return null;
        }
        $override = $habit['reminderOffsetMinutes'] ?? null;
        if (is_int($override) || (is_string($override) && is_numeric($override))) {
            $num = (int) $override;
            if (in_array($num, self::VALID_OFFSETS, true)) {
                return $num;
            }
        }

        return (int) ($prefs['leadMinutes'] ?? 0);
    }

    /**
     * Returns due habit alert entries for the exact minute represented by $localNow.
     *
     * @param array<int, mixed> $habits
     * @param array<string, mixed> $prefs
     * @param array<string, array<string, true>> $completedByDate dateKey => [lowercasedHabitId => true]
     * @return array<int, array{
     *   habitId: string,
     *   habitName: string,
     *   date: string,
     *   startTime: string,
     *   leadMinutes: int,
     *   snoozed: bool
     * }>
     */
    public static function dueItemsForMinute(
        array $habits,
        array $prefs,
        array $completedByDate,
        DateTimeImmutable $localNow,
        ?int $nowEpochMs = null,
        string $weekStartDay = 'mon',
    ): array {
        $localMinute = ((int) $localNow->format('G') * 60) + (int) $localNow->format('i');
        if (self::isMinuteInQuietHours(
            $localMinute,
            (bool) ($prefs['quietEnabled'] ?? false),
            (string) ($prefs['quietStart'] ?? '22:00'),
            (string) ($prefs['quietEnd'] ?? '06:00'),
        )) {
            return [];
        }

        $nowMinuteBucket = intdiv($nowEpochMs ?? ($localNow->getTimestamp() * 1000), 60000);
        $summary = new SundayWeekSummary();
        $localDateKey = $localNow->format('Y-m-d');
        $todayMidnight = new DateTimeImmutable($localDateKey.' 00:00:00', $localNow->getTimezone());
        $tomorrowMidnight = $todayMidnight->add(new DateInterval('P1D'));
        $due = [];
        $seenIds = [];

        foreach ($habits as $habit) {
            if (!is_array($habit) || ($habit['archived'] ?? false) === true) {
                continue;
            }
            $habitId = trim((string) ($habit['id'] ?? $habit['habit_id'] ?? ''));
            if ($habitId === '') {
                continue;
            }

            $lead = self::effectiveLeadMinutes($habit, $prefs);
            if ($lead === null) {
                continue;
            }

            $snooze = $prefs['snoozedUntil'][$habitId] ?? null;
            if (is_array($snooze) && intdiv((int) ($snooze['epochMs'] ?? 0), 60000) === $nowMinuteBucket) {
                $snoozeDate = (string) ($snooze['date'] ?? $localDateKey);
                if ($snoozeDate === $localDateKey && self::habitStartClock($habit) !== null
                    && $summary->isDueOnDateWithQuota($habit, $todayMidnight, $completedByDate, $weekStartDay) && !isset($completedByDate[$snoozeDate][strtolower($habitId)])) {
                    $due[] = [
                        'habitId' => $habitId,
                        'habitName' => self::cleanHabitName($habit),
                        'date' => $snoozeDate,
                        'startTime' => self::habitStartClock($habit) ?? $localNow->format('H:i'),
                        'leadMinutes' => 0,
                        'snoozed' => true,
                    ];
                    $seenIds[$habitId] = true;
                    continue;
                }
            }

            $startClock = self::habitStartClock($habit);
            $startMins = self::parseClockMinutes($startClock);
            if ($startClock === null || $startMins === null) {
                continue;
            }

            foreach ([$todayMidnight, $tomorrowMidnight] as $candidateDay) {
                $occDate = $candidateDay->format('Y-m-d');
                if (isset($completedByDate[$occDate][strtolower($habitId)])) {
                    continue;
                }
                if (!$summary->isDueOnDateWithQuota($habit, $candidateDay, $completedByDate, $weekStartDay)) {
                    continue;
                }

                $fireAt = $candidateDay
                    ->setTime(intdiv($startMins, 60), $startMins % 60, 0)
                    ->sub(new DateInterval('PT'.$lead.'M'));
                if ($fireAt->format('Y-m-d H:i') === $localNow->format('Y-m-d H:i') && !isset($seenIds[$habitId])) {
                    $due[] = [
                        'habitId' => $habitId,
                        'habitName' => self::cleanHabitName($habit),
                        'date' => $occDate,
                        'startTime' => $startClock,
                        'leadMinutes' => $lead,
                        'snoozed' => false,
                    ];
                    $seenIds[$habitId] = true;
                }
            }
        }

        return $due;
    }

    /**
     * @param array<int, array{habitId: string, habitName: string, date: string, startTime: string, leadMinutes: int, snoozed: bool}> $dueItems
     * @param array<string, mixed> $prefs
     * @return array<string, mixed>
     */
    public static function buildPushPayload(
        array $dueItems,
        array $prefs,
        string $userId,
        PushActionTokenService $signer,
        DateTimeImmutable $localNow,
    ): array {
        $hideNames = (bool) ($prefs['hideHabitNames'] ?? false);
        $nowEpoch = $localNow->getTimestamp();
        if (count($dueItems) === 1) {
            $item = $dueItems[0];
            $time = $item['startTime'];
            $title = $hideNames
                ? ($time !== '' ? "Scheduled habit at {$time}" : 'Scheduled habit')
                : ($time !== '' ? "{$item['habitName']} at {$time}" : $item['habitName']);
            $body = $item['snoozed']
                ? 'Snoozed reminder.'
                : ($item['leadMinutes'] > 0 ? "Starts in {$item['leadMinutes']} min." : 'Starts now.');

            return [
                'ownerId' => $userId,
                'title' => $title,
                'body' => $body,
                'tag' => "habuilt-habit-{$item['habitId']}-".(int) substr($item['date'], -2),
                'habitId' => $item['habitId'],
                'habitName' => $hideNames ? 'Scheduled habit' : $item['habitName'],
                'day' => (int) substr($item['date'], -2),
                'completedOn' => $item['date'],
                'isGrouped' => false,
                'url' => '/?tab=today',
                'markToken' => $signer->sign($userId, $item['habitId'], $item['date'], 'mark-done', '', $nowEpoch),
                'snoozeToken' => $signer->sign($userId, $item['habitId'], $item['date'], 'snooze', '', $nowEpoch),
            ];
        }

        $first = $dueItems[0];
        $extra = count($dueItems) - 1;
        $clock = $first['startTime'] !== '' ? $first['startTime'] : $localNow->format('H:i');
        $title = $hideNames
            ? count($dueItems)." scheduled habits at {$clock}"
            : "{$first['habitName']} + {$extra} more at {$clock}";

        return [
            'ownerId' => $userId,
            'title' => $title,
            'body' => 'Scheduled now. Open Habuilt to check in.',
            'tag' => 'habuilt-group-'.$localNow->format('Y-m-d-H-i'),
            'habitId' => $first['habitId'],
            'habitName' => $title,
            'day' => (int) substr($first['date'], -2),
            'completedOn' => $first['date'],
            'isGrouped' => true,
            'url' => '/?tab=today',
        ];
    }
}
