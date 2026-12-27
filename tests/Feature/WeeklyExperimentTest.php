<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Services\Review\SundayWeekSummary;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

final class WeeklyExperimentTest extends TestCase
{
    use RefreshDatabase;

    private function seedUserAndToken(string $id, string $email): string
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

    public function test_sunday_review_computes_same_elapsed_days_last_week_across_month_boundary(): void
    {
        $habits = [['id' => 'walk', 'name' => 'Walk', 'scheduleType' => 'daily', 'points' => 1]];
        $history = [['from' => '2026-11-23', 'habits' => $habits]];
        $checkIns = [
            ['habit_id' => 'walk', 'completed_on' => '2026-11-23'], // Mon last week
            ['habit_id' => 'walk', 'completed_on' => '2026-11-25'], // Wed last week
            ['habit_id' => 'walk', 'completed_on' => '2026-11-29'], // Sun last week (full week = 3)
            ['habit_id' => 'walk', 'completed_on' => '2026-11-30'], // Mon this week
            ['habit_id' => 'walk', 'completed_on' => '2026-12-01'], // Tue this week
        ];

        $summary = (new SundayWeekSummary())->summarize($checkIns, $habits, '2026-12-02', $history, '2026-12-02', 'mon');

        $this->assertSame('2026-11-23', $summary['last_week']['week_start']);
        $this->assertSame('2026-11-25', $summary['last_week']['week_end']);
        $this->assertSame(3, $summary['last_week']['elapsed_days']);
        $this->assertSame(2, $summary['last_week']['completed_slots']);
        $this->assertSame(3, $summary['last_week']['full_week_completed_slots']);
        $this->assertSame(2, $summary['habit_comparisons']['walk']['kept']);
        $this->assertSame(3, $summary['habit_comparisons']['walk']['scheduled']);
        $this->assertSame(1, $summary['habit_comparisons']['walk']['missed']);
        $this->assertStringNotContainsString('Last week', $summary['share_text']);

        // Sunday week-start shifts the window to Sun Nov 22..Tue Nov 24 vs Sun Nov 29..Tue Dec 1.
        $sunSummary = (new SundayWeekSummary())->summarize($checkIns, $habits, '2026-12-01', $history, '2026-12-01', 'sun');
        $this->assertSame('2026-11-29', $sunSummary['week_start']);
        $this->assertSame('2026-11-22', $sunSummary['last_week']['week_start']);
        $this->assertSame('2026-11-24', $sunSummary['last_week']['week_end']);
        $this->assertSame(3, $sunSummary['last_week']['elapsed_days']);
    }

