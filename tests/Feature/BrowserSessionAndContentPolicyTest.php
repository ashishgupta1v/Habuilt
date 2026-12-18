<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Services\Auth\LocalAuthService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Symfony\Component\HttpFoundation\Cookie;
use Tests\TestCase;

final class BrowserSessionAndContentPolicyTest extends TestCase
{
    use RefreshDatabase;

    public function test_session_cookie_is_http_only_and_forged_body_user_id_is_rejected(): void
    {
        $user = $this->seedUser('usr_real', 'real@example.com', ['full_name' => 'Real']);
        $session = app(LocalAuthService::class)->issueSessionForUser($user);

        $response = $this->postJson('/api/auth/session', [
            'refresh_token' => $session['refresh_token'],
            'user_id' => 'usr_forged',
        ]);

        $response->assertOk()
            ->assertJsonPath('user.id', 'usr_real');
        $access = (string) $response->json('access_token');
        $this->assertNotSame('', $access);
        $this->assertStringContainsString('no-store', (string) $response->headers->get('cache-control'));
        $this->assertArrayNotHasKey('refresh_token', $response->json());
        $this->assertStringNotContainsString('usr_forged', $response->getContent());
        $this->assertStringNotContainsString($session['refresh_token'], $response->getContent());

        $cookie = $this->cookieNamed($response->headers->getCookies(), 'habuilt_refresh');
        $this->assertInstanceOf(Cookie::class, $cookie);
        $this->assertTrue($cookie->isHttpOnly());
        $this->assertTrue($cookie->isSecure());
        $this->assertSame('lax', strtolower((string) $cookie->getSameSite()));

        $setCookie = (string) $response->headers->get('set-cookie');
        $this->assertStringContainsString('httponly', strtolower($setCookie));
        $this->assertStringContainsString('secure', strtolower($setCookie));
        $this->assertStringNotContainsString($session['refresh_token'], $setCookie);

        $this->withHeader('Authorization', 'Bearer '.$access)
            ->postJson('/api/user-settings', [
                'user_id' => 'usr_forged',
                'day_type' => 'home',
            ])
            ->assertStatus(403)
            ->assertJsonPath('error', 'Forbidden: Cannot access or mutate another user\'s records');

        // Old refresh token cannot be replayed; the session family is revoked.
        $this->postJson('/api/auth/session', [
            'refresh_token' => $session['refresh_token'],
        ])->assertStatus(401);
        $this->assertSame(
            0,
            DB::table('auth_refresh_tokens')->where('user_id', 'usr_real')->whereNull('revoked_at')->count()
        );

        $this->withHeader('Authorization', 'Bearer '.$access)
            ->postJson('/api/user-settings', [
                'day_type' => 'home',
            ])
            ->assertStatus(401);

        $cleared = $this->deleteJson('/api/auth/session');
        $cleared->assertOk();
        $clearing = $this->cookieNamed($cleared->headers->getCookies(), 'habuilt_refresh');
        $this->assertInstanceOf(Cookie::class, $clearing);
        $this->assertTrue($clearing->isHttpOnly());
        $this->assertLessThan(time(), $clearing->getExpiresTime());
    }

    public function test_revoked_device_cannot_use_an_access_token_or_sign_out_other_devices(): void
    {
        $user = $this->seedUser('usr_devices', 'devices@example.com');
        $auth = app(LocalAuthService::class);
        $current = $auth->issueSessionForUser($user);
        $other = $auth->issueSessionForUser($user, ['client_type' => 'android']);
        $headers = ['Authorization' => 'Bearer '.$current['access_token']];
        $sessions = $this->getJson('/api/auth/sessions', $headers)->assertOk()->json('sessions');
        $otherId = collect($sessions)->firstWhere('is_current', false)['id'];
        $this->deleteJson('/api/auth/sessions/'.$otherId, [], $headers)->assertOk();
        $this->getJson('/api/auth/sessions', ['Authorization' => 'Bearer '.$other['access_token']])->assertStatus(401);
        $this->postJson('/api/auth/session', ['refresh_token' => $other['refresh_token']])->assertStatus(401);
        $this->getJson('/api/auth/sessions', $headers)->assertOk()->assertJsonCount(1, 'sessions');
    }

    public function test_native_client_receives_the_rotated_refresh_token(): void
    {
        $user = $this->seedUser('usr_native', 'native@example.com');
        $session = app(LocalAuthService::class)->issueSessionForUser($user);

        $response = $this->withHeader('X-Habuilt-Client', 'native')
            ->postJson('/api/auth/session', [
                'refresh_token' => $session['refresh_token'],
            ]);

        $response->assertOk()
            ->assertJsonPath('user.id', 'usr_native');
        $this->assertNotSame('', (string) $response->json('access_token'));
        $rotated = (string) $response->json('refresh_token');
        $this->assertNotSame('', $rotated);
        $this->assertNotSame($session['refresh_token'], $rotated);

        $cookie = $this->cookieNamed($response->headers->getCookies(), 'habuilt_refresh');
        $this->assertInstanceOf(Cookie::class, $cookie);
        $this->assertTrue($cookie->isHttpOnly());
    }

