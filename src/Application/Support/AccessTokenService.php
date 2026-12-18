<?php

declare(strict_types=1);

namespace App\Support;

use RuntimeException;

/**
 * Issues and verifies Habuilt HS256 JWT access tokens.
 * alg "none" and every asymmetric/unknown algorithm are rejected.
 */
final class AccessTokenService
{
    public function issue(string $userId, ?int $ttlSeconds = null, ?string $sessionId = null): string
    {
        $secret = (string) config('services.auth.jwt_secret', '');
        if ($secret === '') {
            throw new RuntimeException('JWT signing secret is not configured.');
        }

        $ttl = max(60, $ttlSeconds ?? (int) config('services.auth.access_ttl', 3600));
        $now = time();
        $header = $this->base64UrlEncode((string) json_encode(['alg' => 'HS256', 'typ' => 'JWT']));
        $claims = [
            'sub' => $userId,
            'iss' => 'habuilt',
            'aud' => 'authenticated',
            'iat' => $now,
            'exp' => $now + $ttl,
        ];
        if (is_string($sessionId) && $sessionId !== '') {
            $claims['sid'] = $sessionId;
        }
        $payload = $this->base64UrlEncode((string) json_encode($claims));
        $signature = $this->base64UrlEncode(hash_hmac('sha256', $header.'.'.$payload, $secret, true));

        return $header.'.'.$payload.'.'.$signature;
    }

    /**
     * @return array{ok: bool, sub: string, sid: string|null, error: string}
     */
    public function verify(string $token): array
    {
        $parts = explode('.', $token);
        if (count($parts) !== 3 || $parts[0] === '' || $parts[1] === '') {
            return $this->fail('Unauthenticated: Malformed token structure');
        }

        [$headerB64, $payloadB64, $sigB64] = $parts;
        $header = json_decode($this->base64UrlDecode($headerB64), true);
        $payload = json_decode($this->base64UrlDecode($payloadB64), true);

        if (!is_array($header) || !is_array($payload) || !isset($payload['sub']) || !is_string($payload['sub']) || $payload['sub'] === '') {
            return $this->fail('Unauthenticated: Invalid token payload');
        }

        $alg = $header['alg'] ?? null;
        if (!is_string($alg) || strcasecmp($alg, 'HS256') !== 0) {
            return $this->fail('Unauthenticated: Unsupported token algorithm');
        }

        if (!isset($payload['exp']) || !is_numeric($payload['exp']) || (int) $payload['exp'] < time()) {
            return $this->fail('Unauthenticated: Token has expired');
        }

        $secret = (string) config('services.auth.jwt_secret', '');
        if ($secret === '') {
            return $this->fail('Unauthenticated: JWT verification is not configured');
        }

        $expected = hash_hmac('sha256', $headerB64.'.'.$payloadB64, $secret, true);
        $actual = $this->base64UrlDecode($sigB64);
        if ($actual === '' || strlen($actual) !== strlen($expected) || !hash_equals($expected, $actual)) {
            return $this->fail('Unauthenticated: Invalid cryptographic signature');
        }

        $sid = is_string($payload['sid'] ?? null) && trim($payload['sid']) !== '' ? trim($payload['sid']) : null;

        return ['ok' => true, 'sub' => $payload['sub'], 'sid' => $sid, 'error' => ''];
    }

    /**
     * @return array{ok: bool, sub: string, sid: string|null, error: string}
     */
    private function fail(string $error): array
    {
        return ['ok' => false, 'sub' => '', 'sid' => null, 'error' => $error];
    }

    private function base64UrlEncode(string $input): string
    {
        return rtrim(strtr(base64_encode($input), '+/', '-_'), '=');
    }

    private function base64UrlDecode(string $input): string
    {
        $remainder = strlen($input) % 4;
        if ($remainder !== 0) {
            $input .= str_repeat('=', 4 - $remainder);
        }
        $decoded = base64_decode(strtr($input, '-_', '+/'), true);

        return $decoded === false ? '' : $decoded;
    }
}
