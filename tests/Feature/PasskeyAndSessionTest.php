<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Services\Auth\LocalAuthService;
use CBOR\ByteStringObject;
use CBOR\MapItem;
use CBOR\MapObject;
use CBOR\NegativeIntegerObject;
use CBOR\TextStringObject;
use CBOR\UnsignedIntegerObject;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

final class PasskeyAndSessionTest extends TestCase
{
    use RefreshDatabase;

    private function seedVerifiedUser(
        string $id = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa',
        string $email = 'passkey@example.com',
        string $password = 'secret123',
    ): string {
        $now = now()->utc();
        DB::table('users')->insert([
            'id' => $id,
            'email' => $email,
            'email_verified_at' => $now,
            'password' => Hash::make($password),
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        return $id;
    }

    /**
     * @return array{privateKey: \OpenSSLAsymmetricKey, credentialId: string, x: string, y: string}
     */
    private function generateAuthenticatorKeyPair(): array
    {
        $ecConfig = [
            'private_key_type' => OPENSSL_KEYTYPE_EC,
            'curve_name' => 'prime256v1',
        ];
        $defaultCnf = 'C:/php-8.3.25/extras/ssl/openssl.cnf';
        if (getenv('OPENSSL_CONF') === false && is_file($defaultCnf)) {
            $ecConfig['config'] = $defaultCnf;
        }
        $key = openssl_pkey_new($ecConfig);
        $this->assertNotFalse($key, 'Expected OpenSSL to generate a prime256v1 key pair.');

        $details = openssl_pkey_get_details($key);
        $this->assertIsArray($details);
        $x = str_pad((string) $details['ec']['x'], 32, "\0", STR_PAD_LEFT);
        $y = str_pad((string) $details['ec']['y'], 32, "\0", STR_PAD_LEFT);

        return [
            'privateKey' => $key,
            'credentialId' => random_bytes(32),
            'x' => $x,
            'y' => $y,
        ];
    }

    /**
     * @param array{privateKey: \OpenSSLAsymmetricKey, credentialId: string, x: string, y: string} $keyPair
     * @param array<string, mixed> $publicKeyOptions
     * @return array<string, mixed>
     */
    private function buildAttestationCredential(array $keyPair, array $publicKeyOptions, string $origin = 'http://localhost'): array
    {
        $rpId = (string) ($publicKeyOptions['rp']['id'] ?? 'localhost');
        $coseKey = MapObject::create([
            MapItem::create(UnsignedIntegerObject::create(1), UnsignedIntegerObject::create(2)),
            MapItem::create(UnsignedIntegerObject::create(3), NegativeIntegerObject::create(-7)),
            MapItem::create(NegativeIntegerObject::create(-1), UnsignedIntegerObject::create(1)),
            MapItem::create(NegativeIntegerObject::create(-2), ByteStringObject::create($keyPair['x'])),
            MapItem::create(NegativeIntegerObject::create(-3), ByteStringObject::create($keyPair['y'])),
        ]);

        // Flags: UP(0x01) + UV(0x04) + BE(0x08) + BS(0x10) + AT(0x40) = 0x5d
        $authData = hash('sha256', $rpId, true)
            .chr(0x5D)
            .pack('N', 1)
            .str_repeat("\0", 16)
            .pack('n', strlen($keyPair['credentialId']))
            .$keyPair['credentialId']
            .(string) $coseKey;

        $attestationObject = (string) MapObject::create([
            MapItem::create(TextStringObject::create('fmt'), TextStringObject::create('none')),
            MapItem::create(TextStringObject::create('attStmt'), MapObject::create([])),
            MapItem::create(TextStringObject::create('authData'), ByteStringObject::create($authData)),
        ]);

        $clientDataJson = json_encode([
            'type' => 'webauthn.create',
            'challenge' => (string) $publicKeyOptions['challenge'],
            'origin' => $origin,
            'crossOrigin' => false,
        ], JSON_THROW_ON_ERROR);

        $credIdB64 = $this->b64Url($keyPair['credentialId']);

        return [
            'id' => $credIdB64,
            'rawId' => $credIdB64,
            'type' => 'public-key',
            'authenticatorAttachment' => 'platform',
            'response' => [
                'clientDataJSON' => $this->b64Url($clientDataJson),
                'attestationObject' => $this->b64Url($attestationObject),
                'transports' => ['internal'],
            ],
            'clientExtensionResults' => [],
        ];
    }

    /**
     * @param array{privateKey: \OpenSSLAsymmetricKey, credentialId: string, x: string, y: string} $keyPair
     * @param array<string, mixed> $publicKeyOptions
     * @return array<string, mixed>
     */
    private function buildAssertionCredential(
        array $keyPair,
        array $publicKeyOptions,
        string $userHandleRaw,
        int $counter = 2,
        string $origin = 'http://localhost',
    ): array {
        $rpId = (string) ($publicKeyOptions['rpId'] ?? 'localhost');
        // Flags: UP(0x01) + UV(0x04) + BE(0x08) + BS(0x10) = 0x1d
        $authData = hash('sha256', $rpId, true)
            .chr(0x1D)
            .pack('N', $counter);

        $clientDataJson = json_encode([
            'type' => 'webauthn.get',
            'challenge' => (string) $publicKeyOptions['challenge'],
            'origin' => $origin,
            'crossOrigin' => false,
        ], JSON_THROW_ON_ERROR);

        $signedData = $authData.hash('sha256', $clientDataJson, true);
        $derSignature = '';
        $ok = openssl_sign($signedData, $derSignature, $keyPair['privateKey'], OPENSSL_ALGO_SHA256);
        $this->assertTrue($ok, 'Expected OpenSSL ES256 signing to succeed.');

        $credIdB64 = $this->b64Url($keyPair['credentialId']);

        return [
            'id' => $credIdB64,
            'rawId' => $credIdB64,
            'type' => 'public-key',
            'authenticatorAttachment' => 'platform',
            'response' => [
                'clientDataJSON' => $this->b64Url($clientDataJson),
                'authenticatorData' => $this->b64Url($authData),
                'signature' => $this->b64Url($derSignature),
                'userHandle' => $this->b64Url($userHandleRaw),
            ],
            'clientExtensionResults' => [],
        ];
    }

    private function b64Url(string $raw): string
    {
        return rtrim(strtr(base64_encode($raw), '+/', '-_'), '=');
    }

    public function test_passkey_registration_discoverable_login_and_android_handoff_work_cryptographically(): void
    {
        config([
            'app.url' => 'http://localhost',
            'habuilt.webauthn.rp_id' => 'localhost',
            'habuilt.webauthn.allowed_origins' => ['http://localhost'],
        ]);

        $userId = $this->seedVerifiedUser();

        // Sign in with password first to obtain an authenticated Web session.
        $login = $this->withHeader('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0 Safari/537.36')
            ->postJson('/api/auth/login', [
                'email' => 'passkey@example.com',
                'password' => 'secret123',
            ])
            ->assertOk();
        $token = (string) $login->json('access_token');

        // Register first passkey from Settings.
        $regOpts = $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/auth/passkeys/register/options')
            ->assertOk();
        $challengeToken = (string) $regOpts->json('challengeToken');
        $publicKey = (array) $regOpts->json('publicKey');

        $keyPair = $this->generateAuthenticatorKeyPair();
        $attestation = $this->buildAttestationCredential($keyPair, $publicKey);

        $registered = $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/auth/passkeys/register/verify', [
                'challengeToken' => $challengeToken,
                'credential' => $attestation,
                'label' => 'Work Laptop',
            ])
            ->assertStatus(201)
            ->assertJsonPath('passkey.label', 'Work Laptop')
            ->assertJsonPath('passkey.backedUp', true);

        $passkeyId = (string) $registered->json('passkey.id');

        // Rename passkey.
        $this->withHeader('Authorization', 'Bearer '.$token)
            ->patchJson('/api/auth/passkeys/'.$passkeyId, ['label' => 'Desk Key'])
            ->assertOk()
            ->assertJsonPath('passkeys.0.label', 'Desk Key');

        // Discoverable (usernameless) passkey login works unauthenticated.
        $authOpts = $this->postJson('/api/auth/passkey/login/options')->assertOk();
        $authChallengeToken = (string) $authOpts->json('challengeToken');
        $authPublicKey = (array) $authOpts->json('publicKey');
        $assertion = $this->buildAssertionCredential($keyPair, $authPublicKey, $userId, 5);

        $passkeyLogin = $this->postJson('/api/auth/passkey/login/verify', [
            'challengeToken' => $authChallengeToken,
            'credential' => $assertion,
        ])->assertOk()
            ->assertJsonPath('user.email', 'passkey@example.com');

        $this->assertNotSame('', (string) $passkeyLogin->json('access_token'));
        $this->assertSame(5, (int) DB::table('user_passkeys')->where('id', $passkeyId)->value('sign_count'));

        // Replaying the same challenge token is rejected.
        $this->postJson('/api/auth/passkey/login/verify', [
            'challengeToken' => $authChallengeToken,
            'credential' => $assertion,
        ])->assertStatus(401);

        // Native Android Custom Tab registration handoff via native-ticket + habuilt:// callback.
        $ticketRes = $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/auth/passkeys/native-ticket', ['label' => 'Pixel 9'])
            ->assertOk();
        $ticket = (string) $ticketRes->json('ticket');

        $nativeOpts = $this->postJson('/api/auth/passkeys/native/register/options', ['ticket' => $ticket])
            ->assertOk()
            ->assertJsonPath('defaultLabel', 'Pixel 9');

        $secondKeyPair = $this->generateAuthenticatorKeyPair();
        $secondAttestation = $this->buildAttestationCredential($secondKeyPair, (array) $nativeOpts->json('publicKey'));

        $this->postJson('/api/auth/passkeys/native/register/verify', [
            'challengeToken' => (string) $nativeOpts->json('challengeToken'),
            'credential' => $secondAttestation,
            'label' => 'Pixel 9',
        ])->assertStatus(201)
            ->assertJsonPath('redirectUrl', 'habuilt://auth/callback?passkey=registered');

        // Native Android Custom Tab passkey login handoff produces oauth_code exchangeable for native refresh token.
        $nativeLoginOpts = $this->postJson('/api/auth/passkey/login/options')->assertOk();
        $nativeAssertion = $this->buildAssertionCredential($secondKeyPair, (array) $nativeLoginOpts->json('publicKey'), $userId, 2);

        $nativeVerify = $this->postJson('/api/auth/passkey/login/verify', [
            'challengeToken' => (string) $nativeLoginOpts->json('challengeToken'),
            'credential' => $nativeAssertion,
            'native' => true,
        ])->assertOk();

        $redirectUrl = (string) $nativeVerify->json('redirectUrl');
        $this->assertStringStartsWith('habuilt://auth/callback?code=', $redirectUrl);
        parse_str((string) parse_url($redirectUrl, PHP_URL_QUERY), $query);
        $code = (string) ($query['code'] ?? '');
        $this->assertNotSame('', $code);

        $exchanged = $this->withHeader('X-Habuilt-Client', 'native')
            ->withHeader('User-Agent', 'Mozilla/5.0 (Linux; Android 15) Habuilt')
            ->postJson('/api/auth/exchange', ['code' => $code])
            ->assertOk();

        $this->assertNotSame('', (string) $exchanged->json('refresh_token'));
    }

