<?php

declare(strict_types=1);

namespace App\Services\Push;

use GuzzleHttp\Client;
use Minishlink\WebPush\Subscription;
use Minishlink\WebPush\WebPush;

final class MinishlinkWebPushTransport implements WebPushTransportInterface
{
    public function sendBatch(array $subscriptions, array $payload): array
    {
        $publicKey = trim((string) config('habuilt.web_push.public_key', ''));
        $privateKey = trim((string) config('habuilt.web_push.private_key', ''));
        $subject = trim((string) config('habuilt.web_push.subject', 'mailto:support@habuilt.com'));
        if ($publicKey === '' || $privateKey === '' || $subject === '' || $subscriptions === []) {
            return [];
        }

        $webPush = new WebPush([
            'VAPID' => [
                'subject' => $subject,
                'publicKey' => $publicKey,
                'privateKey' => $privateKey,
            ],
        ], [
            'TTL' => 900,
            'urgency' => 'normal',
        ], new Client(['allow_redirects' => false, 'connect_timeout' => 5, 'timeout' => 10]));
        $webPush->setReuseVAPIDHeaders(true);

        $encodedPayload = json_encode($payload, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
        foreach ($subscriptions as $sub) {
            $webPush->queueNotification(
                Subscription::create([
                    'endpoint' => $sub['endpoint'],
                    'publicKey' => $sub['public_key'],
                    'authToken' => $sub['auth_token'],
                    'contentEncoding' => $sub['content_encoding'] !== '' ? $sub['content_encoding'] : 'aes128gcm',
                ]),
                $encodedPayload,
                [
                    'TTL' => 900,
                    'urgency' => 'normal',
                    'topic' => substr((string) ($payload['tag'] ?? 'habuilt-reminder'), 0, 32),
                ],
            );
        }

        $reports = [];
        foreach ($webPush->flush() as $report) {
            $response = $report->getResponse();
            $reports[] = [
                'endpoint' => $report->getEndpoint(),
                'success' => $report->isSuccess(),
                'expired' => $report->isSubscriptionExpired(),
                'statusCode' => $response?->getStatusCode(),
            ];
        }

        return $reports;
    }
}
