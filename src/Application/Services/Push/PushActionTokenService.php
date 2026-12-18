<?php

declare(strict_types=1);

namespace App\Services\Push;

/**
 * Signs and verifies short-lived notification action capability tokens so
 * closed-tab notification buttons can mark a habit done or snooze 10 minutes
 * without touching browser refresh token cookies.
 */
final class PushActionTokenService
{
    public const VALID_ACTIONS = ['mark-done', 'snooze'];

    private const DEFAULT_TTL_SECONDS = 43200; // 12 hours

    public function sign(
        string $userId,
        string $habitId,
        string $date,
        string $action,
        string $habitName = '',
        ?int $nowEpoch = null,
        ?string $subscriptionId = null,
        ?string $sessionId = null,
    ): string {
        $issued = $nowEpoch ?? now()->getTimestamp();
        $payload = [
            'sub' => $userId,
            'hid' => $habitId,
            'date' => $date,
            'act' => $action,
            'hname' => mb_substr(trim($habitName), 0, 120),
            'exp' => $issued + self::DEFAULT_TTL_SECONDS,
            'subscription_id' => $subscriptionId,
            'session_id' => $sessionId,
        ];
        $encoded = $this->base64UrlEncode((string) json_encode($payload, JSON_THROW_ON_ERROR));
        $secret = $this->secret();
        if ($secret === '') {
            throw new \RuntimeException('Push action signing is not configured.');
        }
        $sig = hash_hmac('sha256', $encoded, $secret, true);

        return $encoded.'.'.$this->base64UrlEncode($sig);
    }

    /**
     * @return array{sub: string, hid: string, date: string, act: string, hname: string, exp: int, subscription_id: string|null, session_id: string|null}|null
     */
    public function verify(string $token, ?int $nowEpoch = null): ?array
    {
        $parts = explode('.', trim($token), 2);
        if (count($parts) !== 2 || $parts[0] === '' || $parts[1] === '') {
            return null;
        }
        [$encoded, $sigB64] = $parts;
        $secret = $this->secret();
        if ($secret === '') {
            return null;
        }
        $expected = $this->base64UrlEncode(hash_hmac('sha256', $encoded, $secret, true));
        if (!hash_equals($expected, $sigB64)) {
            return null;
        }

        $rawJson = $this->base64UrlDecode($encoded);
        if ($rawJson === null) {
            return null;
        }
        $data = json_decode($rawJson, true);
        if (!is_array($data)) {
            return null;
        }

        $sub = trim((string) ($data['sub'] ?? ''));
        $hid = trim((string) ($data['hid'] ?? ''));
        $date = trim((string) ($data['date'] ?? ''));
        $act = trim((string) ($data['act'] ?? ''));
        $exp = (int) ($data['exp'] ?? 0);
        if (
            $sub === ''
            || $hid === ''
            || preg_match('/^\d{4}-\d{2}-\d{2}$/', $date) !== 1
            || !in_array($act, self::VALID_ACTIONS, true)
            || $exp < ($nowEpoch ?? now()->getTimestamp())
        ) {
            return null;
        }

        return [
            'sub' => $sub,
            'hid' => $hid,
            'date' => $date,
            'act' => $act,
            'hname' => is_string($data['hname'] ?? null) ? trim($data['hname']) : '',
            'exp' => $exp,
            'subscription_id' => is_string($data['subscription_id'] ?? null) ? $data['subscription_id'] : null,
            'session_id' => is_string($data['session_id'] ?? null) ? $data['session_id'] : null,
        ];
    }

    private function secret(): string
    {
        $secret = trim((string) config('habuilt.web_push.action_secret', ''));
        if ($secret === '') {
            $secret = trim((string) config('app.key', ''));
        }
        return $secret;
    }

    private function base64UrlEncode(string $raw): string
    {
        return rtrim(strtr(base64_encode($raw), '+/', '-_'), '=');
    }

    private function base64UrlDecode(string $encoded): ?string
    {
        $padded = strtr($encoded, '-_', '+/');
        $mod = strlen($padded) % 4;
        if ($mod > 0) {
            $padded .= str_repeat('=', 4 - $mod);
        }
        $decoded = base64_decode($padded, true);

        return $decoded === false ? null : $decoded;
    }
}
