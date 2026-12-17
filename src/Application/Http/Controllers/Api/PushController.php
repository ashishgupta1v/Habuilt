<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Services\Ledger\SpaCheckInLedger;
use App\Services\Push\PushActionTokenService;
use App\Services\Push\ReminderPreferences;
use App\Services\Push\WebPushService;
use App\Support\CurrentUserResolver;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

final class PushController
{
    public function __construct(
        private readonly CurrentUserResolver $users,
        private readonly WebPushService $push,
        private readonly PushActionTokenService $signer,
        private readonly SpaCheckInLedger $checkIns,
    ) {
    }

    public function config(Request $request): JsonResponse
    {
        $userId = $this->users->authenticatedSubject($request);
        if ($userId === null) {
            return response()->json(['error' => 'Unauthenticated'], 401);
        }

        $subscriptions = Schema::hasTable('push_subscriptions')
            ? DB::table('push_subscriptions')->where('user_id', $userId)->get(['id', 'endpoint_hash', 'device_label', 'last_seen_at'])
            : collect();
        $endpoint = trim((string) $request->query('endpoint', ''));
        $currentMatch = $endpoint !== '' && $subscriptions->contains('endpoint_hash', hash('sha256', $endpoint));

        $prefs = ReminderPreferences::defaults();
        if (Schema::hasTable('user_settings') && Schema::hasColumn('user_settings', 'reminder_preferences')) {
            $raw = DB::table('user_settings')->where('user_id', $userId)->value('reminder_preferences');
            $prefs = ReminderPreferences::normalize($raw);
        }

        return response()->json([
            'enabled' => $this->push->isConfigured(),
            'vapidPublicKey' => $this->push->isConfigured() ? $this->push->publicKey() : null,
            'subscriptionCount' => $subscriptions->count(),
            'currentEndpointRegistered' => $currentMatch,
            'preferences' => $prefs,
        ]);
    }

    public function storeSubscription(Request $request): JsonResponse
    {
        $userId = $this->users->authenticatedSubject($request);
        if ($userId === null) {
            return response()->json(['error' => 'Unauthenticated'], 401);
        }

        $endpoint = trim((string) $request->input('endpoint', ''));
        $keys = $request->input('keys', []);
        $publicKey = is_array($keys) ? trim((string) ($keys['p256dh'] ?? '')) : '';
        $authToken = is_array($keys) ? trim((string) ($keys['auth'] ?? '')) : '';
        $encoding = trim((string) $request->input('contentEncoding', 'aes128gcm'));
        $deviceLabel = trim((string) $request->input('device_label', ''));

        $parsed = parse_url($endpoint);
        $scheme = is_array($parsed) ? strtolower((string) ($parsed['scheme'] ?? '')) : '';
        if (
            $endpoint === ''
            || strlen($endpoint) > 2048
            || $scheme !== 'https'
            || empty($parsed['host'])
            || $publicKey === ''
            || $authToken === ''
        ) {
            return response()->json(['error' => 'Valid HTTPS push subscription keys are required.'], 422);
        }

        if (!in_array($encoding, ['aes128gcm', 'aesgcm'], true)) {
            $encoding = 'aes128gcm';
        }

        $hash = hash('sha256', $endpoint);
        $now = now();
        $existing = DB::table('push_subscriptions')->where('endpoint_hash', $hash)->first();

        $record = [
            'id' => $existing->id ?? (string) Str::uuid(),
            'user_id' => $userId,
            'endpoint_hash' => $hash,
            'endpoint' => $endpoint,
            'public_key' => $publicKey,
            'auth_token' => $authToken,
            'content_encoding' => $encoding,
            'device_label' => $deviceLabel !== '' ? mb_substr($deviceLabel, 0, 120) : null,
            'last_seen_at' => $now,
            'created_at' => $existing->created_at ?? $now,
            'updated_at' => $now,
        ];

        DB::table('push_subscriptions')->upsert([$record], ['endpoint_hash'], [
            'user_id',
            'endpoint',
            'public_key',
            'auth_token',
            'content_encoding',
            'device_label',
            'last_seen_at',
            'updated_at',
        ]);

        return response()->json([
            'success' => true,
            'subscriptionCount' => DB::table('push_subscriptions')->where('user_id', $userId)->count(),
        ]);
    }

