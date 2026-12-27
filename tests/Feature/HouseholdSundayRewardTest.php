<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Services\Product\ProductTables;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

final class HouseholdSundayRewardTest extends TestCase
{
    private string $today = '2026-11-04';

    protected function setUp(): void
    {
        parent::setUp();

        DB::statement('CREATE TABLE IF NOT EXISTS habit_check_ins (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            habit_id TEXT NOT NULL,
            habit_name TEXT,
            month_key TEXT NOT NULL,
            day INTEGER NOT NULL,
            completed_on DATE NOT NULL,
            points INTEGER NOT NULL DEFAULT 1,
            canonical_key TEXT,
            source TEXT DEFAULT "web",
            created_at TIMESTAMP,
            updated_at TIMESTAMP
        )');
        DB::statement('CREATE TABLE IF NOT EXISTS partner_connections (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            partner_user_id TEXT,
            invite_code TEXT UNIQUE,
            status TEXT DEFAULT "pending",
            alias TEXT,
            permissions TEXT,
            created_at TIMESTAMP,
            updated_at TIMESTAMP
        )');
        DB::statement('CREATE TABLE IF NOT EXISTS user_settings (
            user_id TEXT PRIMARY KEY,
            time_zone TEXT,
            progressive_settings TEXT DEFAULT "{}",
            custom_habits TEXT DEFAULT "[]",
            habit_schedule_history TEXT,
            rewards TEXT DEFAULT "[]",
            reward_ledger TEXT DEFAULT "[]",
            weekly_reviews TEXT DEFAULT "{}",
            enhanced_state TEXT DEFAULT "{}",
            day_type TEXT DEFAULT "home",
            dark_mode BOOLEAN DEFAULT 1,
            created_at TIMESTAMP,
            updated_at TIMESTAMP
        )');
        DB::statement('CREATE TABLE IF NOT EXISTS user_protocols (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            name TEXT,
            archetype TEXT,
            description TEXT,
            wake_time TEXT,
            sleep_time TEXT,
            work_start TEXT,
            work_end TEXT,
            is_active BOOLEAN DEFAULT 1,
            slots TEXT,
            habits TEXT,
            created_at TIMESTAMP,
            updated_at TIMESTAMP
        )');
        (new ProductTables())->ensure();
    }

    public function test_stranger_cannot_read_a_household_day(): void
    {
        $this->connect('pair-accepted', 'usr_alice', 'usr_bob', 'connected');

        $this->withHeader('Authorization', 'Bearer '.$this->createMockJwt('usr_carol'))
            ->getJson('/api/household-day?date='.$this->today.'&partner_user_id=usr_alice')
            ->assertStatus(403)
            ->assertJsonPath('error', 'Forbidden');
    }

