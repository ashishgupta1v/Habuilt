<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Services\Product\PartnerDay;
use App\Services\Push\ReminderPreferences;
use DateTimeImmutable;
use DateTimeZone;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Illuminate\Support\Carbon;
use Tests\TestCase;

final class QuantitativeAndFloorHabitsTest extends TestCase
{
    use RefreshDatabase;

    private function seedUserAndToken(
        string $id = 'eeeeeeee-5555-4555-8555-eeeeeeeeeeee',
        string $email = 'quant@example.com'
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

    public function test_migration_adds_quantitative_and_floor_check_in_columns(): void
    {
        $this->assertTrue(Schema::hasColumns('habit_check_ins', [
            'progress_value',
            'target_value',
            'unit',
            'completion_tier',
        ]));
    }

    public function test_partial_floor_full_progression_uses_server_owned_tiered_points(): void
    {
        Carbon::setTestNow('2026-12-07 10:00:00');
        try {
        $userId = 'eeeeeeee-5555-4555-8555-eeeeeeeeeeee';
        $token = $this->seedUserAndToken($userId);

        $habits = [
            [
                'id' => 'water',
                'name' => 'Hydrate',
                'points' => 4,
                'scheduleType' => 'daily',
                'trackingMode' => 'count',
                'targetValue' => 2000,
                'unit' => 'ml',
                'stepValue' => 500,
                'floorLabel' => 'One glass',
                'floorValue' => 500,
                // Omit floorPoints -> default ceil(4/2) = 2
            ],
            [
                'id' => 'read',
                'name' => 'Read book',
                'points' => 5,
                'scheduleType' => 'daily',
                'trackingMode' => 'duration',
                'targetValue' => 30,
                'unit' => 'min',
                'stepValue' => 10,
                'floorValue' => 10,
                'floorPoints' => 1, // custom floor points
            ],
            [
                'id' => 'stretch',
                'name' => 'Stretch',
                'points' => 3,
                'scheduleType' => 'daily',
                'floorLabel' => '2-minute neck roll',
            ],
        ];

        $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/user-settings', [
                'user_id' => $userId,
                'custom_habits' => $habits,
                'weekly_reviews' => ['listSaved' => true],
            ])
            ->assertOk();

        // 1. Partial progress stores 0 points and completion_tier = partial
        $partial = $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/habits/check-ins', [
                'user_id' => $userId,
                'habit_id' => 'water',
                'habit_name' => 'Hydrate',
                'month_key' => '2026-12',
                'day' => 7,
                'completed_on' => '2026-12-07',
                'progress_value' => 250,
                'completion_tier' => 'partial',
            ])->assertOk()->json();

        $this->assertSame(0, $partial['points']);
        $this->assertSame('partial', $partial['completion_tier']);
        $this->assertEquals(250, $partial['progress_value']);
        $this->assertEquals(2000, $partial['target_value']);
        $this->assertSame('ml', $partial['unit']);

        // Partial row must be excluded from PartnerDay and Sunday Review kept counts.
        $this->assertSame('not_yet', PartnerDay::current($userId)['status']);
        $reviewPartial = $this->withHeader('Authorization', 'Bearer '.$token)
            ->getJson('/api/sunday-review?date=2026-12-07')
            ->assertOk()
            ->json();
        $this->assertSame(0, $reviewPartial['completed_slots'] ?? 0);

        // 2. Reaching floor upgrades to default ceil(4/2) = 2 pts and counts as kept
        $floor = $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/habits/check-ins', [
                'user_id' => $userId,
                'habit_id' => 'water',
                'habit_name' => 'Hydrate',
                'month_key' => '2026-12',
                'day' => 7,
                'completed_on' => '2026-12-07',
                'progress_value' => 500,
                'completion_tier' => 'floor',
            ])->assertOk()->json();

        $this->assertSame(2, $floor['points']);
        $this->assertSame('floor', $floor['completion_tier']);
        $this->assertSame('kept', PartnerDay::current($userId)['status']);

        // 3. Full target upgrades to 4 pts
        $full = $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/habits/check-ins', [
                'user_id' => $userId,
                'habit_id' => 'water',
                'habit_name' => 'Hydrate',
                'month_key' => '2026-12',
                'day' => 7,
                'completed_on' => '2026-12-07',
                'progress_value' => 2000,
                'completion_tier' => 'full',
            ])->assertOk()->json();

        $this->assertSame(4, $full['points']);
        $this->assertSame('full', $full['completion_tier']);

        // 4. Re-posting without progress/tier keeps existing locked points even if habit price changes
        $habits[0]['points'] = 9;
        $updatedAt = DB::table('user_settings')->where('user_id', $userId)->value('updated_at');
        $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/user-settings', [
                'user_id' => $userId,
                'custom_habits' => $habits,
                'weekly_reviews' => ['listSaved' => true],
                'expected_updated_at' => $updatedAt,
            ])
            ->assertOk();

        $retry = $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/habits/check-ins', [
                'user_id' => $userId,
                'habit_id' => 'water',
                'habit_name' => 'Hydrate',
                'month_key' => '2026-12',
                'day' => 7,
                'completed_on' => '2026-12-07',
            ])->assertOk()->json();
        $this->assertSame(4, $retry['points']);

        // 5. Custom floorPoints respected on duration habit
        $readFloor = $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/habits/check-ins', [
                'user_id' => $userId,
                'habit_id' => 'read',
                'habit_name' => 'Read book',
                'month_key' => '2026-12',
                'day' => 7,
                'completed_on' => '2026-12-07',
                'progress_value' => 10,
                'completion_tier' => 'floor',
            ])->assertOk()->json();
        $this->assertSame(1, $readFloor['points']);
        $this->assertSame('floor', $readFloor['completion_tier']);

        // 6. Binary + floor keeps default ceil(3/2) = 2 pts
        $stretchFloor = $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/habits/check-ins', [
                'user_id' => $userId,
                'habit_id' => 'stretch',
                'habit_name' => 'Stretch',
                'month_key' => '2026-12',
                'day' => 7,
                'completed_on' => '2026-12-07',
                'completion_tier' => 'floor',
            ])->assertOk()->json();
        $this->assertSame(2, $stretchFloor['points']);
        $this->assertSame('floor', $stretchFloor['completion_tier']);

        // 7. GET /api/habits/check-ins exposes the tracking columns cleanly
        $rows = $this->withHeader('Authorization', 'Bearer '.$token)
            ->getJson('/api/habits/check-ins?month_key=2026-12')
            ->assertOk()
            ->json();
        $waterRow = collect($rows)->firstWhere('habit_id', 'water');
        $this->assertSame('full', $waterRow['completion_tier']);
        $this->assertEquals(2000, $waterRow['progress_value']);
        $this->assertEquals(2000, $waterRow['target_value']);
        $this->assertSame('ml', $waterRow['unit']);
        } finally {
            Carbon::setTestNow();
        }
    }

    public function test_reminder_dispatch_command_treats_partial_rows_as_not_yet_kept(): void
    {
        $userId = 'ffffffff-6666-4666-8666-ffffffffffff';
        $this->seedUserAndToken($userId, 'remind-quant@example.com');

        DB::table('user_settings')->insert([
            'user_id' => $userId,
            'custom_habits' => json_encode([
                [
                    'id' => 'walk',
                    'name' => 'Walk',
                    'points' => 2,
                    'isTimed' => true,
                    'startTime' => '09:00',
                    'scheduleType' => 'daily',
                    'trackingMode' => 'duration',
                    'targetValue' => 20,
                    'unit' => 'min',
                ],
            ]),
            'weekly_reviews' => json_encode(['listSaved' => true]),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        // Only a partial row exists today -> should still be due if queried strictly by kept rows.
        DB::table('habit_check_ins')->insert([
            'id' => (string) Str::uuid(),
            'user_id' => $userId,
            'habit_id' => 'walk',
            'habit_name' => 'Walk',
            'month_key' => '2026-12',
            'day' => 7,
            'completed_on' => '2026-12-07',
            'points' => 0,
            'progress_value' => 5,
            'target_value' => 20,
            'unit' => 'min',
            'completion_tier' => 'partial',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $keptRows = DB::table('habit_check_ins')
            ->where('user_id', $userId)
            ->where('completed_on', '2026-12-07')
            ->whereRaw("COALESCE(completion_tier, 'full') <> 'partial'")
            ->pluck('habit_id')
            ->all();

        $due = ReminderPreferences::dueItemsForMinute(
            json_decode((string) DB::table('user_settings')->where('user_id', $userId)->value('custom_habits'), true),
            ReminderPreferences::normalize(['leadMinutes' => 0]),
            $keptRows ? ['2026-12-07' => array_fill_keys($keptRows, true)] : [],
            new DateTimeImmutable('2026-12-07 09:00:00', new DateTimeZone('UTC')),
        );
        $this->assertSame(['walk'], array_column($due, 'habitId'));
    }
}