    public function destroySubscription(Request $request): JsonResponse
    {
        $userId = $this->users->authenticatedSubject($request);
        if ($userId === null) {
            return response()->json(['error' => 'Unauthenticated'], 401);
        }

        $endpoint = trim((string) $request->input('endpoint', ''));
        $query = DB::table('push_subscriptions')->where('user_id', $userId);
        if ($endpoint !== '') {
            $query->where('endpoint_hash', hash('sha256', $endpoint));
        }
        $query->delete();

        return response()->json([
            'success' => true,
            'subscriptionCount' => DB::table('push_subscriptions')->where('user_id', $userId)->count(),
        ]);
    }

    public function sendTest(Request $request): JsonResponse
    {
        $userId = $this->users->authenticatedSubject($request);
        if ($userId === null) {
            return response()->json(['error' => 'Unauthenticated'], 401);
        }

        if (!$this->push->isConfigured()) {
            return response()->json(['error' => 'Web Push is not configured on this server.'], 422);
        }

        $endpoint = trim((string) $request->input('endpoint', ''));
        $result = $this->push->sendToUser($userId, [
            'title' => 'Habuilt test reminder',
            'body' => 'This is a test of Web Push notifications on this device.',
            'tag' => 'habuilt-test-reminder',
            'isTest' => true,
            'url' => '/?tab=today',
        ], $endpoint !== '' ? $endpoint : null);

        if ($result['attempted'] === 0) {
            return response()->json(['error' => 'Enable browser push notifications on this device first.'], 422);
        }
        if ($result['delivered'] === 0) {
            return response()->json(['error' => 'Push delivery could not reach this browser subscription.'], 422);
        }

        return response()->json(['success' => true] + $result);
    }

    public function savePreferences(Request $request): JsonResponse
    {
        $userId = $this->users->authenticatedSubject($request);
        if ($userId === null) {
            return response()->json(['error' => 'Unauthenticated'], 401);
        }

        $leadRaw = $request->input('leadMinutes', 0);
        if (!is_numeric($leadRaw) || !in_array((int) $leadRaw, ReminderPreferences::VALID_OFFSETS, true)) {
            return response()->json(['error' => 'Choose At start, 5, 10, or 15 minutes before.'], 422);
        }

        $quietStart = trim((string) $request->input('quietStart', '22:00'));
        $quietEnd = trim((string) $request->input('quietEnd', '06:00'));
        if (
            ReminderPreferences::parseClockMinutes($quietStart) === null
            || ReminderPreferences::parseClockMinutes($quietEnd) === null
        ) {
            return response()->json(['error' => 'Quiet hours must use HH:MM format.'], 422);
        }

        $saved = DB::transaction(function () use ($userId, $request, $leadRaw, $quietStart, $quietEnd): array {
            $existing = DB::table('user_settings')->where('user_id', $userId)->lockForUpdate()->first();
            $current = ReminderPreferences::normalize($existing->reminder_preferences ?? null);
            $next = [
                'leadMinutes' => (int) $leadRaw,
                'quietEnabled' => (bool) $request->boolean('quietEnabled'),
                'quietStart' => ReminderPreferences::normalizeClock($quietStart, '22:00'),
                'quietEnd' => ReminderPreferences::normalizeClock($quietEnd, '06:00'),
                'hideHabitNames' => (bool) $request->boolean('hideHabitNames'),
                'snoozedUntil' => $request->boolean('clearSnoozes') ? [] : $current['snoozedUntil'],
            ];

            $encoded = json_encode($next, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
            if ($existing === null) {
                DB::table('user_settings')->upsert([
                    'user_id' => $userId,
                    'reminder_preferences' => $encoded,
                    'created_at' => now(),
                ], ['user_id'], ['reminder_preferences']);
            } else {
                DB::table('user_settings')->where('user_id', $userId)->update([
                    'reminder_preferences' => $encoded,
                ]);
            }

            return $next;
        });

        return response()->json([
            'success' => true,
            'preferences' => $saved,
        ]);
    }

    public function snoozeHabit(Request $request): JsonResponse
    {
        $userId = $this->users->authenticatedSubject($request);
        if ($userId === null) {
            return response()->json(['error' => 'Unauthenticated'], 401);
        }

        $habitId = trim((string) $request->input('habit_id', ''));
        $minutes = max(1, min(60, (int) $request->input('minutes', 10)));
        if ($habitId === '') {
            return response()->json(['error' => 'habit_id is required.'], 422);
        }

        $date = trim((string) $request->input('completed_on', ''));
        if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $date) !== 1) {
            $zone = DB::table('user_settings')->where('user_id', $userId)->value('time_zone');
            $date = now(ReminderPreferences::resolveTimeZone(is_string($zone) ? $zone : null))->toDateString();
        }

