<?php

declare(strict_types=1);

namespace App\Services\Push;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;

final class WebPushService
{
    public function __construct(
        private readonly WebPushTransportInterface $transport,
        private readonly PushActionTokenService $signer,
    ) {
    }

    public function isConfigured(): bool
    {
        return trim((string) config('habuilt.web_push.public_key', '')) !== ''
            && trim((string) config('habuilt.web_push.private_key', '')) !== ''
            && trim((string) config('habuilt.web_push.subject', '')) !== ''
            && (trim((string) config('habuilt.web_push.action_secret', '')) !== '' || trim((string) config('app.key', '')) !== '');
    }

    public function publicKey(): string
    {
        return trim((string) config('habuilt.web_push.public_key', ''));
    }

    public function activeSubscriptions(?string $userId = null): Builder
    {
        $query = DB::table('push_subscriptions')
            ->whereNotNull('auth_session_id')
            ->whereExists(function (Builder $query): void {
                $query->selectRaw('1')->from('auth_refresh_tokens')
                    ->whereColumn('auth_refresh_tokens.user_id', 'push_subscriptions.user_id')
                    ->whereColumn('auth_refresh_tokens.family_id', 'push_subscriptions.auth_session_id')
                    ->whereNull('auth_refresh_tokens.revoked_at')
                    ->where('auth_refresh_tokens.expires_at', '>', now()->utc());
            });

        return $userId === null ? $query : $query->where('user_id', $userId);
    }

    /**
     * @param array<string, mixed> $payload
     * @return array{attempted: int, delivered: int, failed: int, removedExpired: int}
     */
    public function sendToUser(string $userId, array $payload, ?string $onlyEndpoint = null): array
    {
        if (!$this->isConfigured() || !Schema::hasTable('push_subscriptions')) {
            return ['attempted' => 0, 'delivered' => 0, 'failed' => 0, 'removedExpired' => 0];
        }

        $query = $this->activeSubscriptions($userId);
        if ($onlyEndpoint !== null && $onlyEndpoint !== '') {
            $query->where('endpoint_hash', hash('sha256', $onlyEndpoint));
        }

        $rows = $query->get();
        if ($rows->isEmpty()) {
            return ['attempted' => 0, 'delivered' => 0, 'failed' => 0, 'removedExpired' => 0];
        }

        $subscriptions = [];
        foreach ($rows as $row) {
            if (!PushSubscriptionPolicy::allowsEndpoint((string) $row->endpoint)
                || !PushSubscriptionPolicy::validKeys((string) $row->public_key, (string) $row->auth_token)) {
                continue;
            }
            $subscriptions[] = [
                'id' => (string) $row->id,
                'auth_session_id' => (string) $row->auth_session_id,
                'endpoint' => (string) $row->endpoint,
                'public_key' => (string) $row->public_key,
                'auth_token' => (string) $row->auth_token,
                'content_encoding' => (string) ($row->content_encoding ?? 'aes128gcm'),
            ];
        }

        if ($subscriptions === []) {
            return ['attempted' => 0, 'delivered' => 0, 'failed' => 0, 'removedExpired' => 0];
        }

        $reports = [];
        if (isset($payload['markToken'], $payload['snoozeToken'])) {
            $mark = $this->signer->verify($payload['markToken']);
            $snooze = $this->signer->verify($payload['snoozeToken']);
            if ($mark === null || $snooze === null) {
                return ['attempted' => 0, 'delivered' => 0, 'failed' => 0, 'removedExpired' => 0];
            }
            foreach ($subscriptions as $subscription) {
                $scopedPayload = $payload;
                foreach (['markToken' => $mark, 'snoozeToken' => $snooze] as $key => $claims) {
                    $scopedPayload[$key] = $this->signer->sign($userId, $claims['hid'], $claims['date'], $claims['act'], '', null, $subscription['id'], $subscription['auth_session_id']);
                }
                array_push($reports, ...$this->transport->sendBatch([$subscription], $scopedPayload));
            }
        } else {
            $reports = $this->transport->sendBatch($subscriptions, $payload);
        }
        $delivered = 0;
        $failed = 0;
        $removed = 0;
        $now = now();

        foreach ($reports as $report) {
            $hash = hash('sha256', $report['endpoint']);
            if ($report['success']) {
                $delivered++;
                DB::table('push_subscriptions')
                    ->where('user_id', $userId)
                    ->where('endpoint_hash', $hash)
                    ->update(['last_seen_at' => $now, 'updated_at' => $now]);
                continue;
            }

            if ($report['expired'] || in_array($report['statusCode'], [404, 410], true)) {
                $removed += DB::table('push_subscriptions')
                    ->where('user_id', $userId)
                    ->where('endpoint_hash', $hash)
                    ->delete();
                continue;
            }

            $failed++;
            Log::warning('Web Push delivery failed', [
                'status' => $report['statusCode'],
            ]);
        }

        return [
            'attempted' => count($subscriptions),
            'delivered' => $delivered,
            'failed' => $failed,
            'removedExpired' => $removed,
        ];
    }
}
