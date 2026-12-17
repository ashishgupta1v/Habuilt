<?php

declare(strict_types=1);

namespace App\Services\Push;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;

final class WebPushService
{
    public function __construct(
        private readonly WebPushTransportInterface $transport,
    ) {
    }

    public function isConfigured(): bool
    {
        return trim((string) config('habuilt.web_push.public_key', '')) !== ''
            && trim((string) config('habuilt.web_push.private_key', '')) !== ''
            && trim((string) config('habuilt.web_push.subject', '')) !== '';
    }

    public function publicKey(): string
    {
        return trim((string) config('habuilt.web_push.public_key', ''));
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

        $query = DB::table('push_subscriptions')->where('user_id', $userId);
        if ($onlyEndpoint !== null && $onlyEndpoint !== '') {
            $query->where('endpoint_hash', hash('sha256', $onlyEndpoint));
        }

        $rows = $query->get();
        if ($rows->isEmpty()) {
            return ['attempted' => 0, 'delivered' => 0, 'failed' => 0, 'removedExpired' => 0];
        }

        $subscriptions = [];
        foreach ($rows as $row) {
            $subscriptions[] = [
                'id' => (string) $row->id,
                'endpoint' => (string) $row->endpoint,
                'public_key' => (string) $row->public_key,
                'auth_token' => (string) $row->auth_token,
                'content_encoding' => (string) ($row->content_encoding ?? 'aes128gcm'),
            ];
        }

        $reports = $this->transport->sendBatch($subscriptions, $payload);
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
