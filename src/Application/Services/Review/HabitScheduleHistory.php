<?php

declare(strict_types=1);

namespace App\Services\Review;

use DateTimeZone;

final class HabitScheduleHistory
{
    private const SCHEDULE_FIELDS = [
        'scheduleType',
        'schedule',
        'daysOfWeek',
        'customDays',
        'days',
        'weeklyTarget',
        'startsOn',
        'endsOn',
        'pausedUntil',
        'skippedDates',
    ];

    public static function read(?object $settings): array
    {
        $value = $settings->habit_schedule_history ?? null;
        $history = is_string($value) ? json_decode($value, true) : $value;

        return is_array($history) ? $history : [];
    }

    public static function localDate(?object $settings): string
    {
        $zone = $settings->time_zone ?? 'UTC';
        if (!in_array($zone, DateTimeZone::listIdentifiers(DateTimeZone::ALL_WITH_BC), true)) {
            $zone = 'UTC';
        }

        return now($zone)->toDateString();
    }

    /** Store one change per local date. Names, points, and check-ins are kept in their existing stores. */
    public static function record(?object $settings, array $definitions): array
    {
        $history = self::read($settings);
        $scheduled = [];
        foreach ($definitions as $habit) {
            if (is_string($habit) || is_int($habit)) {
                $habit = ['id' => $habit];
            }
            $rawId = $habit['id'] ?? $habit['habit_id'] ?? null;
            $id = is_string($rawId) || is_int($rawId) ? trim((string) $rawId) : '';
            if ($id === '' || ($habit['archived'] ?? false) === true) {
                continue;
            }
            $schedule = ['id' => $id];
            foreach (self::SCHEDULE_FIELDS as $field) {
                if (!isset($habit[$field])) {
                    continue;
                }
                if (in_array($field, ['pausedUntil', 'startsOn', 'endsOn'], true)) {
                    $dateValue = is_string($habit[$field]) ? trim($habit[$field]) : '';
                    if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $dateValue) === 1) {
                        $schedule[$field] = $dateValue;
                    }
                    continue;
                }
                if ($field === 'weeklyTarget') {
                    if (is_int($habit[$field]) || (is_string($habit[$field]) && is_numeric($habit[$field]))) {
                        $target = (int) $habit[$field];
                        if ($target >= 1 && $target <= 6) {
                            $schedule[$field] = $target;
                        }
                    }
                    continue;
                }
                if ($field === 'skippedDates') {
                    if (is_array($habit[$field])) {
                        $skipped = array_values(array_unique(array_filter(
                            $habit[$field],
                            static fn (mixed $v): bool => is_string($v) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $v) === 1,
                        )));
                        sort($skipped, SORT_STRING);
                        if ($skipped !== []) {
                            $schedule[$field] = $skipped;
                        }
                    }
                    continue;
                }
                $schedule[$field] = $habit[$field];
            }
            $scheduled[$id] = $schedule;
        }
        ksort($scheduled, SORT_STRING);
        $habits = array_values($scheduled);
        $latest = end($history);
        if (($latest['habits'] ?? null) === $habits) {
            return $history;
        }

        // A time-zone change can move the clock back. Keep already closed dates intact.
        $date = max(self::localDate($settings), $latest['from'] ?? '');
        if (($latest['from'] ?? null) === $date) {
            array_pop($history);
        }
        $history[] = ['from' => $date, 'habits' => $habits];

        return $history;
    }

    /** Null means the saved schedule cannot be established for this date. */
    public static function onDate(array $history, string $date): ?array
    {
        for ($index = count($history) - 1; $index >= 0; $index--) {
            if ($history[$index]['from'] <= $date) {
                return $history[$index]['habits'];
            }
        }

        return null;
    }
}