        $fireEpochMs = $this->scheduleSnooze($userId, $habitId, $date, $minutes);

        return response()->json([
            'success' => true,
            'habit_id' => $habitId,
            'fire_at_epoch_ms' => $fireEpochMs,
        ]);
    }

    /**
     * Public HMAC-verified action handler invoked by the Service Worker when the
     * user taps Mark done or Snooze 10m with all app tabs closed.
     */
    public function handleSignedAction(Request $request): JsonResponse
    {
        $token = trim((string) $request->input('token', ''));
        $claims = $token !== '' ? $this->signer->verify($token) : null;
        if ($claims === null) {
            return response()->json(['error' => 'Invalid or expired notification action token.'], 401);
        }

        $userId = $claims['sub'];
        $habitId = $claims['hid'];
        $date = $claims['date'];
        $action = $claims['act'];

        if ($action === 'mark-done') {
            $parts = explode('-', $date);
            $monthKey = $parts[0].'-'.$parts[1];
            $day = (int) $parts[2];
            $recorded = $this->checkIns->record(
                $userId,
                $habitId,
                $monthKey,
                $day,
                $date,
                $claims['hname'],
                source: 'web_push_action',
            );
            if ($recorded === null) {
                return response()->json(['error' => 'Habit not found on this account.'], 422);
            }

            return response()->json([
                'success' => true,
                'action' => 'mark-done',
                'habit_id' => $habitId,
                'completed_on' => $date,
                'points' => $recorded,
            ]);
        }

        $fireEpochMs = $this->scheduleSnooze($userId, $habitId, $date, 10);

        return response()->json([
            'success' => true,
            'action' => 'snooze',
            'habit_id' => $habitId,
            'completed_on' => $date,
            'fire_at_epoch_ms' => $fireEpochMs,
        ]);
    }

    private function scheduleSnooze(string $userId, string $habitId, string $date, int $minutes): int
    {
        $fireEpochMs = (intdiv(now()->getTimestamp(), 60) + $minutes) * 60000;

        DB::transaction(function () use ($userId, $habitId, $date, $fireEpochMs): void {
            $existing = DB::table('user_settings')->where('user_id', $userId)->lockForUpdate()->first();
            $prefs = ReminderPreferences::normalize($existing->reminder_preferences ?? null);
            $prefs['snoozedUntil'][$habitId] = [
                'date' => $date,
                'epochMs' => $fireEpochMs,
            ];
            $encoded = json_encode($prefs, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);

            if ($existing === null) {
                DB::table('user_settings')->upsert([
                    'user_id' => $userId,
                    'reminder_preferences' => $encoded,
                    'created_at' => now(),
                ], ['user_id'], ['reminder_preferences']);
            } else {
                DB::table('user_settings')->where('user_id', $userId)->update([
                    'reminder_preferences' => $encoded,
                ]);
            }
        });

        return $fireEpochMs;
    }
}