    public function test_enrollment_requires_recent_authentication_and_a_live_originating_session(): void
    {
        config([
            'app.url' => 'http://localhost',
            'habuilt.webauthn.rp_id' => 'localhost',
            'habuilt.webauthn.allowed_origins' => ['http://localhost'],
        ]);
        $userId = $this->seedVerifiedUser();
        $user = DB::table('users')->where('id', $userId)->first();
        $auth = app(LocalAuthService::class);
        $session = $auth->issueSessionForUser($user);
        $headers = ['Authorization' => 'Bearer '.$session['access_token']];
        $opts = $this->postJson('/api/auth/passkeys/register/options', [], $headers)->assertOk();
        $options = $opts->json('publicKey');
        $this->assertSame('required', $options['authenticatorSelection']['userVerification']);
        $credential = $this->buildAttestationCredential($this->generateAuthenticatorKeyPair(), $options);
        $payload = ['challengeToken' => $opts->json('challengeToken'), 'credential' => $credential];
        $this->postJson('/api/auth/passkeys/native/register/verify', $payload)->assertStatus(422);
        $this->postJson('/api/auth/passkeys/register/verify', $payload, $headers)->assertStatus(201);

        $ticket = $this->postJson('/api/auth/passkeys/native-ticket', [], $headers)->assertOk()->json('ticket');
        $native = $this->postJson('/api/auth/passkeys/native/register/options', ['ticket' => $ticket])->assertOk();
        $nativeCredential = $this->buildAttestationCredential($this->generateAuthenticatorKeyPair(), $native->json('publicKey'));
        DB::table('auth_refresh_tokens')->where('user_id', $userId)->update(['session_started_at' => now()->subMinutes(10)]);
        $this->postJson('/api/auth/passkeys/register/options', [], $headers)->assertStatus(403)->assertJsonPath('code', 'step_up_required');
        $this->postJson('/api/auth/passkeys/native-ticket', [], $headers)->assertStatus(403);
        $auth->revokeRefreshToken($session['refresh_token']);
        $this->postJson('/api/auth/passkeys/native/register/verify', [
            'challengeToken' => $native->json('challengeToken'),
            'credential' => $nativeCredential,
        ])->assertStatus(422);
        $this->assertSame(1, DB::table('user_passkeys')->where('user_id', $userId)->count());
    }

