<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Services\Push\ReminderPreferences;
use App\Services\Review\HabitScheduleHistory;
use App\Services\Review\SundayWeekSummary;
use DateTimeImmutable;
use DateTimeZone;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

final class FlexibleGoalsAndDateBoundsTest extends TestCase
{
    use RefreshDatabase;

    private function seedUserAndToken(string $id = 'dddddddd-4444-4444-8444-dddddddddddd', string $email = 'goals@example.com'): string
    {
        $now = now()->utc();
        DB::table('users')->insert([
            'id' => $id,
            'email' => $email,
            'email_verified_at' => $now,
            'password' => Hash::make('secret123'),
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        return (string) $this->postJson('/api/auth/login', [
            'email' => $email,
            'password' => 'secret123',
        ])->assertOk()->json('access_token');
    }

    public function test_user_settings_persists_date_bounds_and_weekly_quota_in_schedule_history(): void
    {
        $userId = 'dddddddd-4444-4444-8444-dddddddddddd';
        $token = $this->seedUserAndToken($userId);

        $habits = [
            [
                'id' => 'gym',
                'name' => 'Gym session',
                'points' => 2,
                'scheduleType' => 'weekly',
                'weeklyTarget' => 3,
                'startsOn' => '2026-12-01',
                'endsOn' => '2027-01-31',
                'days' => [1, 2, 3],
                'daysOfWeek' => [1, 2, 3],
            ],
            [
                'id' => 'walk',
                'name' => 'Walk',
                'points' => 1,
                'scheduleType' => 'daily',
                'weeklyTarget' => 4,
            ],
        ];

        $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/user-settings', [
                'user_id' => $userId,
                'custom_habits' => $habits,
                'weekly_reviews' => ['listSaved' => true],
            ])
            ->assertOk();

        $settings = DB::table('user_settings')->where('user_id', $userId)->first();
        $this->assertNotNull($settings);

        $saved = json_decode((string) $settings->custom_habits, true);
        $this->assertSame('weekly', $saved[0]['scheduleType']);
        $this->assertSame(3, $saved[0]['weeklyTarget']);
        $this->assertSame([], $saved[0]['days']);
        $this->assertSame('2026-12-01', $saved[0]['startsOn']);
        $this->assertSame('2027-01-31', $saved[0]['endsOn']);
        $this->assertArrayNotHasKey('weeklyTarget', $saved[1]);

        $history = HabitScheduleHistory::read($settings);
        $this->assertNotEmpty($history);
        $latestGym = collect($history[count($history) - 1]['habits'])->firstWhere('id', 'gym');
        $this->assertSame(3, $latestGym['weeklyTarget']);
        $this->assertSame('2026-12-01', $latestGym['startsOn']);
        $this->assertSame('2027-01-31', $latestGym['endsOn']);
    }

    public function test_sunday_review_counts_weekly_quotas_honestly_and_respects_bounds_and_skips(): void
    {
        $summary = new SundayWeekSummary();
        $gym = [
            'id' => 'gym',
            'name' => 'Gym',
            'scheduleType' => 'weekly',
            'weeklyTarget' => 3,
        ];
        $history = [['from' => '2026-12-07', 'habits' => [$gym]]];

        // Mid-week Wednesday with 1 kept -> 2 open, 0 missed
        $wed = $summary->summarize(
            [['habit_id' => 'gym', 'completed_on' => '2026-12-07']],
            [$gym],
            '2026-12-09',
            $history,
            '2026-12-09',
        );
        $this->assertSame(1, $wed['completed_slots']);
        $this->assertSame(1, $wed['scheduled_completed_slots']);
        $this->assertSame(2, $wed['open_slots']);
        $this->assertSame(0, $wed['missed_slots']);
        $this->assertSame('Gym', $wed['weekly_goals'][0]['name']);
        $this->assertFalse($wed['weekly_goals'][0]['met']);

        // Saturday with 0 kept -> Sat+Sun (2 active days left) -> 2 open, 1 missed
        $sat = $summary->summarize([], [$gym], '2026-12-12', $history, '2026-12-12');
        $this->assertSame(2, $sat['open_slots']);
        $this->assertSame(1, $sat['missed_slots']);

        // Skipped 5 days caps effective target to 2
        $capped = $gym + ['skippedDates' => ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11']];
        $capReview = $summary->summarize(
            [
                ['habit_id' => 'gym', 'completed_on' => '2026-12-12'],
                ['habit_id' => 'gym', 'completed_on' => '2026-12-13'],
            ],
            [$capped],
            '2026-12-13',
            [['from' => '2026-12-07', 'habits' => [$capped]]],
            '2026-12-13',
        );
        $this->assertSame(2, $capReview['weekly_goals'][0]['effective_target']);
        $this->assertTrue($capReview['weekly_goals'][0]['met']);
        $this->assertSame(0, $capReview['missed_slots']);
    }

    public function test_reminder_scheduler_respects_weekly_quota_completion_and_date_bounds(): void
    {
        $prefs = ReminderPreferences::normalize(['leadMinutes' => 0]);
        $tz = new DateTimeZone('UTC');
        $habits = [
            [
                'id' => 'gym',
                'name' => 'Gym',
                'startTime' => '09:00',
                'isTimed' => true,
                'scheduleType' => 'weekly',
                'weeklyTarget' => 3,
            ],
            [
                'id' => 'future',
                'name' => 'Future stretch',
                'startTime' => '09:00',
                'isTimed' => true,
                'scheduleType' => 'daily',
                'startsOn' => '2026-12-10',
            ],
            [
                'id' => 'ended',
                'name' => 'Ended sprint',
                'startTime' => '09:00',
                'isTimed' => true,
                'scheduleType' => 'daily',
                'endsOn' => '2026-12-03',
            ],
        ];

        $friday9 = new DateTimeImmutable('2026-12-04 09:00:00', $tz);
        $dueBefore = ReminderPreferences::dueItemsForMinute($habits, $prefs, [
            '2026-11-30' => ['gym' => true],
            '2026-12-02' => ['gym' => true],
        ], $friday9);
        $this->assertSame(['gym'], array_column($dueBefore, 'habitId'));

        // Cross-month Mon 2026-11-30 + Wed 2026-12-02 + Thu 2026-12-03 meets 3/3 quota -> Friday alert suppressed!
        $dueAfter = ReminderPreferences::dueItemsForMinute($habits, $prefs, [
            '2026-11-30' => ['gym' => true],
            '2026-12-02' => ['gym' => true],
            '2026-12-03' => ['gym' => true],
        ], $friday9);
        $this->assertSame([], $dueAfter);
    }
}
