<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Mail\AuthActionMail;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

final class LocalAuthFlowTest extends TestCase
{
    use RefreshDatabase;

    public function test_email_registration_verification_login_and_profile_update(): void
    {
        Mail::fake();

        $this->postJson('/api/auth/register', [
            'email' => 'Alice@Example.com',
            'password' => 'secret123',
        ])->assertStatus(201)->assertJsonPath('success', true);

        // Duplicate email registration is rejected cleanly.
        $this->postJson('/api/auth/register', [
            'email' => 'alice@example.com',
            'password' => 'otherpass',
        ])->assertStatus(409)->assertJsonPath('code', 'user_exists');

        // Unverified users cannot log in yet.
        $this->postJson('/api/auth/login', [
            'email' => 'alice@example.com',
            'password' => 'secret123',
        ])->assertStatus(403)->assertJsonPath('code', 'email_not_confirmed');

        $verifyToken = null;
        Mail::assertSent(AuthActionMail::class, function (AuthActionMail $mail) use (&$verifyToken): bool {
            if (preg_match('/token=([^&\s]+)/', $mail->actionUrl, $matches) === 1) {
                $verifyToken = rawurldecode($matches[1]);
            }

            return $mail->hasTo('alice@example.com') && str_contains($mail->actionUrl, '/auth/verify-email?token=');
        });
        $this->assertNotNull($verifyToken);

        $this->get('/auth/verify-email?token='.urlencode((string) $verifyToken))
            ->assertRedirect('/auth?verified=1#auth-station');

        // Token cannot be reused.
        $this->get('/auth/verify-email?token='.urlencode((string) $verifyToken))
            ->assertRedirect('/auth?verify_error=1#auth-station');

        // Wrong password returns generic error.
        $this->postJson('/api/auth/login', [
            'email' => 'alice@example.com',
            'password' => 'wrong-password',
        ])->assertStatus(401)->assertJsonPath('code', 'invalid_credentials');

        // Valid login issues JWT + httpOnly refresh cookie (without returning refresh_token to web).
        $login = $this->postJson('/api/auth/login', [
            'email' => 'alice@example.com',
            'password' => 'secret123',
        ]);
        $login->assertOk()
            ->assertJsonPath('user.email', 'alice@example.com')
            ->assertJsonMissingPath('refresh_token');
        $accessToken = (string) $login->json('access_token');
        $this->assertNotSame('', $accessToken);

        $this->withHeader('Authorization', 'Bearer '.$accessToken)
            ->patchJson('/api/auth/profile', [
                'data' => [
                    'full_name' => 'Alice',
                    'onboarding_completed' => true,
                    'preferred_archetype' => 'founder',
                ],
            ])
            ->assertOk()
            ->assertJsonPath('user.user_metadata.full_name', 'Alice')
            ->assertJsonPath('user.user_metadata.onboarding_completed', true);
    }

