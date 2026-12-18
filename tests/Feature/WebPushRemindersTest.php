<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Services\Auth\LocalAuthService;
use App\Jobs\SendWebPushNotification;
use App\Services\Push\PushActionTokenService;
use App\Services\Push\ReminderPreferences;
use App\Services\Push\WebPushTransportInterface;
use Carbon\CarbonImmutable;
use DateTimeImmutable;
use DateTimeZone;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

final class WebPushRemindersTest extends TestCase
{
    use RefreshDatabase;

    private function authUser(string $id, string $email): array
    {
        DB::table('users')->insert([
            'id' => $id,
            'email' => $email,
            'email_verified_at' => now(),
            'password' => Hash::make('secret123'),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $user = DB::table('users')->where('id', $id)->first();
        $session = app(LocalAuthService::class)->issueSessionForUser($user);

        return ['Authorization' => 'Bearer '.$session['access_token']];
    }

    private function configureTestVapidKeys(): void
    {
        config([
            'habuilt.web_push.public_key' => 'test-public-key-value',
            'habuilt.web_push.private_key' => 'test-private-key-value',
            'habuilt.web_push.subject' => 'mailto:support@habuilt.com',
            'habuilt.web_push.action_secret' => 'test-action-secret-for-push-tokens',
        ]);
    }

    private function subscriptionKeys(): array
    {
        $key = hex2bin('046b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c2964fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5');
        $encode = static fn (string $value): string => rtrim(strtr(base64_encode($value), '+/', '-_'), '=');
        return ['p256dh' => $encode($key), 'auth' => $encode(str_repeat('a', 16))];
    }

    public function test_push_endpoints_require_auth_and_validate_inputs(): void
    {
        $this->getJson('/api/push/config')->assertStatus(401);
        $this->postJson('/api/push/subscriptions', [])->assertStatus(401);
        $this->postJson('/api/user-settings/reminders', [])->assertStatus(401);

        $headers = $this->authUser('01TESTUSERPUSH000000000001', 'push-auth@example.com');

        $this->withHeaders($headers)
            ->postJson('/api/push/subscriptions', [
                'endpoint' => 'http://127.0.0.1/internal',
                'keys' => ['p256dh' => 'abc', 'auth' => 'xyz'],
            ])
            ->assertStatus(422);

        foreach (['https://127.0.0.1/internal', 'https://fcm.googleapis.com.example.test/fcm/send/a',
            'https://fcm.googleapis.com:8443/fcm/send/a', 'https://user@fcm.googleapis.com/fcm/send/a'] as $endpoint) {
            $this->withHeaders($headers)->postJson('/api/push/subscriptions', [
                'endpoint' => $endpoint, 'keys' => $this->subscriptionKeys(),
            ])->assertStatus(422);
        }
        $this->withHeaders($headers)->postJson('/api/push/subscriptions', [
            'endpoint' => 'https://fcm.googleapis.com/fcm/send/invalid', 'keys' => ['p256dh' => 'abc', 'auth' => 'xyz'],
        ])->assertStatus(422);

        $this->withHeaders($headers)
            ->postJson('/api/user-settings/reminders', [
                'leadMinutes' => 7,
                'quietStart' => '22:00',
                'quietEnd' => '06:00',
            ])
            ->assertStatus(422);

        $this->withHeaders($headers)
            ->postJson('/api/user-settings/reminders', [
                'leadMinutes' => 10,
                'quietEnabled' => true,
                'quietStart' => '99:99',
                'quietEnd' => '06:00',
            ])
            ->assertStatus(422);
    }

    public function test_subscription_lifecycle_test_push_and_expired_endpoint_cleanup(): void
    {
        $this->configureTestVapidKeys();
        $headers = $this->authUser('01TESTUSERPUSH000000000002', 'push-life@example.com');

        $fakeTransport = new class implements WebPushTransportInterface {
            /** @var array<int, array<string, mixed>> */
            public array $sentBatches = [];
            public bool $simulateGoneForFirst = false;

            public function sendBatch(array $subscriptions, array $payload): array
            {
                $this->sentBatches[] = ['subs' => $subscriptions, 'payload' => $payload];
                $reports = [];
                foreach ($subscriptions as $index => $sub) {
                    $expired = $this->simulateGoneForFirst && $index === 0;
                    $reports[] = [
                        'endpoint' => $sub['endpoint'],
                        'success' => !$expired,
                        'expired' => $expired,
                        'statusCode' => $expired ? 410 : 201,
                    ];
                }

                return $reports;
            }
        };
        $this->app->instance(WebPushTransportInterface::class, $fakeTransport);

        $endpointA = 'https://fcm.googleapis.com/fcm/send/sub-a';
        $endpointB = 'https://updates.push.services.mozilla.com/wpush/v2/sub-b';

        $this->withHeaders($headers)
            ->postJson('/api/push/subscriptions', [
                'endpoint' => $endpointA,
                'keys' => $this->subscriptionKeys(),
                'device_label' => 'Chrome on Windows',
            ])
            ->assertOk()
            ->assertJsonPath('subscriptionCount', 1);

        $this->withHeaders($headers)
            ->postJson('/api/push/subscriptions', [
                'endpoint' => $endpointB,
                'keys' => $this->subscriptionKeys(),
                'device_label' => 'Firefox on Linux',
            ])
            ->assertOk()
            ->assertJsonPath('subscriptionCount', 2);

        $this->withHeaders($headers)
            ->getJson('/api/push/config?endpoint='.urlencode($endpointA))
            ->assertOk()
            ->assertJsonPath('enabled', true)
            ->assertJsonPath('vapidPublicKey', 'test-public-key-value')
            ->assertJsonPath('subscriptionCount', 2)
            ->assertJsonPath('currentEndpointRegistered', true);

        $fakeTransport->simulateGoneForFirst = true;
        $this->withHeaders($headers)
            ->postJson('/api/push/test')
            ->assertOk()
            ->assertJsonPath('attempted', 2)
            ->assertJsonPath('delivered', 1)
            ->assertJsonPath('removedExpired', 1);

        $this->assertSame(1, DB::table('push_subscriptions')->where('user_id', '01TESTUSERPUSH000000000002')->count());
        $this->assertCount(1, $fakeTransport->sentBatches);
        $this->assertTrue($fakeTransport->sentBatches[0]['payload']['isTest']);

        $this->withHeaders($headers)
            ->deleteJson('/api/push/subscriptions', ['endpoint' => $endpointB])
            ->assertOk()
            ->assertJsonPath('subscriptionCount', 0);
    }

    public function test_reminder_preferences_persist_without_breaking_checklist_concurrency_and_account_erasure(): void
    {
        $this->configureTestVapidKeys();
        $userId = '01TESTUSERPUSH000000000003';
        $headers = $this->authUser($userId, 'push-prefs@example.com');

        $this->withHeaders($headers)
            ->postJson('/api/user-settings', [
                'custom_habits' => [
                    ['id' => 'walk', 'name' => 'Walk outside', 'points' => 2, 'startTime' => '07:30', 'reminderOffsetMinutes' => 10],
                ],
                'weekly_reviews' => ['listSaved' => true],
            ])
            ->assertOk();

        $beforeVersion = DB::table('user_settings')->where('user_id', $userId)->value('updated_at');

        $this->withHeaders($headers)
            ->postJson('/api/user-settings/reminders', [
                'leadMinutes' => 5,
                'quietEnabled' => true,
                'quietStart' => '22:00',
                'quietEnd' => '06:00',
                'hideHabitNames' => true,
            ])
            ->assertOk()
            ->assertJsonPath('preferences.leadMinutes', 5)
            ->assertJsonPath('preferences.quietEnabled', true)
            ->assertJsonPath('preferences.hideHabitNames', true);

        $afterVersion = DB::table('user_settings')->where('user_id', $userId)->value('updated_at');
        $this->assertSame($beforeVersion, $afterVersion);

        $this->withHeaders($headers)
            ->postJson('/api/push/subscriptions', [
                'endpoint' => 'https://fcm.googleapis.com/fcm/send/sub-export',
                'keys' => $this->subscriptionKeys(),
                'device_label' => 'Edge on Windows',
            ])
            ->assertOk();

        $export = $this->withHeaders($headers)->getJson('/api/account-export')->assertOk();
        $this->assertCount(1, $export->json('app.push_subscriptions'));
        $this->assertSame('Edge on Windows', $export->json('app.push_subscriptions.0.device_label'));
        $this->assertArrayNotHasKey('auth_token', $export->json('app.push_subscriptions.0'));

        $this->withHeaders($headers)->deleteJson('/api/user-account')->assertOk();
        $this->assertSame(0, DB::table('push_subscriptions')->where('user_id', $userId)->count());
        $this->assertSame(0, DB::table('push_dispatches')->where('user_id', $userId)->count());
    }

    public function test_scheduler_dispatches_timezone_aware_grouped_and_quiet_safe_pushes_with_signed_actions(): void
    {
        $this->configureTestVapidKeys();
        $userId = '01TESTUSERPUSH000000000004';
        $headers = $this->authUser($userId, 'push-sched@example.com');

        $fakeTransport = new class implements WebPushTransportInterface {
            /** @var array<int, array<string, mixed>> */
            public array $sent = [];

            public function sendBatch(array $subscriptions, array $payload): array
            {
                $this->sent[] = ['subs' => $subscriptions, 'payload' => $payload];

                return array_map(
                    static fn (array $sub): array => [
                        'endpoint' => $sub['endpoint'],
                        'success' => true,
                        'expired' => false,
                        'statusCode' => 201,
                    ],
                    $subscriptions,
                );
            }
        };
        $this->app->instance(WebPushTransportInterface::class, $fakeTransport);

        $this->withHeaders($headers)
            ->postJson('/api/push/subscriptions', [
                'endpoint' => 'https://fcm.googleapis.com/fcm/send/sub-sched',
                'keys' => $this->subscriptionKeys(),
            ])
            ->assertOk();

        $this->withHeaders($headers)
            ->postJson('/api/user-settings/time-zone', ['time_zone' => 'Asia/Kolkata'])
            ->assertOk();

        $this->withHeaders($headers)
            ->postJson('/api/user-settings', [
                'custom_habits' => [
                    ['id' => 'quiet-dawn', 'name' => 'Dawn stretch', 'points' => 1, 'startTime' => '05:30'],
                    ['id' => 'muted', 'name' => 'Muted walk', 'points' => 1, 'startTime' => '08:00', 'reminderMuted' => true],
                    ['id' => 'water', 'name' => 'Drink water', 'points' => 1, 'startTime' => '08:00'],
                    ['id' => 'focus', 'name' => 'Deep work', 'points' => 3, 'startTime' => '08:05', 'reminderOffsetMinutes' => 5],
                    ['id' => 'walk', 'name' => 'Walk outside', 'points' => 2, 'startTime' => '09:10', 'reminderOffsetMinutes' => 10],
                ],
                'weekly_reviews' => ['listSaved' => true],
            ])
            ->assertOk();

        $this->withHeaders($headers)
            ->postJson('/api/user-settings/reminders', [
                'leadMinutes' => 0,
                'quietEnabled' => true,
                'quietStart' => '22:00',
                'quietEnd' => '06:00',
                'hideHabitNames' => false,
            ])
            ->assertOk();

        // 05:30 IST -> suppressed by overnight quiet hours 22:00-06:00
        CarbonImmutable::setTestNow(new DateTimeImmutable('2026-12-17 05:30:00', new DateTimeZone('Asia/Kolkata')));
        $this->artisan('habuilt:dispatch-reminders')->assertExitCode(0);
        $this->assertCount(0, $fakeTransport->sent);

        // 08:00 IST -> 'water' (08:00, 0m) + 'focus' (08:05, 5m lead) group cleanly while 'muted' is skipped
        CarbonImmutable::setTestNow(new DateTimeImmutable('2026-12-17 08:00:00', new DateTimeZone('Asia/Kolkata')));
        $this->artisan('habuilt:dispatch-reminders')->assertExitCode(0);
        $this->artisan('habuilt:dispatch-reminders')->assertExitCode(0); // idempotent on second run in same minute
        $this->assertCount(1, $fakeTransport->sent);
        $this->assertTrue($fakeTransport->sent[0]['payload']['isGrouped']);
        $this->assertSame('Drink water + 1 more at 08:00', $fakeTransport->sent[0]['payload']['title']);

        // 09:00 IST -> 'walk' (09:10 with 10m lead) sends individual push with signed actions
        CarbonImmutable::setTestNow(new DateTimeImmutable('2026-12-17 09:00:00', new DateTimeZone('Asia/Kolkata')));
        $this->artisan('habuilt:dispatch-reminders')->assertExitCode(0);
        $this->assertCount(2, $fakeTransport->sent);
        $singlePayload = $fakeTransport->sent[1]['payload'];
        $this->assertFalse($singlePayload['isGrouped']);
        $this->assertSame('Walk outside at 09:10', $singlePayload['title']);
        $this->assertSame('Starts in 10 min.', $singlePayload['body']);
        $this->assertNotEmpty($singlePayload['snoozeToken']);
        $this->assertNotEmpty($singlePayload['markToken']);
        $this->assertSame($userId, $singlePayload['ownerId']);
        $subscription = DB::table('push_subscriptions')->where('user_id', $userId)->first();
        $future = app(PushActionTokenService::class)->sign($userId, 'walk', '2026-12-18', 'mark-done', '', CarbonImmutable::now()->getTimestamp(), $subscription->id, $subscription->auth_session_id);
        $this->postJson('/api/push/action', ['token' => $future])->assertStatus(422);
        $this->withHeaders($headers)->postJson('/api/push/snooze', ['habit_id' => 'unknown'])->assertStatus(422);

        // Tampered action token is rejected
        $this->postJson('/api/push/action', ['token' => $singlePayload['markToken'].'tamper'])->assertStatus(401);

        // Snooze action schedules a +10m follow-up push (09:10 IST), then mark-done records points on server
        $this->postJson('/api/push/action', ['token' => $singlePayload['snoozeToken']])
            ->assertOk()
            ->assertJsonPath('action', 'snooze');

        CarbonImmutable::setTestNow(new DateTimeImmutable('2026-12-17 09:10:00', new DateTimeZone('Asia/Kolkata')));
        $this->artisan('habuilt:dispatch-reminders')->assertExitCode(0);
        $this->assertCount(3, $fakeTransport->sent);
        $this->assertSame('Snoozed reminder.', $fakeTransport->sent[2]['payload']['body']);

        // Closed-tab mark-done commits authoritative server points (2) to habit_check_ins
        $this->postJson('/api/push/action', ['token' => $singlePayload['markToken']])
            ->assertOk()
            ->assertJsonPath('action', 'mark-done')
            ->assertJsonPath('points', 2);

        $checkIn = DB::table('habit_check_ins')
            ->where('user_id', $userId)
            ->where('habit_id', 'walk')
            ->first();
        $this->assertNotNull($checkIn);
        $this->assertSame('web_push_action', $checkIn->source);
        $this->assertSame(2, (int) $checkIn->points);

        // Hide habit names masks lockscreen copy
        $prefs = ReminderPreferences::normalize(['leadMinutes' => 5, 'hideHabitNames' => true]);
        $masked = ReminderPreferences::buildPushPayload(
            [['habitId' => 'walk', 'habitName' => 'Walk outside', 'date' => '2026-12-17', 'startTime' => '09:10', 'leadMinutes' => 5, 'snoozed' => false]],
            $prefs,
            $userId,
            app(PushActionTokenService::class),
            new DateTimeImmutable('2026-12-17 09:05:00', new DateTimeZone('Asia/Kolkata')),
        );
        $this->assertSame('Scheduled habit at 09:10', $masked['title']);
        $this->assertSame('', app(PushActionTokenService::class)->verify($masked['markToken'], strtotime('2026-12-17 03:35:00 UTC'))['hname']);

        // Re-read privacy settings and completion state when the queued message actually sends.
        Bus::fake([SendWebPushNotification::class]);
        CarbonImmutable::setTestNow(new DateTimeImmutable('2026-12-18 08:00:00', new DateTimeZone('Asia/Kolkata')));
        $this->artisan('habuilt:dispatch-reminders')->assertExitCode(0);
        $job = Bus::dispatched(SendWebPushNotification::class)->sole();
        $this->assertCount(2, $job->payload);
        $this->assertArrayNotHasKey('habitName', $job->payload[0]);
        $this->withHeaders($headers)->postJson('/api/user-settings/reminders', ['hideHabitNames' => true])->assertOk();
        $waterToken = app(PushActionTokenService::class)->sign($userId, 'water', '2026-12-18', 'mark-done', '', CarbonImmutable::now()->getTimestamp(), $subscription->id, $subscription->auth_session_id);
        $this->postJson('/api/push/action', ['token' => $waterToken])->assertOk();
        CarbonImmutable::setTestNow(new DateTimeImmutable('2026-12-18 08:01:00', new DateTimeZone('Asia/Kolkata')));
        app()->call([$job, 'handle']);
        $this->assertCount(4, $fakeTransport->sent);
        $payload = $fakeTransport->sent[3]['payload'];
        $this->assertSame('focus', $payload['habitId']);
        $this->assertSame('Scheduled habit at 08:05', $payload['title']);
        $this->assertSame('Starts in 4 min.', $payload['body']);
        $this->assertFalse($payload['isGrouped']);
        CarbonImmutable::setTestNow(new DateTimeImmutable('2026-12-18 08:06:00', new DateTimeZone('Asia/Kolkata')));
        app()->call([$job, 'handle']);
        $this->assertCount(4, $fakeTransport->sent);
        // A remote sign-out also invalidates previously delivered action tokens.
        app(LocalAuthService::class)->revokeSessionFamily($userId, $subscription->auth_session_id);
        $this->postJson('/api/push/action', ['token' => $payload['markToken']])->assertStatus(401);
        $newSession = app(LocalAuthService::class)->issueSessionForUser(DB::table('users')->where('id', $userId)->first());
        $newHeaders = ['Authorization' => 'Bearer '.$newSession['access_token']];
        $this->withHeaders($newHeaders)->getJson('/api/push/config?endpoint='.urlencode($subscription->endpoint))->assertOk()
            ->assertJsonPath('subscriptionCount', 0)->assertJsonPath('currentEndpointNeedsBinding', true);
        $this->withHeaders($newHeaders)->postJson('/api/push/test')->assertStatus(422);
        $this->assertCount(4, $fakeTransport->sent);
        $this->withHeaders($newHeaders)->postJson('/api/push/subscriptions', [
            'endpoint' => $subscription->endpoint, 'keys' => $this->subscriptionKeys(),
        ])->assertOk()->assertJsonPath('subscriptionCount', 1);
        $this->postJson('/api/push/action', ['token' => $payload['markToken']])->assertStatus(401);
        CarbonImmutable::setTestNow();
    }

    public function test_vapid_key_generation_command_outputs_valid_keys(): void
    {
        $this->artisan('habuilt:vapid-keys')
            ->expectsOutputToContain('VAPID_PUBLIC_KEY=')
            ->expectsOutputToContain('VAPID_PRIVATE_KEY=')
            ->assertExitCode(0);
    }
}
