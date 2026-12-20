<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Services\Product\AppearancePreferences;
use App\Services\Push\ReminderPreferences;
use App\Services\Review\SundayWeekSummary;
use DateTimeImmutable;
use DateTimeZone;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

final class AppearancePreferencesTest extends TestCase
{
    use RefreshDatabase;

    private function seedUserAndToken(
        string $id = '11111111-7777-4777-8777-111111111111',
        string $email = 'appearance@example.com'
    ): string {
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

    public function test_migration_adds_appearance_preferences_column(): void
    {
        $this->assertTrue(Schema::hasColumn('user_settings', 'appearance_preferences'));
    }

    public function test_appearance_endpoints_require_auth_validate_and_preserve_updated_at(): void
    {
        $this->getJson('/api/user-settings/appearance')->assertStatus(401);
        $this->postJson('/api/user-settings/appearance', ['themeMode' => 'dark'])->assertStatus(401);

        $userId = '11111111-7777-4777-8777-111111111111';
        $token = $this->seedUserAndToken($userId);

        // Default unconfigured response
        $this->withHeader('Authorization', 'Bearer '.$token)
            ->getJson('/api/user-settings/appearance')
            ->assertOk()
            ->assertJson([
                'configured' => false,
                'preferences' => [
                    'themeMode' => 'light',
                    'highContrast' => false,
                    'textSize' => 'md',
                    'weekStart' => 'mon',
                ],
            ]);

        // Seed habit list first so we can verify updated_at is not touched by appearance updates.
        $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/user-settings', [
                'user_id' => $userId,
                'custom_habits' => [['id' => 'walk', 'name' => 'Walk', 'points' => 1, 'scheduleType' => 'daily']],
                'weekly_reviews' => ['listSaved' => true],
            ])->assertOk();
        $beforeUpdatedAt = DB::table('user_settings')->where('user_id', $userId)->value('updated_at');

        // Reject invalid enum values
        $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/user-settings/appearance', ['themeMode' => 'oled'])
            ->assertStatus(422);
        $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/user-settings/appearance', ['textSize' => 'xxl'])
            ->assertStatus(422);
        $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/user-settings/appearance', ['weekStart' => 'sat'])
            ->assertStatus(422);