    public function test_localhost_can_call_the_api_without_cookies(): void
    {
        $origins = config('cors.allowed_origins');
        $this->assertContains('https://localhost', $origins);
        $this->assertFalse((bool) config('cors.supports_credentials'));

        $response = $this->call('OPTIONS', '/api/auth/session', [], [], [], [
            'HTTP_ORIGIN' => 'https://localhost',
            'HTTP_ACCESS_CONTROL_REQUEST_METHOD' => 'POST',
            'HTTP_ACCESS_CONTROL_REQUEST_HEADERS' => 'authorization,content-type,x-habuilt-client',
        ]);

        $this->assertContains($response->getStatusCode(), [200, 204]);
        $this->assertSame('https://localhost', $response->headers->get('Access-Control-Allow-Origin'));
        $this->assertNotSame('true', strtolower((string) $response->headers->get('Access-Control-Allow-Credentials')));
    }

    public function test_browser_session_always_returns_json_and_never_redirects(): void
    {
        $unauthenticatedGet = $this->get('/api/auth/session', ['Accept' => 'application/json']);
        $unauthenticatedGet->assertStatus(401);
        $this->assertTrue(str_contains((string) $unauthenticatedGet->headers->get('content-type'), 'application/json'));
        $this->assertStringContainsString('no-store', (string) $unauthenticatedGet->headers->get('cache-control'));
        $this->assertSame('No session.', $unauthenticatedGet->json('error'));

        $invalidPost = $this->post('/api/auth/session', ['refresh_token' => 'short'], ['Accept' => 'application/json']);
        $invalidPost->assertStatus(422);
        $this->assertTrue(str_contains((string) $invalidPost->headers->get('content-type'), 'application/json'));
        $this->assertStringContainsString('no-store', (string) $invalidPost->headers->get('cache-control'));
        $this->assertSame('A refresh token is required.', $invalidPost->json('error'));
    }

    public function test_boot_script_is_external_and_csp_excludes_supabase(): void
    {
        $blade = (string) file_get_contents(base_path('resources/views/app.blade.php'));
        $policy = (string) file_get_contents(base_path('deploy/nginx/security-headers.conf'));
        $logo = (string) file_get_contents(base_path('resources/js/Components/Brand/HabuiltLogo.vue'));
        $disclaimer = (string) file_get_contents(base_path('resources/js/Pages/Disclaimer.vue'));
        $boot = (string) file_get_contents(base_path('public/boot.js'));

        $this->assertStringContainsString('src="/boot.js"', $blade);
        $this->assertDoesNotMatchRegularExpression('/<script(?![^>]*\bsrc=)[^>]*>/', $blade);
        $this->assertStringContainsString('window.__HABUILT_APP_ENV__', $boot);
        $this->assertDoesNotMatchRegularExpression("/script-src[^;]*unsafe-inline/", $policy);
        $this->assertMatchesRegularExpression("/script-src 'self'/", $policy);
        $this->assertStringNotContainsString('supabase', strtolower($policy));
        $this->assertStringNotContainsString('by ZoetiCoach', $logo);
        $this->assertStringNotContainsString('coaching reflections', $disclaimer);
        $this->assertStringContainsString('optional server forwarder', $disclaimer);

        foreach ([
            'resources/js/lib/apiClient.js',
            'resources/js/lib/browserSession.js',
            'resources/js/lib/authFlow.js',
            'resources/js/Pages/Main.vue',
            'resources/js/Pages/Auth.vue',
            'resources/js/lib/zoetiCoachBridge.js',
            'resources/js/Composables/useNativeWidget.js',
        ] as $path) {
            $source = (string) file_get_contents(base_path($path));
            $this->assertDoesNotMatchRegularExpression(
                "/localStorage\.setItem\(\s*['\"]habuilt_cached_user/",
                $source,
                $path
            );
        }
    }

    /**
     * @param array<string, mixed> $metadata
     */
    private function seedUser(string $id, string $email, array $metadata = []): object
    {
        $now = now()->utc();
        DB::table('users')->insert([
            'id' => $id,
            'email' => $email,
            'email_verified_at' => $now,
            'password' => Hash::make('secret123'),
            'google_sub' => null,
            'user_metadata' => json_encode($metadata),
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        return (object) [
            'id' => $id,
            'email' => $email,
            'user_metadata' => $metadata,
        ];
    }

    /**
     * @param array<int, Cookie> $cookies
     */
    private function cookieNamed(array $cookies, string $name): ?Cookie
    {
        foreach ($cookies as $cookie) {
            if ($cookie->getName() === $name) {
                return $cookie;
            }
        }

        return null;
    }
}
