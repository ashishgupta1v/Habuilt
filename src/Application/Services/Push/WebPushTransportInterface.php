<?php

declare(strict_types=1);

namespace App\Services\Push;

/**
 * Transport boundary for Web Push delivery so unit tests can verify delivery
 * and 404/410 endpoint pruning without external network requests.
 */
interface WebPushTransportInterface
{
    /**
     * @param array<int, array{id: string, endpoint: string, public_key: string, auth_token: string, content_encoding: string}> $subscriptions
     * @param array<string, mixed> $payload
     * @return array<int, array{endpoint: string, success: bool, expired: bool, statusCode: int|null}>
     */
    public function sendBatch(array $subscriptions, array $payload): array;
}