        // Save valid preferences
        $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/user-settings/appearance', [
                'themeMode' => 'dark',
                'highContrast' => true,
                'textSize' => 'xl',
                'weekStart' => 'sun',
            ])
            ->assertOk()
            ->assertJson([
                'success' => true,
                'preferences' => [
                    'themeMode' => 'dark',
                    'highContrast' => true,
                    'textSize' => 'xl',
                    'weekStart' => 'sun',
                ],
            ]);

        // Partial update merges with existing saved values
        $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/user-settings/appearance', [
                'textSize' => 'lg',
            ])
            ->assertOk()
            ->assertJson([
                'success' => true,
                'preferences' => [
                    'themeMode' => 'dark',
                    'highContrast' => true,
                    'textSize' => 'lg',
                    'weekStart' => 'sun',
                ],
            ]);

        // Concurrency token updated_at stays intact!
        $afterUpdatedAt = DB::table('user_settings')->where('user_id', $userId)->value('updated_at');
        $this->assertSame($beforeUpdatedAt, $afterUpdatedAt);

        // Exposed via GET /api/user-settings/appearance, GET /api/user-settings, and /api/account-export
        $this->withHeader('Authorization', 'Bearer '.$token)
            ->getJson('/api/user-settings/appearance')
            ->assertOk()
            ->assertJson([
                'configured' => true,
                'preferences' => ['themeMode' => 'dark', 'highContrast' => true, 'textSize' => 'lg', 'weekStart' => 'sun'],
            ]);

        $settings = $this->withHeader('Authorization', 'Bearer '.$token)
            ->getJson('/api/user-settings')
            ->assertOk()
            ->json();
        $this->assertSame(['themeMode' => 'dark', 'highContrast' => true, 'textSize' => 'lg', 'weekStart' => 'sun'], $settings['appearance_preferences']);

        $export = $this->withHeader('Authorization', 'Bearer '.$token)
            ->getJson('/api/account-export')
            ->assertOk()
            ->json();
        $this->assertStringContainsString('"themeMode":"dark"', (string) ($export['app']['user_settings']['appearance_preferences'] ?? ''));
    }

    public function test_week_start_sunday_aligns_summary_api_and_reminders_without_monday_jump_bug(): void
    {
        $monday = new DateTimeImmutable('2026-12-07 09:00:00', new DateTimeZone('UTC'));
        $sunday = new DateTimeImmutable('2026-12-06 09:00:00', new DateTimeZone('UTC'));
        $this->assertSame('2026-12-06', AppearancePreferences::startOfWeek($monday, 'sun')->format('Y-m-d'));
        $this->assertSame('2026-12-07', AppearancePreferences::startOfWeek($monday, 'mon')->format('Y-m-d'));
        $this->assertSame('2026-11-30', AppearancePreferences::startOfWeek($sunday, 'mon')->format('Y-m-d'));
        $this->assertSame('2026-12-06', AppearancePreferences::startOfWeek($sunday, 'sun')->format('Y-m-d'));

        $gym = [
            'id' => 'gym',
            'name' => 'Gym',
            'startTime' => '09:00',
            'isTimed' => true,
            'scheduleType' => 'weekly',
            'weeklyTarget' => 2,
        ];
        $completed = [
            '2026-12-06' => ['gym' => true],
            '2026-12-07' => ['gym' => true],
        ];
        $tue9 = new DateTimeImmutable('2026-12-08 09:00:00', new DateTimeZone('UTC'));
        $prefs = ReminderPreferences::normalize(['leadMinutes' => 0]);

        // Monday-first: only Mon Dec 7 counted -> Tue Dec 8 alert still fires!
        $dueMon = ReminderPreferences::dueItemsForMinute([$gym], $prefs, $completed, $tue9, null, 'mon');
        $this->assertSame(['gym'], array_column($dueMon, 'habitId'));

        // Sunday-first: Sun Dec 6 + Mon Dec 7 met 2/2 quota -> Tue Dec 8 alert suppressed!
        $dueSun = ReminderPreferences::dueItemsForMinute([$gym], $prefs, $completed, $tue9, null, 'sun');
        $this->assertSame([], $dueSun);

        $summary = new SundayWeekSummary();
        $rows = [
            ['habit_id' => 'gym', 'completed_on' => '2026-12-06'],
            ['habit_id' => 'gym', 'completed_on' => '2026-12-07'],
        ];
        $history = [['from' => '2026-11-30', 'habits' => [$gym]]];
        $this->assertSame('2026-12-07', $summary->summarize($rows, [$gym], '2026-12-08', $history, '2026-12-08', 'mon')['week_start']);
        $this->assertSame(1, $summary->summarize($rows, [$gym], '2026-12-08', $history, '2026-12-08', 'mon')['weekly_goals'][0]['kept']);
        $this->assertSame('2026-12-06', $summary->summarize($rows, [$gym], '2026-12-08', $history, '2026-12-08', 'sun')['week_start']);
        $this->assertSame(2, $summary->summarize($rows, [$gym], '2026-12-08', $history, '2026-12-08', 'sun')['weekly_goals'][0]['kept']);

        // End-to-end GET /api/sunday-review honors saved weekStart = 'sun'
        $userId = '22222222-8888-4888-8888-222222222222';
        $token = $this->seedUserAndToken($userId, 'weekstart@example.com');
        $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/user-settings', [
                'user_id' => $userId,
                'custom_habits' => [$gym],
                'weekly_reviews' => ['listSaved' => true],
            ])->assertOk();
        $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/user-settings/appearance', ['weekStart' => 'sun'])
            ->assertOk();
        $review = $this->withHeader('Authorization', 'Bearer '.$token)
            ->getJson('/api/sunday-review?date=2026-12-08')
            ->assertOk()
            ->json();
        $this->assertSame('2026-12-06', $review['week_start']);
        $this->assertSame('sun', $review['week_start_day']);
    }
}