    public function test_session_families_track_devices_preserve_family_on_rotation_and_enforce_revocation(): void
    {
        $this->seedVerifiedUser('bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb', 'sessions@example.com');

        // Session 1: Chrome on Windows (native refresh returned explicitly for deterministic test isolation)
        $nativeA = $this->withHeader('X-Habuilt-Client', 'native')
            ->withHeader('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0 Safari/537.36')
            ->postJson('/api/auth/login', [
                'email' => 'sessions@example.com',
                'password' => 'secret123',
            ])
            ->assertOk();

        $tokenA = (string) $nativeA->json('access_token');
        $refreshA = (string) $nativeA->json('refresh_token');

        // Session 2: Safari on Mac (cookie flow — clear sticky test headers from Session 1)
        $this->flushHeaders();
        $webB = $this->withHeader('User-Agent', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Safari/605.1.15')
            ->postJson('/api/auth/login', [
                'email' => 'sessions@example.com',
                'password' => 'secret123',
            ])
            ->assertOk();
        $tokenB = (string) $webB->json('access_token');
        $this->flushHeaders();

        // Rotating refreshA preserves its session family_id and session_started_at.
        $familyBefore = DB::table('auth_refresh_tokens')
            ->where('token_hash', hash('sha256', $refreshA))
            ->first(['family_id', 'session_started_at']);
        $this->assertNotNull($familyBefore);

        $rotated = $this->withHeader('X-Habuilt-Client', 'native')
            ->postJson('/api/auth/session', ['refresh_token' => $refreshA])
            ->assertOk();
        $tokenA2 = (string) $rotated->json('access_token');
        $refreshA2 = (string) $rotated->json('refresh_token');

        $familyAfter = DB::table('auth_refresh_tokens')
            ->where('token_hash', hash('sha256', $refreshA2))
            ->first(['family_id', 'session_started_at']);
        $this->assertSame((string) $familyBefore->family_id, (string) $familyAfter->family_id);
        $this->assertSame((string) $familyBefore->session_started_at, (string) $familyAfter->session_started_at);

        // Session list on Session B marks B current, omits any IP address, and sees A.
        $list = $this->withHeader('Authorization', 'Bearer '.$tokenB)
            ->getJson('/api/auth/sessions')
            ->assertOk();

        $sessions = (array) $list->json('sessions');
        $this->assertCount(2, $sessions);
        foreach ($sessions as $row) {
            $this->assertArrayNotHasKey('ip_address', $row);
        }

        $current = collect($sessions)->firstWhere('is_current', true);
        $other = collect($sessions)->firstWhere('is_current', false);
        $this->assertNotNull($current);
        $this->assertNotNull($other);
        $this->assertSame((string) $familyBefore->family_id, (string) $other['id']);
        $this->assertSame('android', (string) $other['client_type']);
        $this->assertSame('web', (string) $current['client_type']);

        // Revoking Session A immediately invalidates Session A's access token and refresh token.
        $this->withHeader('Authorization', 'Bearer '.$tokenB)
            ->deleteJson('/api/auth/sessions/'.$other['id'])
            ->assertOk()
            ->assertJsonPath('revokedCurrent', false)
            ->assertJsonCount(1, 'sessions');

        $this->withHeader('Authorization', 'Bearer '.$tokenA2)
            ->getJson('/api/auth/sessions')
            ->assertStatus(401);

        $this->withHeader('Authorization', 'Bearer '.$tokenA2)
            ->getJson('/api/user-settings')
            ->assertStatus(401);

        $this->withHeader('X-Habuilt-Client', 'native')
            ->postJson('/api/auth/session', ['refresh_token' => $refreshA2])
            ->assertStatus(401);

        // Sign in a third session, then use revoke-others from Session B.
        $this->flushHeaders();
        $third = $this->withHeader('X-Habuilt-Client', 'native')
            ->postJson('/api/auth/login', [
                'email' => 'sessions@example.com',
                'password' => 'secret123',
            ])
            ->assertOk();
        $this->flushHeaders();
        $tokenC = (string) $third->json('access_token');

        $this->withHeader('Authorization', 'Bearer '.$tokenB)
            ->postJson('/api/auth/sessions/revoke-others')
            ->assertOk()
            ->assertJsonPath('revokedCount', 1)
            ->assertJsonCount(1, 'sessions');

        $this->withHeader('Authorization', 'Bearer '.$tokenC)
            ->getJson('/api/auth/sessions')
            ->assertStatus(401);
    }

    public function test_step_up_enforces_challenge_when_session_aged_and_gdpr_erasure_removes_passkeys(): void
    {
        config([
            'app.url' => 'http://localhost',
            'habuilt.webauthn.rp_id' => 'localhost',
            'habuilt.webauthn.allowed_origins' => ['http://localhost'],
        ]);

        $userId = $this->seedVerifiedUser('cccccccc-3333-4333-8333-cccccccccccc', 'stepup@example.com');

        $login = $this->postJson('/api/auth/login', [
            'email' => 'stepup@example.com',
            'password' => 'secret123',
        ])->assertOk();
        $token = (string) $login->json('access_token');

        // Cannot enable step-up with 0 passkeys.
        $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/auth/passkeys/step-up-policy', ['enabled' => true])
            ->assertStatus(422);

        // Register a passkey.
        $regOpts = $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/auth/passkeys/register/options')
            ->assertOk();
        $keyPair = $this->generateAuthenticatorKeyPair();
        $attestation = $this->buildAttestationCredential($keyPair, (array) $regOpts->json('publicKey'));
        $registered = $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/auth/passkeys/register/verify', [
                'challengeToken' => (string) $regOpts->json('challengeToken'),
                'credential' => $attestation,
                'label' => 'Primary Key',
            ])
            ->assertStatus(201);
        $passkeyId = (string) $registered->json('passkey.id');

