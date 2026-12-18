<?php

declare(strict_types=1);

namespace App\Services\Push;

final class PushSubscriptionPolicy
{
    public static function allowsEndpoint(string $endpoint): bool
    {
        if ($endpoint === '' || strlen($endpoint) > 2048 || preg_match('/[\x00-\x20\x7f\\\\]/', $endpoint) === 1) {
            return false;
        }
        $parts = parse_url($endpoint);
        if (!is_array($parts) || strtolower($parts['scheme'] ?? '') !== 'https'
            || isset($parts['user']) || isset($parts['pass']) || isset($parts['fragment'])
            || (isset($parts['port']) && $parts['port'] !== 443) || empty($parts['path'])) {
            return false;
        }
        $host = strtolower($parts['host'] ?? '');
        return in_array($host, ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'push.services.mozilla.com'], true)
            || preg_match('/^(?:[a-z0-9-]+\.)+(?:push\.apple\.com|notify\.windows\.com)$/D', $host) === 1;
    }

    public static function validKeys(string $publicKey, string $authToken): bool
    {
        $key = self::decode($publicKey);
        $secret = self::decode($authToken);
        if ($key === false || strlen($key) !== 65 || $key[0] !== "\x04"
            || $secret === false || strlen($secret) !== 16) {
            return false;
        }
        $der = hex2bin('3059301306072a8648ce3d020106082a8648ce3d030107034200').$key;
        $pem = "-----BEGIN PUBLIC KEY-----\n".chunk_split(base64_encode($der), 64, "\n")."-----END PUBLIC KEY-----\n";
        return @openssl_pkey_get_public($pem) !== false;
    }

    private static function decode(string $key): string|false
    {
        if (strlen($key) > 255 || preg_match('/^[A-Za-z0-9_-]+={0,2}$/D', $key) !== 1) {
            return false;
        }
        return base64_decode(strtr($key, '-_', '+/'), true);
    }
}
