<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Services\Product\ProductTables;
use App\Services\Push\PushActionTokenService;
use App\Services\Push\WebPushService;
use App\Services\Push\WebPushTransportInterface;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

final class PartnerRefinementsTest extends TestCase
{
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
            expires_at TIMESTAMP,
            created_at TIMESTAMP,
            updated_at TIMESTAMP
        )');
        DB::statement('CREATE TABLE IF NOT EXISTS user_settings (
            user_id TEXT PRIMARY KEY,
            time_zone TEXT,
            progressive_settings TEXT DEFAULT "{}",
            custom_habits TEXT DEFAULT "[]",
            habit_schedule_history TEXT,
            reminder_preferences TEXT,
            partner_nudges_enabled BOOLEAN DEFAULT 0,
            rewards TEXT DEFAULT "[]",
            reward_ledger TEXT DEFAULT "[]",
            weekly_reviews TEXT DEFAULT "{}",
            enhanced_state TEXT DEFAULT "{}",
            day_type TEXT DEFAULT "home",
            dark_mode BOOLEAN DEFAULT 1,
            created_at TIMESTAMP,
            updated_at TIMESTAMP
        )');
        DB::statement('CREATE TABLE IF NOT EXISTS push_subscriptions (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            auth_session_id TEXT,
            endpoint TEXT NOT NULL,
            endpoint_hash TEXT NOT NULL,
            public_key TEXT NOT NULL,
            auth_token TEXT NOT NULL,
            content_encoding TEXT DEFAULT "aes128gcm",
            last_seen_at TIMESTAMP,
            created_at TIMESTAMP,
            updated_at TIMESTAMP
        )');
        DB::statement('CREATE TABLE IF NOT EXISTS auth_refresh_tokens (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            family_id TEXT NOT NULL,
            token_hash TEXT NOT NULL,
            expires_at TIMESTAMP NOT NULL,
            revoked_at TIMESTAMP,
            created_at TIMESTAMP,
            updated_at TIMESTAMP
        )');
        (new ProductTables())->ensure();
    }

    public function test_invite_expiry_legacy_fallback_and_cancel_invite_safety(): void
    {
        $this->travelTo(Carbon::parse('2026-12-27T10:00:00Z'));
        $alice = 'Bearer '.$this->createMockJwt('usr_alice');
        $bob = 'Bearer '.$this->createMockJwt('usr_bob');

        $this->withHeader('Authorization', $alice)
            ->postJson('/api/partner-connections', ['invite_code' => 'HAB-FRESH1'])
            ->assertOk();

        $rows = $this->withHeader('Authorization', $alice)
            ->getJson('/api/partner-connections')
            ->assertOk()
            ->json();
        $this->assertFalse($rows[0]['is_expired']);
        $this->assertSame('2027-01-03T10:00:00Z', $rows[0]['expires_at']);

        // Cancel pending invite revokes only pending rows
        DB::table('partner_connections')->insert([
            'id' => 'active-pair',
            'user_id' => 'usr_alice',
            'partner_user_id' => 'usr_carol',
            'invite_code' => 'HAB-CONNECTED',
            'status' => 'connected',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $this->withHeader('Authorization', $alice)
            ->postJson('/api/partner-connections/cancel-invite')
            ->assertOk()
            ->assertJsonPath('updated', 1);
        $this->assertSame('revoked', DB::table('partner_connections')->where('invite_code', 'HAB-FRESH1')->value('status'));
        $this->assertSame('connected', DB::table('partner_connections')->where('id', 'active-pair')->value('status'));

        // Expired pending invite (explicit expires_at) returns 410
        DB::table('partner_connections')->insert([
            'id' => 'exp-1',
            'user_id' => 'usr_alice',
            'invite_code' => 'HAB-OLD1',
            'status' => 'pending',
            'expires_at' => Carbon::parse('2026-12-26T09:59:59Z'),
            'created_at' => Carbon::parse('2026-12-19T00:00:00Z'),
            'updated_at' => Carbon::parse('2026-12-19T00:00:00Z'),
        ]);
        $this->withHeader('Authorization', $bob)
            ->postJson('/api/partner-connections/accept', ['invite_code' => 'HAB-OLD1'])
            ->assertStatus(410);

        // Legacy row with null expires_at older than 7 days also returns 410
        DB::table('partner_connections')->insert([
            'id' => 'exp-legacy',
            'user_id' => 'usr_alice',
            'invite_code' => 'HAB-LEGACY',
            'status' => 'pending',
            'expires_at' => null,
            'created_at' => Carbon::parse('2026-12-10T00:00:00Z'),
            'updated_at' => Carbon::parse('2026-12-10T00:00:00Z'),
        ]);
        $this->withHeader('Authorization', $bob)
            ->postJson('/api/partner-connections/accept', ['invite_code' => 'HAB-LEGACY'])
            ->assertStatus(410);
    }

    public function test_partner_signals_status_gates_daily_limits_dismiss_and_preferences(): void
    {
        $this->travelTo(Carbon::parse('2026-12-27T12:00:00Z'));
        $stamp = '2026-12-01 08:00:00';
        DB::table('user_settings')->insert([
            ['user_id' => 'usr_alice', 'time_zone' => 'UTC', 'partner_nudges_enabled' => false, 'updated_at' => $stamp],
            ['user_id' => 'usr_bob', 'time_zone' => 'UTC', 'partner_nudges_enabled' => false, 'updated_at' => $stamp],
        ]);
        DB::table('partner_connections')->insert([
            'id' => 'pair-1',
            'user_id' => 'usr_alice',
            'partner_user_id' => 'usr_bob',
            'invite_code' => 'HAB-PAIR1',
            'status' => 'connected',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $alice = 'Bearer '.$this->createMockJwt('usr_alice');
        $bob = 'Bearer '.$this->createMockJwt('usr_bob');
        $carol = 'Bearer '.$this->createMockJwt('usr_carol');

        // Non-partner refused
        $this->withHeader('Authorization', $carol)
            ->postJson('/api/partner-signals', ['kind' => 'nudge', 'code' => 'check_in'])
            ->assertStatus(403);

        // Invalid code refused
        $this->withHeader('Authorization', $alice)
            ->postJson('/api/partner-signals', ['kind' => 'nudge', 'code' => 'free_text'])
            ->assertStatus(422);

        // Bob has not_yet -> reaction refused, nudge allowed once
        $this->withHeader('Authorization', $alice)
            ->postJson('/api/partner-signals', ['kind' => 'reaction', 'code' => 'nice_work'])
            ->assertStatus(422);
        $nudgeId = $this->withHeader('Authorization', $alice)
            ->postJson('/api/partner-signals', ['kind' => 'nudge', 'code' => 'check_in'])
            ->assertOk()
            ->json('signal.id');
        $this->withHeader('Authorization', $alice)
            ->postJson('/api/partner-signals', ['kind' => 'nudge', 'code' => 'check_in'])
            ->assertStatus(429);

        // Only recipient can dismiss
        $this->withHeader('Authorization', $alice)
            ->postJson("/api/partner-signals/{$nudgeId}/dismiss")
            ->assertStatus(403);
        $this->withHeader('Authorization', $bob)
            ->getJson('/api/partner-signals')
            ->assertOk()
            ->assertJsonPath('incoming.0.id', $nudgeId)
            ->assertJsonPath('incoming.0.code', 'check_in');
        $this->withHeader('Authorization', $bob)
            ->postJson("/api/partner-signals/{$nudgeId}/dismiss")
            ->assertOk();
        $this->withHeader('Authorization', $bob)
            ->getJson('/api/partner-signals')
            ->assertOk()
            ->assertJsonCount(0, 'incoming');

        // Bob marks kept -> nudge refused, reaction allowed and replaceable
        DB::table('habit_check_ins')->insert([
            'id' => 'bob-kept',
            'user_id' => 'usr_bob',
            'habit_id' => 'walk',
            'month_key' => '2026-12',
            'day' => 27,
            'completed_on' => '2026-12-27',
            'points' => 2,
        ]);
        $this->withHeader('Authorization', $alice)
            ->postJson('/api/partner-signals', ['kind' => 'nudge', 'code' => 'check_in'])
            ->assertStatus(422);
        $this->withHeader('Authorization', $alice)
            ->postJson('/api/partner-signals', ['kind' => 'reaction', 'code' => 'nice_work'])
            ->assertOk();
        $this->withHeader('Authorization', $alice)
            ->postJson('/api/partner-signals', ['kind' => 'reaction', 'code' => 'cheering'])
            ->assertOk()
            ->assertJsonPath('signal.code', 'cheering');
        $this->assertSame(1, DB::table('partner_signals')->where('kind', 'reaction')->count());

        // Preferences toggle preserves updated_at
        $this->withHeader('Authorization', $bob)
            ->patchJson('/api/partner-preferences', ['partner_nudges_enabled' => 'invalid'])
            ->assertStatus(422);
        $this->withHeader('Authorization', $bob)
            ->patchJson('/api/partner-preferences', ['partner_nudges_enabled' => true])
            ->assertOk()
            ->assertJsonPath('partner_nudges_enabled', true);
        $this->assertSame($stamp, DB::table('user_settings')->where('user_id', 'usr_bob')->value('updated_at'));
    }

    public function test_partner_push_fires_only_when_opted_in_and_outside_quiet_hours(): void
    {
        $this->travelTo(Carbon::parse('2026-12-27T12:00:00Z'));
        config([
            'habuilt.web_push.public_key' => 'pub-key',
            'habuilt.web_push.private_key' => 'priv-key',
            'habuilt.web_push.subject' => 'mailto:test@example.com',
            'habuilt.web_push.action_secret' => 'secret-key-for-tests',
        ]);

        $sent = [];
        $transport = new class($sent) implements WebPushTransportInterface {
            /** @param array<int, array<string, mixed>> $sent */
            public function __construct(public array &$sent) {}
            public function sendBatch(array $subscriptions, array $payload): array
            {
                $this->sent[] = $payload;
                return array_map(static fn (array $sub): array => [
                    'endpoint' => $sub['endpoint'],
                    'success' => true,
                    'expired' => false,
                    'statusCode' => 201,
                ], $subscriptions);
            }
        };
        $this->app->instance(WebPushService::class, new WebPushService($transport, app(PushActionTokenService::class)));

        DB::table('partner_connections')->insert([
            'id' => 'pair-push',
            'user_id' => 'usr_alice',
            'partner_user_id' => 'usr_bob',
            'invite_code' => 'HAB-PUSH',
            'status' => 'connected',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('auth_refresh_tokens')->insert([
            'id' => 'rt-1',
            'user_id' => 'usr_bob',
            'family_id' => 'fam-1',
            'token_hash' => 'hash-1',
            'expires_at' => now()->addDays(7),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $endpoint = 'https://fcm.googleapis.com/fcm/send/example-endpoint';
        $p256dhKey = hex2bin('046b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c2964fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5');
        $b64url = static fn (string $value): string => rtrim(strtr(base64_encode($value), '+/', '-_'), '=');
        DB::table('push_subscriptions')->insert([
            'id' => 'sub-1',
            'user_id' => 'usr_bob',
            'auth_session_id' => 'fam-1',
            'endpoint' => $endpoint,
            'endpoint_hash' => hash('sha256', $endpoint),
            'public_key' => $b64url((string) $p256dhKey),
            'auth_token' => $b64url(str_repeat('a', 16)),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('user_settings')->insert([
            'user_id' => 'usr_bob',
            'time_zone' => 'UTC',
            'partner_nudges_enabled' => false,
            'reminder_preferences' => json_encode(['quietEnabled' => true, 'quietStart' => '22:00', 'quietEnd' => '07:00']),
        ]);

        $alice = 'Bearer '.$this->createMockJwt('usr_alice');

        // Opted out (default) -> zero push
        $this->withHeader('Authorization', $alice)
            ->postJson('/api/partner-signals', ['kind' => 'nudge', 'code' => 'check_in'])
            ->assertOk();
        $this->assertCount(0, $sent);

        // Opted in, during quiet hours (23:00 UTC) -> zero push
        DB::table('user_settings')->where('user_id', 'usr_bob')->update(['partner_nudges_enabled' => true]);
        DB::table('habit_check_ins')->insert([
            'id' => 'bob-kept-push',
            'user_id' => 'usr_bob',
            'habit_id' => 'PRIVATE_HABIT',
            'month_key' => '2026-12',
            'day' => 27,
            'completed_on' => '2026-12-27',
            'points' => 2,
        ]);
        $this->travelTo(Carbon::parse('2026-12-27T23:00:00Z'));
        $this->withHeader('Authorization', $alice)
            ->postJson('/api/partner-signals', ['kind' => 'reaction', 'code' => 'nice_work'])
            ->assertOk();
        $this->assertCount(0, $sent);

        // Opted in, outside quiet hours (14:00 UTC) -> neutral push sent
        $this->travelTo(Carbon::parse('2026-12-27T14:00:00Z'));
        $this->withHeader('Authorization', $alice)
            ->postJson('/api/partner-signals', ['kind' => 'reaction', 'code' => 'cheering'])
            ->assertOk();
        $this->assertCount(1, $sent);
        $this->assertSame('Your partner sent encouragement.', $sent[0]['body']);
        $this->assertStringNotContainsString('PRIVATE_HABIT', json_encode($sent[0]));
    }

    public function test_partner_permissions_default_migration_is_idempotent_and_preserves_existing_rows(): void
    {
        $legacyPermissions = json_encode(['send_emotes' => true, 'view_habits' => true, 'view_streaks' => true]);
        DB::table('partner_connections')->insert([
            'id' => 'legacy-row',
            'user_id' => 'usr_alice',
            'partner_user_id' => 'usr_bob',
            'invite_code' => 'HAB-PERM1',
            'status' => 'connected',
            'permissions' => $legacyPermissions,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $migration = require base_path('src/Application/Infrastructure/Persistence/Migrations/2026_12_27_180000_reset_partner_permissions_default.php');
        $migration->up();
        $migration->up();
        $migration->down();

        $stored = DB::table('partner_connections')->where('id', 'legacy-row')->value('permissions');
        $this->assertSame($legacyPermissions, $stored);
    }

    public function test_weekly_check_in_signal_skips_daily_status_gate_enforces_daily_limit_and_rejects_free_text(): void
    {
        $this->travelTo(Carbon::parse('2026-12-28T14:00:00Z'));
        config([
            'habuilt.web_push.public_key' => 'pub-key',
            'habuilt.web_push.private_key' => 'priv-key',
            'habuilt.web_push.subject' => 'mailto:test@example.com',
            'habuilt.web_push.action_secret' => 'secret-key-for-tests',
        ]);

        $sent = [];
        $transport = new class($sent) implements WebPushTransportInterface {
            /** @param array<int, array<string, mixed>> $sent */
            public function __construct(public array &$sent) {}
            public function sendBatch(array $subscriptions, array $payload): array
            {
                $this->sent[] = $payload;
                return array_map(static fn (array $sub): array => [
                    'endpoint' => $sub['endpoint'],
                    'success' => true,
                    'expired' => false,
                    'statusCode' => 201,
                ], $subscriptions);
            }
        };
        $this->app->instance(WebPushService::class, new WebPushService($transport, app(PushActionTokenService::class)));

        DB::table('partner_connections')->insert([
            'id' => 'conn-weekly',
            'user_id' => 'usr_alice',
            'partner_user_id' => 'usr_bob',
            'invite_code' => 'HAB-WEEKLY',
            'status' => 'connected',
            'permissions' => '{}',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('auth_refresh_tokens')->insert([
            'id' => 'rt-weekly',
            'user_id' => 'usr_bob',
            'family_id' => 'fam-weekly',
            'token_hash' => 'hash-weekly',
            'expires_at' => now()->addDays(7),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $endpoint = 'https://fcm.googleapis.com/fcm/send/weekly-endpoint';
        $p256dhKey = hex2bin('046b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c2964fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5');
        $b64url = static fn (string $value): string => rtrim(strtr(base64_encode($value), '+/', '-_'), '=');
        DB::table('push_subscriptions')->insert([
            'id' => 'sub-bob-w',
            'user_id' => 'usr_bob',
            'auth_session_id' => 'fam-weekly',
            'endpoint' => $endpoint,
            'endpoint_hash' => hash('sha256', $endpoint),
            'public_key' => $b64url((string) $p256dhKey),
            'auth_token' => $b64url(str_repeat('b', 16)),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('user_settings')->insert([
            'user_id' => 'usr_bob',
            'time_zone' => 'UTC',
            'partner_nudges_enabled' => true,
            'reminder_preferences' => json_encode(['quietEnabled' => true, 'quietStart' => '22:00', 'quietEnd' => '07:00']),
        ]);

        $alice = 'Bearer '.$this->createMockJwt('usr_alice');

        // Reject arbitrary free text / unknown code
        $this->withHeader('Authorization', $alice)
            ->postJson('/api/partner-signals', ['kind' => 'weekly', 'code' => 'hello_free_text'])
            ->assertStatus(422);

        // Coexists cleanly with daily nudge on the same day and skips 'kept'/'not_yet' status gate
        $this->withHeader('Authorization', $alice)
            ->postJson('/api/partner-signals', ['kind' => 'nudge', 'code' => 'check_in'])
            ->assertOk();

        $this->withHeader('Authorization', $alice)
            ->postJson('/api/partner-signals', ['kind' => 'weekly', 'code' => 'weekly_check_in'])
            ->assertOk()
            ->assertJsonPath('signal.kind', 'weekly')
            ->assertJsonPath('signal.code', 'weekly_check_in')
            ->assertJsonPath('signal.label', 'Checked in for the week');

        // Duplicate weekly check-in same day returns 429
        $this->withHeader('Authorization', $alice)
            ->postJson('/api/partner-signals', ['kind' => 'weekly', 'code' => 'weekly_check_in'])
            ->assertStatus(429);

        // Verify neutral push text
        $this->assertCount(2, $sent);
        $this->assertSame('Your partner checked in for the week.', $sent[1]['body']);
    }
}