        // Enable passkey step-up.
        $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/auth/passkeys/step-up-policy', ['enabled' => true])
            ->assertOk()
            ->assertJsonPath('stepUpEnabled', true);

        // Second device session for revoke-others testing.
        $this->withHeader('X-Habuilt-Client', 'native')
            ->postJson('/api/auth/login', [
                'email' => 'stepup@example.com',
                'password' => 'secret123',
            ])
            ->assertOk();

        // While session is < 5 minutes old, GDPR recent-auth fallback permits sensitive action without WebAuthn prompt.
        $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/auth/sessions/revoke-others')
            ->assertOk()
            ->assertJsonPath('revokedCount', 1);

        // Re-add another device session and age all sessions back 10 minutes (> 5-minute window).
        $this->flushHeaders();
        $this->withHeader('X-Habuilt-Client', 'native')
            ->postJson('/api/auth/login', [
                'email' => 'stepup@example.com',
                'password' => 'secret123',
            ])
            ->assertOk();
        $this->flushHeaders();

        DB::table('auth_refresh_tokens')
            ->where('user_id', $userId)
            ->update(['session_started_at' => now()->utc()->subMinutes(10)]);

        // Now all sensitive endpoints demand step-up (403 step_up_required).
        $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/auth/sessions/revoke-others')
            ->assertStatus(403)
            ->assertJsonPath('code', 'step_up_required');