    public function test_password_reset_keeps_token_on_same_password_and_revokes_sessions_on_success(): void
    {
        Mail::fake();
        $userId = '11111111-2222-4333-8444-555555555555';
        $now = now()->utc();
        DB::table('users')->insert([
            'id' => $userId,
            'email' => 'bob@example.com',
            'email_verified_at' => $now,
            'password' => Hash::make('old-password'),
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        $login = $this->withHeader('X-Habuilt-Client', 'native')->postJson('/api/auth/login', [
            'email' => 'bob@example.com',
            'password' => 'old-password',
        ])->assertOk();
        $refreshBeforeReset = (string) $login->json('refresh_token');
        $this->assertNotSame('', $refreshBeforeReset);

        // Forgot password always returns 200 even for unknown emails.
        $this->postJson('/api/auth/forgot-password', ['email' => 'nobody@example.com'])->assertOk();
        $this->postJson('/api/auth/forgot-password', ['email' => 'bob@example.com'])->assertOk();

        $resetToken = null;
        Mail::assertSent(AuthActionMail::class, function (AuthActionMail $mail) use (&$resetToken): bool {
            if (preg_match('/token=([^&\s#]+)/', $mail->actionUrl, $matches) === 1) {
                $resetToken = rawurldecode($matches[1]);
            }

            return $mail->hasTo('bob@example.com') && str_contains($mail->actionUrl, '/auth/reset-password#type=recovery&token=');
        });
        $this->assertNotNull($resetToken);

        // Choosing the current password keeps the token usable.
        $this->postJson('/api/auth/reset-password', [
            'token' => $resetToken,
            'password' => 'old-password',
            'password_confirmation' => 'old-password',
        ])->assertStatus(422)->assertJsonPath('code', 'same_password');

        // Choosing a new password updates it and revokes existing refresh tokens.
        $this->postJson('/api/auth/reset-password', [
            'token' => $resetToken,
            'password' => 'new-password',
            'password_confirmation' => 'new-password',
        ])->assertOk();

        // Token cannot be reused.
        $this->postJson('/api/auth/reset-password', [
            'token' => $resetToken,
            'password' => 'third-password',
            'password_confirmation' => 'third-password',
        ])->assertStatus(400)->assertJsonPath('code', 'invalid_token');

        // Old refresh token is revoked.
        $this->postJson('/api/auth/session', ['refresh_token' => $refreshBeforeReset])->assertStatus(401);

        // New password logs in cleanly.
        $this->postJson('/api/auth/login', [
            'email' => 'bob@example.com',
            'password' => 'new-password',
        ])->assertOk()->assertJsonPath('user.id', $userId);
    }

    public function test_google_oauth_flow_links_existing_user_and_supports_native_deep_link(): void
    {
        config([
            'services.google.client_id' => 'google-client-id',
            'services.google.client_secret' => 'google-client-secret',
            'services.google.redirect_uri' => 'https://habuilt.com/api/auth/google/callback',
        ]);

        $existingId = '22222222-3333-4444-8555-666666666666';
        $now = now()->utc();
        DB::table('users')->insert([
            'id' => $existingId,
            'email' => 'carol@example.com',
            'email_verified_at' => $now,
            'password' => null,
            'google_sub' => null,
            'user_metadata' => json_encode([]),
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        Http::fake([
            'https://oauth2.googleapis.com/token' => Http::response(['access_token' => 'google-access']),
            'https://openidconnect.googleapis.com/v1/userinfo' => Http::response([
                'sub' => 'google-sub-carol',
                'email' => 'Carol@Example.com',
                'email_verified' => true,
                'name' => 'Carol Tester',
            ]),
        ]);

        $start = $this->withHeader('X-Habuilt-Client', 'native')
            ->postJson('/api/auth/google/start', ['native' => true])
            ->assertOk();

        $authUrl = (string) $start->json('url');
        $query = [];
        parse_str((string) parse_url($authUrl, PHP_URL_QUERY), $query);
        $this->assertSame('google-client-id', $query['client_id'] ?? null);
        $this->assertSame('S256', $query['code_challenge_method'] ?? null);
        $this->assertNotEmpty($query['state'] ?? '');

        $callback = $this->get('/api/auth/google/callback?code=google-auth-code&state='.urlencode((string) $query['state']));
        $callback->assertOk();
        $this->assertStringContainsString('text/html', (string) $callback->headers->get('Content-Type'));
        $this->assertStringContainsString('no-store', (string) $callback->headers->get('Cache-Control'));
        $this->assertSame('no-referrer', $callback->headers->get('Referrer-Policy'));
        $body = (string) $callback->getContent();
        $this->assertStringNotContainsString('<script', strtolower($body));
        $this->assertMatchesRegularExpression('/href="(intent:\/\/auth\/callback\?code=[^"]+#Intent;scheme=habuilt;package=com\.habuilt\.app;end)"/', $body);
        $this->assertMatchesRegularExpression('/href="(habuilt:\/\/auth\/callback\?code=[^"]+)"/', $body);
        $this->assertMatchesRegularExpression('/<meta http-equiv="refresh" content="0;url=(habuilt:\/\/auth\/callback\?code=[^"]+)">/', $body);

        preg_match('/href="(habuilt:\/\/auth\/callback\?code=[^"]+)"/', $body, $matches);
        $location = html_entity_decode($matches[1], ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $this->assertStringStartsWith('habuilt://auth/callback?code=', $location);

        parse_str((string) parse_url($location, PHP_URL_QUERY), $cbQuery);
        $exchangeCode = (string) ($cbQuery['code'] ?? '');
        $this->assertNotSame('', $exchangeCode);

        $session = $this->withHeader('X-Habuilt-Client', 'native')
            ->postJson('/api/auth/exchange', ['code' => $exchangeCode])
            ->assertOk()
            ->assertJsonPath('user.id', $existingId)
            ->assertJsonPath('user.user_metadata.full_name', 'Carol Tester');

        $this->assertNotSame('', (string) $session->json('access_token'));
        $this->assertNotSame('', (string) $session->json('refresh_token'));
        $this->assertSame('google-sub-carol', DB::table('users')->where('id', $existingId)->value('google_sub'));

        // Exchange code is single-use and polling after exchange cannot double-issue.
        $this->postJson('/api/auth/exchange', ['code' => $exchangeCode])->assertStatus(401);
        $pollToken = (string) $start->json('poll_token');
        $this->assertGreaterThanOrEqual(32, strlen($pollToken));
        $this->withHeader('X-Habuilt-Client', 'native')
            ->postJson('/api/auth/google/poll', ['poll_token' => $pollToken])
            ->assertStatus(410);

        // Native error callback renders clickable intent:// + habuilt:// return links without auto-refresh loop or script tags.
        $errStart = $this->withHeader('X-Habuilt-Client', 'native')
            ->postJson('/api/auth/google/start', ['native' => true])
            ->assertOk();
        $errQuery = [];
        parse_str((string) parse_url((string) $errStart->json('url'), PHP_URL_QUERY), $errQuery);
        $errCb = $this->get('/api/auth/google/callback?error=access_denied&state='.urlencode((string) $errQuery['state']));
        $errCb->assertOk();
        $errBody = (string) $errCb->getContent();
        $this->assertStringNotContainsString('<script', strtolower($errBody));
        $this->assertStringNotContainsString('http-equiv="refresh"', strtolower($errBody));
        $this->assertStringContainsString('href="intent://auth/callback?error=', $errBody);
        $this->assertStringContainsString('#Intent;scheme=habuilt;package=com.habuilt.app;end"', $errBody);

        // Polling surfaces the error once cleanly.
        $this->withHeader('X-Habuilt-Client', 'native')
            ->postJson('/api/auth/google/poll', ['poll_token' => (string) $errStart->json('poll_token')])
            ->assertStatus(401)
            ->assertJsonPath('status', 'error');
    }

    public function test_native_google_oauth_poll_returns_pending_then_authenticated_single_use(): void
    {
        config([
            'services.google.client_id' => 'google-client-id',
            'services.google.client_secret' => 'google-client-secret',
            'services.google.redirect_uri' => 'https://habuilt.com/api/auth/google/callback',
        ]);

        Http::fake([
            'https://oauth2.googleapis.com/token' => Http::response(['access_token' => 'google-access']),
            'https://openidconnect.googleapis.com/v1/userinfo' => Http::response([
                'sub' => 'google-sub-poll',
                'email' => 'poll@example.com',
                'email_verified' => true,
                'name' => 'Poll Tester',
            ]),
        ]);

        $start = $this->withHeader('X-Habuilt-Client', 'native')
            ->postJson('/api/auth/google/start', ['native' => true])
            ->assertOk();
        $pollToken = (string) $start->json('poll_token');
        $this->assertGreaterThanOrEqual(32, strlen($pollToken));

        $query = [];
        parse_str((string) parse_url((string) $start->json('url'), PHP_URL_QUERY), $query);

        // Before Google callback completes: 202 pending.
        $this->withHeader('X-Habuilt-Client', 'native')
            ->postJson('/api/auth/google/poll', ['poll_token' => $pollToken])
            ->assertStatus(202)
            ->assertJsonPath('status', 'pending');

        // After Google callback completes: 200 session even if deep link never fired.
        $callback = $this->get('/api/auth/google/callback?code=google-poll-code&state='.urlencode((string) $query['state']));
        $callback->assertOk();
        preg_match('/href="(habuilt:\/\/auth\/callback\?code=[^"]+)"/', (string) $callback->getContent(), $matches);
        $location = html_entity_decode($matches[1], ENT_QUOTES | ENT_HTML5, 'UTF-8');
        parse_str((string) parse_url($location, PHP_URL_QUERY), $cbQuery);

        $session = $this->withHeader('X-Habuilt-Client', 'native')
            ->postJson('/api/auth/google/poll', ['poll_token' => $pollToken])
            ->assertOk()
            ->assertJsonPath('user.email', 'poll@example.com');

        $this->assertNotSame('', (string) $session->json('access_token'));
        $this->assertNotSame('', (string) $session->json('refresh_token'));

        // Subsequent poll and deep-link exchange both fail (single-use).
        $this->withHeader('X-Habuilt-Client', 'native')
            ->postJson('/api/auth/google/poll', ['poll_token' => $pollToken])
            ->assertStatus(410);
        $this->postJson('/api/auth/exchange', ['code' => (string) ($cbQuery['code'] ?? '')])->assertStatus(401);
    }

    public function test_google_oauth_web_callback_keeps_redirect(): void
    {
        config([
            'services.google.client_id' => 'google-client-id',
            'services.google.client_secret' => 'google-client-secret',
            'services.google.redirect_uri' => 'https://habuilt.com/api/auth/google/callback',
        ]);

        Http::fake([
            'https://oauth2.googleapis.com/token' => Http::response(['access_token' => 'google-access']),
            'https://openidconnect.googleapis.com/v1/userinfo' => Http::response([
                'sub' => 'google-sub-web',
                'email' => 'web@example.com',
                'email_verified' => true,
                'name' => 'Web Tester',
            ]),
        ]);

        $start = $this->postJson('/api/auth/google/start', ['native' => false])->assertOk();
        $query = [];
        parse_str((string) parse_url((string) $start->json('url'), PHP_URL_QUERY), $query);

        $callback = $this->get('/api/auth/google/callback?code=web-code&state='.urlencode((string) $query['state']));
        $callback->assertRedirect();
        $this->assertStringStartsWith('/auth/callback?code=', (string) $callback->headers->get('Location'));
    }

    public function test_import_supabase_users_preserves_uuid_and_2a_bcrypt_login(): void
    {
        $legacyHash = str_replace('$2y$', '$2a$', Hash::make('imported-secret'));
        $uuid = '33333333-4444-4555-8666-777777777777';
        $file = tempnam(sys_get_temp_dir(), 'habuilt-users-');
        $this->assertIsString($file);

        try {
            file_put_contents($file, json_encode([
                [
                    'id' => $uuid,
                    'email' => 'Imported@Example.com',
                    'encrypted_password' => $legacyHash,
                    'email_confirmed_at' => '2026-11-01T10:00:00Z',
                    'raw_user_meta_data' => ['full_name' => 'Imported User'],
                    'google_sub' => 'g-sub-imported',
                ],
            ]));

            $this->artisan('habuilt:import-users', ['file' => $file])
                ->expectsOutputToContain('imported=1 updated=0 skipped=0')
                ->assertExitCode(0);

            // Re-running is idempotent.
            $this->artisan('habuilt:import-users', ['file' => $file])
                ->expectsOutputToContain('imported=0 updated=1 skipped=0')
                ->assertExitCode(0);
        } finally {
            @unlink($file);
        }

        $login = $this->postJson('/api/auth/login', [
            'email' => 'imported@example.com',
            'password' => 'imported-secret',
        ]);
        $login->assertOk()
            ->assertJsonPath('user.id', $uuid)
            ->assertJsonPath('user.user_metadata.full_name', 'Imported User');

        $storedHash = (string) DB::table('users')->where('id', $uuid)->value('password');
        $this->assertStringStartsWith('$2y$', $storedHash);
    }

    public function test_auth_prune_tokens_removes_stale_rows_and_keeps_active_ones(): void
    {
        $now = now()->utc();
        DB::table('auth_refresh_tokens')->insert([
            [
                'id' => 'rt-stale-exp',
                'user_id' => 'u1',
                'token_hash' => hash('sha256', 'rt-stale-exp'),
                'expires_at' => $now->copy()->subDays(10),
                'revoked_at' => null,
                'created_at' => $now->copy()->subDays(40),
            ],
            [
                'id' => 'rt-stale-rev',
                'user_id' => 'u1',
                'token_hash' => hash('sha256', 'rt-stale-rev'),
                'expires_at' => $now->copy()->addDays(10),
                'revoked_at' => $now->copy()->subDays(8),
                'created_at' => $now->copy()->subDays(10),
            ],
            [
                'id' => 'rt-active',
                'user_id' => 'u1',
                'token_hash' => hash('sha256', 'rt-active'),
                'expires_at' => $now->copy()->addDays(20),
                'revoked_at' => null,
                'created_at' => $now,
            ],
        ]);
        DB::table('auth_action_tokens')->insert([
            [
                'id' => 'at-stale-exp',
                'purpose' => 'reset',
                'user_id' => 'u1',
                'email' => 'u1@example.test',
                'token_hash' => hash('sha256', 'at-stale-exp'),
                'payload' => null,
                'expires_at' => $now->copy()->subDays(9),
                'consumed_at' => null,
                'created_at' => $now->copy()->subDays(10),
            ],
            [
                'id' => 'at-stale-used',
                'purpose' => 'verify',
                'user_id' => 'u1',
                'email' => 'u1@example.test',
                'token_hash' => hash('sha256', 'at-stale-used'),
                'payload' => null,
                'expires_at' => $now->copy()->addDays(1),
                'consumed_at' => $now->copy()->subDays(8),
                'created_at' => $now->copy()->subDays(9),
            ],
            [
                'id' => 'at-recent',
                'purpose' => 'reset',
                'user_id' => 'u1',
                'email' => 'u1@example.test',
                'token_hash' => hash('sha256', 'at-recent'),
                'payload' => null,
                'expires_at' => $now->copy()->addHour(),
                'consumed_at' => null,
                'created_at' => $now,
            ],
        ]);

        $this->artisan('auth:prune-tokens', ['--days' => 7])->assertExitCode(0);

        $this->assertSame(['rt-active'], DB::table('auth_refresh_tokens')->pluck('id')->all());
        $this->assertSame(['at-recent'], DB::table('auth_action_tokens')->pluck('id')->all());
    }
}
