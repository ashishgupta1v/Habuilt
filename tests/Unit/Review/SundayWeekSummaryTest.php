<?php

declare(strict_types=1);

namespace Tests\Unit\Review;

use App\Services\Review\SundayWeekSummary;
use PHPUnit\Framework\TestCase;

final class SundayWeekSummaryTest extends TestCase
{
    public function test_counts_only_real_check_ins_and_does_not_miss_future_days(): void
    {
        $summary = (new SundayWeekSummary())->summarize([
            ['habit_id' => 'a', 'completed_on' => '2026-11-01'],
            ['habit_id' => 'a', 'completed_on' => '2026-11-02'],
            ['habit_id' => 'a', 'completed_on' => '2026-11-03'],
            ['habit_id' => 'b', 'completed_on' => '2026-11-04'],
        ], ['a', 'b'], '2026-11-04', [['from' => '2026-11-02', 'habits' => ['a', 'b']]], '2026-11-04');

        self::assertSame('2026-11-02', $summary['week_start']);
        self::assertSame(3, $summary['completed_slots']);
        self::assertSame(1, $summary['open_slots']);
        self::assertSame(2, $summary['missed_slots']);
        self::assertSame(4, $summary['streak']);
        self::assertSame('Week of 2-4 Nov', $summary['title']);
        self::assertSame(
            "Week of 2-4 Nov\nCompleted: 3\nOpen today: 1\nMissed: 2\nStreak: 4 days",
            $summary['share_text'],
        );
    }

    public function test_a_miss_counts_only_on_a_scheduled_day_and_archive_preserves_check_ins(): void
    {
        $summary = (new SundayWeekSummary())->summarize([
            ['habit_id' => 'weekday', 'completed_on' => '2026-11-07'],
            ['habit_id' => 'paused', 'completed_on' => '2026-11-02'],
        ], [
            ['id' => 'weekday', 'name' => 'Desk', 'schedule' => 'weekdays'],
            ['id' => 'paused', 'name' => 'Old stretch', 'schedule' => 'weekdays', 'archived' => true],
        ], '2026-11-07', [
            ['from' => '2026-11-02', 'habits' => [['id' => 'weekday', 'schedule' => 'weekdays']]],
        ], '2026-11-07');

        self::assertSame(5, $summary['missed_slots']);
        self::assertSame(0, $summary['open_slots']);
        self::assertSame(2, $summary['completed_slots']);
        self::assertSame(0, $summary['scheduled_completed_slots']);
        self::assertSame('Week of 2-7 Nov', $summary['title']);
        self::assertStringNotContainsString('Desk', $summary['share_text']);
        self::assertStringNotContainsString('Old stretch', $summary['share_text']);
    }

    public function test_without_a_saved_schedule_missed_slots_stay_zero(): void
    {
        $summary = (new SundayWeekSummary())->summarize([
            ['habit_id' => 'a', 'completed_on' => '2026-11-03'],
            ['habit_id' => 'a', 'completed_on' => '2026-11-03'],
            ['habit_id' => 'b', 'completed_on' => '2026-11-09'],
        ], [], '2026-11-04', [], '2026-11-04');

        self::assertSame(1, $summary['completed_slots']);
        self::assertSame(0, $summary['missed_slots']);
        self::assertSame(0, $summary['open_slots']);
        self::assertSame(1, $summary['streak']);
        self::assertSame(2, $summary['unknown_schedule_days']);
        self::assertCount(7, $summary['days']);
    }

    public function test_returns_seven_day_breakdown_with_today_and_future_flags(): void
    {
        $habits = [
            ['id' => 'a', 'name' => 'Walk', 'schedule' => 'daily'],
            ['id' => 'b', 'name' => 'Read', 'schedule' => 'weekdays'],
        ];
        $summary = (new SundayWeekSummary())->summarize([
            ['habit_id' => 'a', 'completed_on' => '2026-11-02'],
            ['habit_id' => 'b', 'completed_on' => '2026-11-02'],
            ['habit_id' => 'a', 'completed_on' => '2026-11-04'],
        ], $habits, '2026-11-04', [['from' => '2026-11-02', 'habits' => $habits]], '2026-11-04');

        self::assertCount(7, $summary['days']);
        self::assertSame([
            'date' => '2026-11-02',
            'label' => 'Mon',
            'day' => 2,
            'scheduled' => 2,
            'completed' => 2,
            'scheduledCompleted' => 2,
            'scheduleKnown' => true,
            'isToday' => false,
            'isFuture' => false,
        ], $summary['days'][0]);
        self::assertSame(true, $summary['days'][2]['isToday']);
        self::assertSame(1, $summary['days'][2]['completed']);
        self::assertSame(true, $summary['days'][5]['isFuture']);
        self::assertSame(1, $summary['days'][5]['scheduled']);
    }

    public function test_paused_until_and_skipped_dates_auto_resume_without_changing_prior_days(): void
    {
        $habits = [
            ['id' => 'walk', 'name' => 'Walk', 'schedule' => 'daily', 'pausedUntil' => '2026-11-06'],
        ];
        $history = [
            ['from' => '2026-11-02', 'habits' => [['id' => 'walk', 'schedule' => 'daily']]],
            ['from' => '2026-11-04', 'habits' => [['id' => 'walk', 'schedule' => 'daily', 'pausedUntil' => '2026-11-06', 'skippedDates' => ['2026-11-03']]]],
        ];
        $summary = (new SundayWeekSummary())->summarize([
            ['habit_id' => 'walk', 'completed_on' => '2026-11-02'],
        ], $habits, '2026-11-06', $history, '2026-11-06');

        self::assertSame(1, $summary['days'][0]['scheduled']);
        self::assertSame(1, $summary['days'][1]['scheduled']);
        self::assertSame(0, $summary['days'][2]['scheduled']);
        self::assertSame(0, $summary['days'][3]['scheduled']);
        self::assertSame(1, $summary['days'][4]['scheduled']);
        self::assertSame(1, $summary['missed_slots']);
        self::assertSame(1, $summary['open_slots']);
    }
}