        $this->withHeader('Authorization', 'Bearer '.$token)
            ->deleteJson('/api/auth/passkeys/'.$passkeyId)
            ->assertStatus(403)
            ->assertJsonPath('code', 'step_up_required');

        $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/auth/passkeys/step-up-policy', ['enabled' => false])
            ->assertStatus(403)
            ->assertJsonPath('code', 'step_up_required');

        $this->withHeader('Authorization', 'Bearer '.$token)
            ->deleteJson('/api/user-account', ['user_id' => $userId])
            ->assertStatus(403)
            ->assertJsonPath('code', 'step_up_required');

        // Perform step-up assertion ceremony and obtain single-use stepUpToken.
        $stepUpOpts = $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/auth/passkeys/step-up/options')
            ->assertOk();
        $assertion = $this->buildAssertionCredential($keyPair, (array) $stepUpOpts->json('publicKey'), $userId, 3);
        $stepUpVerify = $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/auth/passkeys/step-up/verify', [
                'challengeToken' => (string) $stepUpOpts->json('challengeToken'),
                'credential' => $assertion,
            ])
            ->assertOk();
        $stepUpToken = (string) $stepUpVerify->json('stepUpToken');
        $this->assertNotSame('', $stepUpToken);

        // Consume step-up token on revoke-others (and flush sticky test header afterwards).
        $this->withHeader('Authorization', 'Bearer '.$token)
            ->withHeader('X-Habuilt-Step-Up', $stepUpToken)
            ->postJson('/api/auth/sessions/revoke-others')
            ->assertOk()
            ->assertJsonPath('revokedCount', 1);
        $this->flushHeaders();

        // Account export exposes passkey metadata (never secret credential blob) and active sessions.
        $export = $this->withHeader('Authorization', 'Bearer '.$token)
            ->getJson('/api/account-export')
            ->assertOk();
        $export->assertJsonCount(1, 'app.passkeys')
            ->assertJsonPath('app.passkeys.0.label', 'Primary Key')
            ->assertJsonCount(1, 'app.active_sessions');
        $this->assertArrayNotHasKey('public_key_credential_source', (array) $export->json('app.passkeys.0'));

        // Obtain second step-up token and delete the entire account (must erase passkeys, sessions, and user).
        $stepUpOpts2 = $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/auth/passkeys/step-up/options')
            ->assertOk();
        $assertion2 = $this->buildAssertionCredential($keyPair, (array) $stepUpOpts2->json('publicKey'), $userId, 4);
        $stepUpToken2 = (string) $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/auth/passkeys/step-up/verify', [
                'challengeToken' => (string) $stepUpOpts2->json('challengeToken'),
                'credential' => $assertion2,
            ])
            ->assertOk()
            ->json('stepUpToken');

        $this->withHeader('Authorization', 'Bearer '.$token)
            ->deleteJson('/api/user-account', [
                'user_id' => $userId,
                'step_up_token' => $stepUpToken2,
            ])
            ->assertOk()
            ->assertJsonPath('auth_user_deleted', true);

        $this->assertSame(0, DB::table('users')->where('id', $userId)->count());
        $this->assertSame(0, DB::table('user_passkeys')->where('user_id', $userId)->count());
        $this->assertSame(0, DB::table('auth_refresh_tokens')->where('user_id', $userId)->count());
    }
}
