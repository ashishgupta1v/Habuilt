<?php

declare(strict_types=1);

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

final class HabitStackingTest extends TestCase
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

    public function test_habit_definitions_sanitize_stacking_links_break_cycles_and_whitelist_delays(): void
    {
        $userId = '33333333-9999-4999-8999-333333333333';
        $token = $this->seedUserAndToken($userId, 'stacking@example.com');

        $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/user-settings', [
                'custom_habits' => [
                    ['id' => 'anchor', 'name' => 'Morning coffee', 'points' => 1, 'scheduleType' => 'daily'],
                    ['id' => 'child-ok', 'name' => 'Drink water', 'points' => 1, 'afterHabitId' => '  anchor  ', 'followUpDelayMinutes' => 5],
                    ['id' => 'child-bad-delay', 'name' => 'Vitamins', 'points' => 1, 'afterHabitId' => 'anchor', 'followUpDelayMinutes' => 7],
                    ['id' => 'child-orphan', 'name' => 'Orphan', 'points' => 1, 'afterHabitId' => 'missing-id', 'followUpDelayMinutes' => 15],
                    ['id' => 'child-self', 'name' => 'Self', 'points' => 1, 'afterHabitId' => 'child-self', 'followUpDelayMinutes' => 0],
                    ['id' => 'old-parent', 'name' => 'Old', 'points' => 1, 'archived' => true],
                    ['id' => 'child-archived-parent', 'name' => 'Child of archived', 'points' => 1, 'afterHabitId' => 'old-parent', 'followUpDelayMinutes' => 5],
                    // 3-node cycle must be broken cleanly.
                    ['id' => 'cyc-1', 'name' => 'C1', 'points' => 1, 'afterHabitId' => 'cyc-3', 'followUpDelayMinutes' => 5],
                    ['id' => 'cyc-2', 'name' => 'C2', 'points' => 1, 'afterHabitId' => 'cyc-1'],
                    ['id' => 'cyc-3', 'name' => 'C3', 'points' => 1, 'afterHabitId' => 'cyc-2'],
                ],
                'weekly_reviews' => ['listSaved' => true],
            ])->assertOk();

        $saved = $this->withHeader('Authorization', 'Bearer '.$token)
            ->getJson('/api/user-settings')
            ->assertOk()
            ->json('custom_habits');

        $byId = [];
        foreach ($saved as $h) {
            $byId[$h['id']] = $h;
        }

        $this->assertSame('anchor', $byId['child-ok']['afterHabitId']);
        $this->assertSame(5, $byId['child-ok']['followUpDelayMinutes']);

        $this->assertSame('anchor', $byId['child-bad-delay']['afterHabitId']);
        $this->assertArrayNotHasKey('followUpDelayMinutes', $byId['child-bad-delay']);

        $this->assertArrayNotHasKey('afterHabitId', $byId['child-orphan']);
        $this->assertArrayNotHasKey('followUpDelayMinutes', $byId['child-orphan']);

        $this->assertArrayNotHasKey('afterHabitId', $byId['child-self']);
        $this->assertArrayNotHasKey('afterHabitId', $byId['child-archived-parent']);
        $this->assertArrayNotHasKey('followUpDelayMinutes', $byId['child-archived-parent']);

        // Confirm cycle is broken: cyc-1 is cleared while remaining valid DAG links survive.
        $this->assertArrayNotHasKey('afterHabitId', $byId['cyc-1']);
        $this->assertArrayNotHasKey('followUpDelayMinutes', $byId['cyc-1']);
        $this->assertSame('cyc-1', $byId['cyc-2']['afterHabitId']);
        $this->assertSame('cyc-2', $byId['cyc-3']['afterHabitId']);

        // Verify /api/account-export preserves stacking metadata for portability.
        $exported = $this->withHeader('Authorization', 'Bearer '.$token)
            ->getJson('/api/account-export')
            ->assertOk()
            ->json();
        $this->assertStringContainsString('child-ok', json_encode($exported));
        $this->assertStringContainsString('afterHabitId', json_encode($exported));
    }
}
