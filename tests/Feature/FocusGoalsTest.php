<?php

declare(strict_types=1);

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

final class FocusGoalsTest extends TestCase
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

    public function test_focus_goal_enforces_single_active_409_validates_links_and_appends_readings(): void
    {
        $aliceId = '44444444-1111-4111-8111-444444444441';
        $bobId = '44444444-2222-4222-8222-444444444442';
        $alice = 'Bearer '.$this->seedUserAndToken($aliceId, 'alice-focus@example.com');
        $bob = 'Bearer '.$this->seedUserAndToken($bobId, 'bob-focus@example.com');

        // Seed Alice's and Bob's habits
        $this->withHeader('Authorization', $alice)->postJson('/api/user-settings', [
            'custom_habits' => [
                ['id' => 'run', 'name' => 'Easy run', 'points' => 2, 'scheduleType' => 'daily'],
                ['id' => 'sleep', 'name' => 'Sleep 7h', 'points' => 1, 'scheduleType' => 'daily'],
            ],
            'weekly_reviews' => ['listSaved' => true],
        ])->assertOk();
        $this->withHeader('Authorization', $bob)->postJson('/api/user-settings', [
            'custom_habits' => [
                ['id' => 'bob-habit', 'name' => 'Bob only', 'points' => 1, 'scheduleType' => 'daily'],
            ],
            'weekly_reviews' => ['listSaved' => true],
        ])->assertOk();

        // Foreign habit ID returns 422
        $this->withHeader('Authorization', $alice)->postJson('/api/focus-goal', [
            'title' => 'Run 10K',
            'kind' => 'numeric',
            'from_value' => 2,
            'to_value' => 10,
            'unit' => 'km',
            'started_on' => '2026-12-01',
            'target_date' => '2027-02-01',
            'linked_habit_ids' => ['bob-habit'],
        ])->assertStatus(422);

        // Create active numeric focus
        $created = $this->withHeader('Authorization', $alice)->postJson('/api/focus-goal', [
            'title' => 'Run 10K',
            'kind' => 'numeric',
            'from_value' => 2,
            'to_value' => 10,
            'unit' => 'km',
            'started_on' => '2026-12-01',
            'target_date' => '2027-02-01',
            'ramp_up' => true,
            'linked_habit_ids' => ['run', 'sleep'],
        ])->assertCreated();
        $created->assertJsonPath('active.title', 'Run 10K');
        $created->assertJsonPath('active.current_value', 2);
        $created->assertJsonCount(1, 'readings');

        // Second active focus returns 409 Conflict
        $this->withHeader('Authorization', $alice)->postJson('/api/focus-goal', [
            'title' => 'Second focus',
            'kind' => 'milestone',
            'started_on' => '2026-12-01',
            'target_date' => '2027-02-01',
            'milestones' => [['label' => 'Draft']],
        ])->assertStatus(409);

        // Reading append updates current_value
        $this->withHeader('Authorization', $alice)->postJson('/api/focus-goal/readings', [
            'value' => 5.5,
            'recorded_on' => '2026-12-15',
        ])->assertOk()
            ->assertJsonPath('active.current_value', 5.5)
            ->assertJsonCount(2, 'readings');

        // Deleting/archiving a linked habit gracefully unlinks it from the active focus
        $version = $this->withHeader('Authorization', $alice)->getJson('/api/user-settings')->json('updated_at');
        $this->withHeader('Authorization', $alice)->postJson('/api/user-settings', [
            'expected_updated_at' => $version,
            'custom_habits' => [
                ['id' => 'sleep', 'name' => 'Sleep 7h', 'points' => 1, 'scheduleType' => 'daily'],
            ],
            'weekly_reviews' => ['listSaved' => true],
        ])->assertOk();

        $this->withHeader('Authorization', $alice)->getJson('/api/focus-goal')
            ->assertOk()
            ->assertJsonPath('active.linked_habit_ids', ['sleep']);

        // Archive frees the active slot; milestone goal can now be created and toggled
        $this->withHeader('Authorization', $alice)->postJson('/api/focus-goal/archive', ['status' => 'achieved'])
            ->assertOk()
            ->assertJsonPath('active', null)
            ->assertJsonPath('history.0.status', 'achieved');

        $msGoal = $this->withHeader('Authorization', $alice)->postJson('/api/focus-goal', [
            'title' => 'Publish guide',
            'kind' => 'milestone',
            'started_on' => '2026-12-27',
            'target_date' => '2027-02-27',
            'milestones' => [['id' => 'ms-1', 'label' => 'Outline', 'due_date' => '2027-01-10']],
        ])->assertCreated();
        $msGoal->assertJsonPath('active.milestones.0.done', false);

        $this->withHeader('Authorization', $alice)->postJson('/api/focus-goal/milestones/ms-1/toggle')
            ->assertOk()
            ->assertJsonPath('active.milestones.0.done', true);
    }

    public function test_focus_sessions_reject_audio_and_gdpr_export_and_delete_cover_all_r4_tables(): void
    {
        $userId = '44444444-3333-4333-8333-444444444443';
        $token = 'Bearer '.$this->seedUserAndToken($userId, 'gdpr-focus@example.com');

        // Seed check-in to confirm points remain immutable
        DB::table('habit_check_ins')->insert([
            'id' => 'ci-keep',
            'user_id' => $userId,
            'habit_id' => 'walk',
            'habit_name' => 'Walk',
            'month_key' => '2026-12',
            'day' => 27,
            'completed_on' => '2026-12-27',
            'points' => 3,
            'completion_tier' => 'full',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        // Reject audio upload
        $this->withHeader('Authorization', $token)->postJson('/api/focus-sessions', [
            'audio' => 'base64-nope',
            'planned_min' => 25,
        ])->assertStatus(422);

        // Save metadata-only session and active focus goal + reading
        $this->withHeader('Authorization', $token)->postJson('/api/focus-sessions', [
            'id' => 'fs-1',
            'planned_min' => 25,
            'actual_min' => 25,
            'completed' => true,
            'goal_text' => 'Write draft',
            'challenge_tag' => 'stretch',
            'attention_tag' => 'steady',
        ])->assertCreated();

        $this->withHeader('Authorization', $token)->postJson('/api/focus-goal', [
            'title' => 'Save emergency fund',
            'kind' => 'numeric',
            'from_value' => 0,
            'to_value' => 5000,
            'unit' => 'USD',
            'started_on' => '2026-12-01',
            'target_date' => '2027-06-01',
        ])->assertCreated();

        $this->withHeader('Authorization', $token)->postJson('/api/focus-goal/readings', [
            'value' => 500,
            'recorded_on' => '2026-12-27',
        ])->assertOk();

        // Check-in points untouched
        $this->assertSame(3, (int) DB::table('habit_check_ins')->where('id', 'ci-keep')->value('points'));

        // Account export includes all 3 new tables
        $export = $this->withHeader('Authorization', $token)->getJson('/api/account-export')->assertOk();
        $export->assertJsonCount(1, 'app.user_focus_goals');
        $export->assertJsonCount(2, 'app.user_focus_readings');
        $export->assertJsonCount(1, 'app.focus_sessions');

        // Delete account wipes all 3 tables cleanly
        $this->withHeader('Authorization', $token)->deleteJson('/api/user-account', [
            'password' => 'secret123',
        ])->assertOk();

        $this->assertSame(0, DB::table('user_focus_goals')->where('user_id', $userId)->count());
        $this->assertSame(0, DB::table('user_focus_readings')->where('user_id', $userId)->count());
        $this->assertSame(0, DB::table('focus_sessions')->where('user_id', $userId)->count());
    }
}