    public function test_pending_partner_row_grants_nothing_and_is_not_modified(): void
    {
        DB::table('partner_connections')->insert([
            'id' => 'pending-row',
            'user_id' => 'usr_alice',
            'partner_user_id' => null,
            'invite_code' => 'PENDING-CODE',
            'status' => 'pending',
            'alias' => 'Waiting',
            'permissions' => '{}',
            'created_at' => '2026-10-01 00:00:00',
            'updated_at' => '2026-10-01 00:00:00',
        ]);
        $before = (array) DB::table('partner_connections')->where('id', 'pending-row')->first();

        $token = $this->createMockJwt('usr_bob');
        $this->withHeader('Authorization', 'Bearer '.$token)
            ->getJson('/api/household-day?date='.$this->today)
            ->assertStatus(403);

        $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/household-day', [
                'date' => $this->today,
                'day_type' => 'home',
                'anchors' => ['evening-check'],
                'partner_user_id' => 'usr_alice',
            ])
            ->assertStatus(403);

        $after = (array) DB::table('partner_connections')->where('id', 'pending-row')->first();
        $this->assertSame($before, $after);
        $this->assertSame('pending', $after['status']);
        $this->assertSame(0, DB::table('household_days')->count());
    }

    public function test_accepted_pair_sees_today_status_only(): void
    {
        $this->travelTo(\Illuminate\Support\Carbon::parse('2026-11-04 01:30:00', 'UTC'));
        DB::table('user_settings')->insert(['user_id' => 'usr_bob', 'time_zone' => 'America/Los_Angeles']);
        $this->connect('pair-live', 'usr_alice', 'usr_bob', 'connected');
        DB::table('habit_check_ins')->insert([
            'id' => 'alice-private',
            'user_id' => 'usr_alice',
            'habit_id' => 'private-habit',
            'habit_name' => 'PRIVATE_HABIT_NAME',
            'month_key' => '2026-11',
            'day' => 4,
            'completed_on' => $this->today,
            'points' => 9,
            'source' => 'web',
            'created_at' => $this->today,
            'updated_at' => $this->today,
        ]);

        $this->withHeader('Authorization', 'Bearer '.$this->createMockJwt('usr_alice'))
            ->postJson('/api/household-day', [
                'date' => $this->today,
                'day_type' => 'home',
                'anchors' => ['evening-check', 'not-a-real-anchor'],
            ])->assertOk();

        $this->withHeader('Authorization', 'Bearer '.$this->createMockJwt('usr_bob'))
            ->postJson('/api/household-day', [
                'date' => '2024-01-01',
                'day_type' => 'office',
                'anchors' => ['evening-check'],
            ])->assertOk()->assertJsonPath('partner.status', 'kept')
                ->assertJsonPath('partner.date', $this->today);

        DB::statement('CREATE TABLE IF NOT EXISTS user_biomarkers (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            log_date DATE,
            notes TEXT
        )');
        DB::statement('CREATE TABLE IF NOT EXISTS user_monthly_states (
            user_id TEXT NOT NULL,
            month_key TEXT NOT NULL,
            state_data TEXT
        )');
        DB::table('user_protocols')->insert([
            'id' => 'secret-protocol',
            'user_id' => 'usr_bob',
            'name' => 'SECRET_PROTOCOL',
            'created_at' => $this->today,
            'updated_at' => $this->today,
        ]);
        DB::table('user_biomarkers')->insert([
            'id' => 'secret-marker',
            'user_id' => 'usr_bob',
            'log_date' => $this->today,
            'notes' => 'SECRET_BIOMARKER',
        ]);
        DB::table('user_monthly_states')->insert([
            'user_id' => 'usr_bob',
            'month_key' => '2026-11',
            'state_data' => 'SECRET_MONTHLY_STATE',
        ]);

        $response = $this->withHeader('Authorization', 'Bearer '.$this->createMockJwt('usr_alice'))
            ->getJson('/api/household-day?date='.$this->today);
        $response->assertOk()
            ->assertJsonPath('date', $this->today)
            ->assertJsonPath('you.status', 'kept')
            ->assertJsonPath('you.day_type', 'home')
            ->assertJsonPath('partner.status', 'not_yet')
            ->assertJsonPath('partner.day_type', null)
            ->assertJsonPath('partner.date', '2026-11-03')
            ->assertJsonPath('your_anchors.0.key', 'evening-check')
            ->assertJsonMissingPath('check_ins')
            ->assertJsonMissingPath('habit_check_ins')
            ->assertJsonMissingPath('user_biomarkers')
            ->assertJsonMissingPath('user_protocols')
            ->assertJsonMissingPath('user_monthly_states');

        $body = $response->getContent();
        $this->assertStringNotContainsString('PRIVATE_HABIT_NAME', $body);
        $this->assertStringNotContainsString('private-habit', $body);
        $this->assertStringNotContainsString('habit_check_ins', $body);
        $this->assertStringNotContainsString('SECRET_PROTOCOL', $body);
        $this->assertStringNotContainsString('SECRET_BIOMARKER', $body);
        $this->assertStringNotContainsString('SECRET_MONTHLY_STATE', $body);
        $this->assertStringNotContainsString('"points"', $body);
        $this->assertStringNotContainsString('habit_id', $body);
        $this->assertSame([], $response->json('shared_anchors'));
        $this->getJson('/api/partner-metrics?partner_user_id=usr_bob&date=2020-01-01')
            ->assertExactJson(['date' => '2026-11-03', 'status' => 'not_yet']);
    }

    public function test_reporting_device_zone_preserves_checklist_revision_and_ownership(): void
    {
        $stamp = '2026-11-01 10:23:00';
        DB::table('user_settings')->insert([
            'user_id' => 'usr_alice', 'custom_habits' => '[{"id":"walk"}]', 'updated_at' => $stamp,
        ]);
        $this->withHeader('Authorization', 'Bearer '.$this->createMockJwt('usr_alice'));
        $this->postJson('/api/user-settings/time-zone', ['time_zone' => 'America/New_York'])->assertOk();
        $this->postJson('/api/user-settings/time-zone', ['time_zone' => 'Invalid/Zone'])->assertUnprocessable();
        $this->postJson('/api/user-settings/time-zone', ['user_id' => 'usr_bob', 'time_zone' => 'UTC'])->assertForbidden();
        $this->assertDatabaseHas('user_settings', [
            'user_id' => 'usr_alice', 'time_zone' => 'America/New_York',
            'custom_habits' => '[{"id":"walk"}]', 'updated_at' => $stamp,
        ]);
    }

    public function test_sunday_review_uses_the_callers_check_ins(): void
    {
        $this->travelTo(Carbon::parse('2026-11-04T12:00:00Z'));
        DB::table('user_settings')->insert([
            'user_id' => 'usr_alice',
            'custom_habits' => json_encode([
                ['id' => 'a', 'name' => 'Morning start'],
                ['id' => 'b', 'name' => 'Evening check'],
            ]),
            'weekly_reviews' => json_encode(['listSaved' => true]),
            'habit_schedule_history' => json_encode([['from' => '2026-11-02', 'habits' => [['id' => 'a'], ['id' => 'b']]]]),
            'created_at' => $this->today,
            'updated_at' => $this->today,
        ]);
        DB::table('user_protocols')->insert([
            'id' => 'proto-alice',
            'user_id' => 'usr_alice',
            'name' => 'Week',
            'habits' => json_encode([
                ['id' => 'protocol-only', 'name' => 'Not the daily list'],
            ]),
            'created_at' => $this->today,
            'updated_at' => $this->today,
        ]);
        foreach ([
            ['id' => 'c1', 'habit_id' => 'a', 'completed_on' => '2026-11-01', 'day' => 1],
            ['id' => 'c2', 'habit_id' => 'a', 'completed_on' => '2026-11-02', 'day' => 2],
            ['id' => 'c3', 'habit_id' => 'a', 'completed_on' => '2026-11-03', 'day' => 3],
            ['id' => 'c4', 'habit_id' => 'b', 'completed_on' => '2026-11-04', 'day' => 4],
        ] as $row) {
            DB::table('habit_check_ins')->insert([
                'id' => $row['id'],
                'user_id' => 'usr_alice',
                'habit_id' => $row['habit_id'],
                'habit_name' => 'Slot',
                'month_key' => '2026-11',
                'day' => $row['day'],
                'completed_on' => $row['completed_on'],
                'points' => 1,
                'source' => 'web',
                'created_at' => $row['completed_on'],
                'updated_at' => $row['completed_on'],
            ]);
        }
        DB::table('habit_check_ins')->insert([
            'id' => 'bob-row',
            'user_id' => 'usr_bob',
            'habit_id' => 'a',
            'habit_name' => 'Other person',
            'month_key' => '2026-11',
            'day' => 4,
            'completed_on' => $this->today,
            'points' => 5,
            'source' => 'web',
            'created_at' => $this->today,
            'updated_at' => $this->today,
        ]);

        $this->withHeader('Authorization', 'Bearer '.$this->createMockJwt('usr_alice'))
            ->getJson('/api/sunday-review?date='.$this->today)
            ->assertOk()
            ->assertJsonPath('completed_slots', 3)
            ->assertJsonPath('missed_slots', 2)
            ->assertJsonPath('open_slots', 1)
            ->assertJsonPath('streak', 4)
            ->assertJsonPath('title', 'Week of 2-4 Nov')
            ->assertJsonPath('share_text', "Week of 2-4 Nov\nCompleted: 3\nOpen today: 1\nMissed: 2\nStreak: 4 days");
    }

    public function test_successful_local_day_edits_preserve_prior_schedule_and_ledger_points(): void
    {
        $this->travelTo(Carbon::parse('2026-12-07T03:45:00Z'));
        $this->withHeader('Authorization', 'Bearer '.$this->createMockJwt('usr_alice'));
        $this->postJson('/api/user-settings/time-zone', ['time_zone' => 'Asia/Kolkata'])->assertOk();
        $habits = [
            ['id' => 'walk', 'name' => 'Walk outside', 'points' => 3, 'scheduleType' => 'daily'],
            ['id' => 'desk', 'name' => 'Clear desk', 'points' => 1, 'scheduleType' => 'weekdays'],
        ];
        $version = $this->postJson('/api/user-settings', ['custom_habits' => $habits, 'weekly_reviews' => ['listSaved' => true]])
            ->assertOk()->assertJsonPath('habit_schedule_history.0.from', '2026-12-07')->json('updated_at');
        DB::table('habit_check_ins')->insert([
            'id' => 'walk-kept', 'user_id' => 'usr_alice', 'habit_id' => 'walk', 'habit_name' => 'Walk outside',
            'day' => 7, 'month_key' => '2026-12', 'completed_on' => '2026-12-07', 'points' => 3,
        ]);

        $this->travelTo(Carbon::parse('2026-12-07T19:15:00Z'));
        $habits[0]['archived'] = true;
        $habits[0]['points'] = 10;
        $habits[1]['scheduleType'] = 'weekends';
        $this->postJson('/api/user-settings', ['expected_updated_at' => $version, 'custom_habits' => $habits])
            ->assertOk()->assertJsonPath('habit_schedule_history.1.from', '2026-12-08');
        $this->postJson('/api/user-settings', ['expected_updated_at' => $version, 'custom_habits' => $habits])
            ->assertConflict();
        $this->getJson('/api/user-settings')->assertOk()->assertJsonCount(2, 'habit_schedule_history');
        $this->getJson('/api/sunday-review?date=2026-12-08')->assertOk()
            ->assertJsonPath('completed_slots', 1)->assertJsonPath('scheduled_completed_slots', 1)
            ->assertJsonPath('missed_slots', 1)->assertJsonPath('open_slots', 0)
            ->assertJsonPath('days.0.scheduled', 2)->assertJsonPath('days.1.scheduled', 0);
        $this->assertSame(3, (int) DB::table('habit_check_ins')->where('id', 'walk-kept')->value('points'));
    }

    public function test_reward_overspend_returns_422_and_balance_ignores_client_input(): void
    {
        $this->givePoints('usr_alice', 3);
        $token = 'Bearer '.$this->createMockJwt('usr_alice');

        $saved = $this->withHeader('Authorization', $token)
            ->postJson('/api/rewards', [
                'balance' => 9999,
                'rewards' => [
                    ['id' => 'tea', 'name' => 'Tea', 'cost' => 10],
                ],
            ]);
        $saved->assertOk()
            ->assertJsonPath('balance', 3)
            ->assertJsonPath('earned', 3)
            ->assertJsonPath('rewards.0.cost_points', 10);

        $this->withHeader('Authorization', $token)
            ->postJson('/api/rewards/tea/redeem')
            ->assertStatus(422)
            ->assertJsonPath('error', 'Not enough points');

        $this->assertSame(0, DB::table('user_reward_redemptions')->count());
        $this->assertSame(3, (int) DB::table('habit_check_ins')->where('user_id', 'usr_alice')->sum('points'));
    }

    public function test_a_second_redeem_cannot_pass_once_the_balance_is_spent(): void
    {
        $this->givePoints('usr_alice', 10);
        $token = 'Bearer '.$this->createMockJwt('usr_alice');
        $this->withHeader('Authorization', $token)
            ->postJson('/api/rewards', [
                'rewards' => [
                    ['id' => 'walk', 'name' => 'Walk', 'cost' => 10],
                ],
            ])
            ->assertOk()
            ->assertJsonPath('balance', 10);

        $this->withHeader('Authorization', $token)
            ->postJson('/api/rewards/walk/redeem')
            ->assertOk()
            ->assertJsonPath('balance', 0)
            ->assertJsonPath('spent', 10);

        $this->withHeader('Authorization', $token)
            ->postJson('/api/rewards/walk/redeem')
            ->assertStatus(422)
            ->assertJsonPath('error', 'Not enough points');

        $this->assertSame(1, DB::table('user_reward_redemptions')->where('user_id', 'usr_alice')->count());
    }

    public function test_redemption_history_preserves_the_name_and_cost_when_a_reward_changes(): void
    {
        $this->givePoints('usr_alice', 20);
        $this->withHeader('Authorization', 'Bearer '.$this->createMockJwt('usr_alice'));
        $this->travelTo(Carbon::parse('2026-12-06T18:45:00Z'));
        $this->postJson('/api/rewards', [
            'rewards' => [['id' => 'book', 'name' => 'Book afternoon', 'cost' => 12]],
        ])->assertOk();

        $this->postJson('/api/rewards/book/redeem')->assertOk()
            ->assertJsonPath('redemptions.0.reward_name', 'Book afternoon')
            ->assertJsonPath('redemptions.0.redeemed_at', '2026-12-06T18:45:00Z');

        $this->postJson('/api/rewards', [
            'rewards' => [['id' => 'book', 'name' => 'New name', 'cost' => 4]],
        ])->assertOk()->assertJsonPath('redemptions.0.reward_name', 'Book afternoon');

        $this->postJson('/api/rewards', ['rewards' => []])->assertOk();
        $this->getJson('/api/rewards')->assertOk()
            ->assertJsonPath('redemptions.0.reward_name', 'Book afternoon')
            ->assertJsonPath('redemptions.0.cost_points', 12)
            ->assertJsonPath('balance', 8);
    }

    public function test_reward_name_migration_backfills_only_the_matching_owners_catalog(): void
    {
        (new ProductTables())->ensure();
        Schema::table('user_reward_redemptions', function (Blueprint $table): void {
            $table->dropColumn('reward_name');
        });
        DB::table('user_reward_items')->insert([
            'id' => 'legacy-book', 'user_id' => 'usr_alice', 'name' => 'Reading break', 'cost_points' => 6,
        ]);
        DB::table('user_reward_redemptions')->insert([
            ['id' => 'owned', 'user_id' => 'usr_alice', 'reward_id' => 'legacy-book', 'cost_points' => 6],
            ['id' => 'unmatched', 'user_id' => 'usr_bob', 'reward_id' => 'legacy-book', 'cost_points' => 6],
        ]);

        $migration = require base_path('src/Application/Infrastructure/Persistence/Migrations/2026_12_12_120000_add_reward_redemption_name.php');
        $migration->up();

        $names = DB::table('user_reward_redemptions')->pluck('reward_name', 'id');
        $this->assertSame('Reading break', $names['owned']);
        $this->assertNull($names['unmatched']);
    }

    public function test_user_cannot_redeem_against_another_users_balance(): void
    {
        $this->givePoints('usr_alice', 50);
        $this->givePoints('usr_bob', 100);
        $this->withHeader('Authorization', 'Bearer '.$this->createMockJwt('usr_bob'))
            ->postJson('/api/rewards', [
                'rewards' => [
                    ['id' => 'bob-book', 'name' => 'Book', 'cost' => 40],
                ],
            ])
            ->assertOk()
            ->assertJsonPath('balance', 100);

        $this->withHeader('Authorization', 'Bearer '.$this->createMockJwt('usr_alice'))
            ->postJson('/api/rewards/bob-book/redeem')
            ->assertStatus(403);

        $this->assertSame(0, DB::table('user_reward_redemptions')->count());
        $this->withHeader('Authorization', 'Bearer '.$this->createMockJwt('usr_bob'))
            ->getJson('/api/rewards')
            ->assertOk()
            ->assertJsonPath('balance', 100);
        $this->withHeader('Authorization', 'Bearer '.$this->createMockJwt('usr_alice'))
            ->getJson('/api/rewards')
            ->assertOk()
            ->assertJsonPath('balance', 50);
    }

    public function test_save_rewards_deduplicates_repeated_client_ids_without_error(): void
    {
        $this->withHeader('Authorization', 'Bearer '.$this->createMockJwt('usr_alice'))
            ->postJson('/api/rewards', [
                'rewards' => [
                    ['id' => 'dup-reward', 'name' => 'Morning espresso', 'cost' => 5],
                    ['id' => 'dup-reward', 'name' => 'Evening walk', 'cost' => 10],
                ],
            ])
            ->assertOk()
            ->assertJsonCount(2, 'rewards');

        $ids = DB::table('user_reward_items')->where('user_id', 'usr_alice')->pluck('id')->all();
        $this->assertContains('dup-reward', $ids);
        $this->assertCount(2, array_unique($ids));
    }

    public function test_reward_favorite_toggle_auth_ownership_and_save_preservation(): void
    {
        $this->givePoints('usr_alice', 10);
        $alice = 'Bearer '.$this->createMockJwt('usr_alice');
        $bob = 'Bearer '.$this->createMockJwt('usr_bob');

        $this->withHeader('Authorization', $alice)
            ->postJson('/api/rewards', [
                'rewards' => [
                    ['id' => 'zeta-treat', 'name' => 'Zeta treat', 'cost' => 4],
                    ['id' => 'alpha-trip', 'name' => 'Alpha trip', 'cost' => 25],
                ],
            ])
            ->assertOk()
            ->assertJsonPath('rewards.0.id', 'alpha-trip')
            ->assertJsonPath('rewards.0.is_favorite', false);

        // Toggle favorite on Zeta -> sorts first immediately
        $this->withHeader('Authorization', $alice)
            ->patchJson('/api/rewards/zeta-treat/favorite', ['is_favorite' => true])
            ->assertOk()
            ->assertJsonPath('rewards.0.id', 'zeta-treat')
            ->assertJsonPath('rewards.0.is_favorite', true)
            ->assertJsonPath('rewards.1.id', 'alpha-trip')
            ->assertJsonPath('rewards.1.is_favorite', false);

        // Validation / 404 / 403 ownership checks
        $this->withHeader('Authorization', $alice)
            ->patchJson('/api/rewards/zeta-treat/favorite', ['is_favorite' => 'maybe'])
            ->assertStatus(422);
        $this->withHeader('Authorization', $alice)
            ->patchJson('/api/rewards/does-not-exist/favorite', ['is_favorite' => true])
            ->assertStatus(404);
        $this->withHeader('Authorization', $bob)
            ->patchJson('/api/rewards/zeta-treat/favorite', ['is_favorite' => false])
            ->assertStatus(403);
        $this->assertTrue((bool) DB::table('user_reward_items')->where('id', 'zeta-treat')->value('is_favorite'));

        // Legacy client omitting is_favorite preserves existing favorite flag
        $this->withHeader('Authorization', $alice)
            ->postJson('/api/rewards', [
                'rewards' => [
                    ['id' => 'zeta-treat', 'name' => 'Zeta treat', 'cost' => 5],
                    ['id' => 'alpha-trip', 'name' => 'Alpha trip', 'cost' => 25],
                ],
            ])
            ->assertOk()
            ->assertJsonPath('rewards.0.id', 'zeta-treat')
            ->assertJsonPath('rewards.0.is_favorite', true)
            ->assertJsonPath('rewards.0.cost_points', 5);

        // Explicit is_favorite: false clears it
        $this->withHeader('Authorization', $alice)
            ->postJson('/api/rewards', [
                'rewards' => [
                    ['id' => 'zeta-treat', 'name' => 'Zeta treat', 'cost' => 5, 'is_favorite' => false],
                ],
            ])
            ->assertOk()
            ->assertJsonPath('rewards.0.is_favorite', false);

        // Redeem returns server-authoritative earned, spent, balance totals
        $this->withHeader('Authorization', $alice)
            ->postJson('/api/rewards/zeta-treat/redeem')
            ->assertOk()
            ->assertJsonPath('earned', 10)
            ->assertJsonPath('spent', 5)
            ->assertJsonPath('balance', 5);
    }

    public function test_reward_kind_create_preserve_on_omit_clear_and_reject_invalid(): void
    {
        $alice = 'Bearer '.$this->createMockJwt('usr_alice_kind');

        $this->withHeader('Authorization', $alice)
            ->postJson('/api/rewards', [
                'rewards' => [
                    ['id' => 'r-rest', 'name' => 'Afternoon tea', 'cost' => 4, 'kind' => 'rest'],
                    ['id' => 'r-active', 'name' => 'Solo walk', 'cost' => 5, 'kind' => 'active'],
                    ['id' => 'r-invalid', 'name' => 'Bad tag', 'cost' => 3, 'kind' => 'other'],
                ],
            ])
            ->assertOk()
            ->assertJsonPath('rewards.0.kind', 'rest')
            ->assertJsonPath('rewards.1.kind', null)
            ->assertJsonPath('rewards.2.kind', 'active');

        // Legacy client omitting kind preserves existing kind values.
        $this->withHeader('Authorization', $alice)
            ->postJson('/api/rewards', [
                'rewards' => [
                    ['id' => 'r-rest', 'name' => 'Afternoon tea', 'cost' => 4],
                    ['id' => 'r-active', 'name' => 'Solo walk', 'cost' => 5],
                ],
            ])
            ->assertOk()
            ->assertJsonPath('rewards.0.kind', 'rest')
            ->assertJsonPath('rewards.1.kind', 'active');

        // Explicit null clears kind cleanly.
        $this->withHeader('Authorization', $alice)
            ->postJson('/api/rewards', [
                'rewards' => [
                    ['id' => 'r-rest', 'name' => 'Afternoon tea', 'cost' => 4, 'kind' => null],
                ],
            ])
            ->assertOk()
            ->assertJsonPath('rewards.0.kind', null);
    }

    private function connect(string $id, string $userId, string $partnerId, string $status): void
    {
        DB::table('partner_connections')->insert([
            'id' => $id,
            'user_id' => $userId,
            'partner_user_id' => $partnerId,
            'invite_code' => $id.'-code',
            'status' => $status,
            'alias' => 'Partner',
            'permissions' => '{}',
            'created_at' => '2026-11-01 00:00:00',
            'updated_at' => '2026-11-01 00:00:00',
        ]);
    }

    private function givePoints(string $userId, int $points): void
    {
        DB::table('habit_check_ins')->insert([
            'id' => $userId.'-points',
            'user_id' => $userId,
            'habit_id' => 'walk',
            'habit_name' => 'Walk',
            'month_key' => '2026-11',
            'day' => 4,
            'completed_on' => $this->today,
            'points' => $points,
            'source' => 'web',
            'created_at' => $this->today,
            'updated_at' => $this->today,
        ]);
    }
}