    public function test_weekly_reviews_sanitizes_experiment_state_caps_history_and_marks_non_blank(): void
    {
        $userId = '22222222-8888-4888-8888-222222222222';
        $token = $this->seedUserAndToken($userId, 'experiment@example.com');

        $history = [];
        for ($i = 1; $i <= 12; $i++) {
            $history[] = [
                'id' => "exp-{$i}",
                'habitId' => 'walk',
                'habitName' => 'Walk',
                'preset' => 'pause_week',
                'summary' => "Run {$i}",
                'startedOn' => '2026-12-01',
                'closedOn' => '2026-12-08',
                'outcome' => 'kept',
            ];
        }

        // Unmarked review with activeExperiment must still persist (not discarded as blank).
        $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/user-settings', [
                'custom_habits' => [['id' => 'walk', 'name' => 'Walk', 'points' => 1, 'scheduleType' => 'daily']],
                'weekly_reviews' => [
                    'activeExperiment' => [
                        'id' => 'exp-live',
                        'habitId' => 'walk',
                        'habitName' => 'Walk',
                        'preset' => 'shift_time',
                        'summary' => 'Move start to 08:00',
                        'startedOn' => '2026-12-09',
                        'weekStartDay' => 'mon',
                        'baseline' => ['kept' => 2, 'scheduled' => 3, 'missed' => 1, 'scheduleKnown' => true],
                        'before' => ['startTime' => ['present' => true, 'value' => '07:00'], 'hacked' => ['present' => true, 'value' => 'bad']],
                        'after' => ['startTime' => ['present' => true, 'value' => '08:00']],
                        'addedSkippedDates' => ['2026-12-10', 'not-a-date'],
                    ],
                    'experimentHistory' => $history,
                ],
            ])->assertOk();

        $saved = $this->withHeader('Authorization', 'Bearer '.$token)
            ->getJson('/api/user-settings')
            ->assertOk()
            ->json('weekly_reviews');

        $this->assertSame('exp-live', $saved['activeExperiment']['id']);
        $this->assertArrayNotHasKey('hacked', $saved['activeExperiment']['before']);
        $this->assertSame(['2026-12-10'], $saved['activeExperiment']['addedSkippedDates']);
        $this->assertCount(10, $saved['experimentHistory']);

        // Invalid preset is dropped safely.
        $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/user-settings', [
                'expected_updated_at' => $this->withHeader('Authorization', 'Bearer '.$token)->getJson('/api/user-settings')->json('updated_at'),
                'weekly_reviews' => [
                    'listSaved' => true,
                    'activeExperiment' => [
                        'id' => 'bad',
                        'habitId' => 'walk',
                        'preset' => 'delete_everything',
                        'startedOn' => '2026-12-09',
                    ],
                    'experimentHistory' => [],
                ],
            ])->assertOk();

        $cleared = $this->withHeader('Authorization', 'Bearer '.$token)
            ->getJson('/api/user-settings')
            ->assertOk()
            ->json('weekly_reviews');
        $this->assertNull($cleared['activeExperiment']);

        // Verify GET /api/sunday-review excludes experiment summary from share_text and ignores partial rows.
        DB::table('habit_check_ins')->insert([
            [
                'id' => 'ci-full-1',
                'user_id' => $userId,
                'habit_id' => 'walk',
                'habit_name' => 'Walk',
                'month_key' => '2026-11',
                'day' => 30,
                'completed_on' => '2026-11-30',
                'points' => 1,
                'completion_tier' => 'full',
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'id' => 'ci-partial-1',
                'user_id' => $userId,
                'habit_id' => 'walk',
                'habit_name' => 'Walk',
                'month_key' => '2026-12',
                'day' => 1,
                'completed_on' => '2026-12-01',
                'points' => 1,
                'completion_tier' => 'partial',
                'created_at' => now(),
                'updated_at' => now(),
            ],
        ]);
        $api = $this->withHeader('Authorization', 'Bearer '.$token)
            ->getJson('/api/sunday-review?date=2026-12-02')
            ->assertOk()
            ->json();

        $this->assertSame(1, $api['completed_slots']);
        $this->assertArrayHasKey('last_week', $api);
        $this->assertStringNotContainsString('Move start', $api['share_text']);
    }

    public function test_weekly_reviews_sanitizes_r2a_fields_raise_slightly_history_and_quiet_week(): void
    {
        $userId = '33333333-8888-4888-8888-333333333333';
        $token = $this->seedUserAndToken($userId, 'r2a@example.com');

        // Unmarked review with only currentSeason must persist (not dropped as blank).
        $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/user-settings', [
                'custom_habits' => [['id' => 'walk', 'name' => 'Walk', 'points' => 1, 'scheduleType' => 'daily']],
                'weekly_reviews' => [
                    'currentSeason' => str_repeat('s', 95),
                    'reviewedOn' => '2026-12-27',
                    'lastTweakOutcome' => 'partial',
                    'weeklyCommitments' => [
                        ['id' => 'c1', 'text' => 'Walk after lunch', 'bucket' => 'friction', 'status' => 'open', 'repeatCount' => 12],
                        ['id' => 'c2', 'text' => 'Keep phone outside', 'bucket' => 'invalid', 'status' => 'weird', 'repeatCount' => 0],
                        ['id' => 'c3', 'text' => 'Third item must be dropped', 'bucket' => 'tweak', 'status' => 'open', 'repeatCount' => 1],
                    ],
                    'activeExperiment' => [
                        'id' => 'exp-raise',
                        'habitId' => 'walk',
                        'habitName' => 'Walk',
                        'preset' => 'raise_slightly',
                        'summary' => 'Raise target gently from 10 to 15 min',
                        'startedOn' => '2026-12-27',
                        'weekStartDay' => 'mon',
                        'baseline' => ['kept' => 4, 'scheduled' => 5, 'missed' => 1, 'scheduleKnown' => true],
                        'before' => ['targetValue' => ['present' => true, 'value' => 10]],
                        'after' => ['targetValue' => ['present' => true, 'value' => 15]],
                        'addedSkippedDates' => [],
                    ],
                    'experimentHistory' => [
                        [
                            'id' => 'exp-prev-raise',
                            'habitId' => 'walk',
                            'habitName' => 'Walk',
                            'preset' => 'raise_slightly',
                            'summary' => 'Prior raise',
                            'startedOn' => '2026-12-10',
                            'closedOn' => '2026-12-17',
                            'outcome' => 'kept',
                        ],
                    ],
                    'quietWeek' => [
                        'startedOn' => '2026-12-28',
                        'endOn' => '2027-01-03',
                        'includeToday' => false,
                        'coreHabitIds' => ['a', 'b', 'c', 'd'],
                        'pausedDatesByHabit' => [
                            'read' => ['2026-12-29', 'bad-date', '2026-12-28'],
                        ],
                    ],
                ],
            ])->assertOk();

        $saved = $this->withHeader('Authorization', 'Bearer '.$token)
            ->getJson('/api/user-settings')
            ->assertOk()
            ->json('weekly_reviews');

        $this->assertSame(80, mb_strlen($saved['currentSeason']));
        $this->assertSame('2026-12-27', $saved['reviewedOn']);
        $this->assertSame('partial', $saved['lastTweakOutcome']);
        $this->assertCount(2, $saved['weeklyCommitments']);
        $this->assertSame(10, $saved['weeklyCommitments'][0]['repeatCount']);
        $this->assertSame('friction', $saved['weeklyCommitments'][0]['bucket']);
        $this->assertSame('tweak', $saved['weeklyCommitments'][1]['bucket']);
        $this->assertSame('open', $saved['weeklyCommitments'][1]['status']);
        $this->assertSame(1, $saved['weeklyCommitments'][1]['repeatCount']);
        $this->assertSame('raise_slightly', $saved['activeExperiment']['preset']);
        $this->assertSame('raise_slightly', $saved['experimentHistory'][0]['preset']);
        $this->assertSame(['a', 'b', 'c'], $saved['quietWeek']['coreHabitIds']);
        $this->assertSame(['2026-12-28', '2026-12-29'], $saved['quietWeek']['pausedDatesByHabit']['read']);
        $this->assertFalse($saved['quietWeek']['includeToday']);
    }
}
