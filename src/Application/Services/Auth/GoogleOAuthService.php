<?php

declare(strict_types=1);

namespace App\Services\Auth;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

final class GoogleOAuthService
{
    public function __construct(
        private readonly LocalAuthService $auth,
    ) {
    }

    public function isConfigured(): bool
    {
        return trim((string) config('services.google.client_id', '')) !== ''
            && trim((string) config('services.google.client_secret', '')) !== '';
    }

    public function redirectUri(Request $request): string
    {
        $configured = trim((string) config('services.google.redirect_uri', ''));
        if ($configured !== '') {
            return $configured;
        }

        return $request->getSchemeAndHttpHost().'/api/auth/google/callback';
    }

    /**
     * @return array{ok: true, url: string}|array{ok: false, status: int, error: string}
     */
    public function startAuthorization(bool $native, Request $request): array
    {
        if (!$this->isConfigured()) {
            return [
                'ok' => false,
                'status' => 503,
                'error' => 'Google sign-in is not configured on this server.',
            ];
        }

        $verifier = $this->base64UrlEncode(random_bytes(32));
        $challenge = $this->base64UrlEncode(hash('sha256', $verifier, true));
        $state = $this->auth->createActionToken('oauth_state', null, null, 600, [
            'native' => $native,
            'verifier' => $verifier,
        ]);

        $query = http_build_query([
            'client_id' => trim((string) config('services.google.client_id', '')),
            'redirect_uri' => $this->redirectUri($request),
            'response_type' => 'code',
            'scope' => 'openid email profile',
            'state' => $state,
            'code_challenge' => $challenge,
            'code_challenge_method' => 'S256',
            'prompt' => 'select_account',
        ], '', '&', PHP_QUERY_RFC3986);

        return [
            'ok' => true,
            'url' => 'https://accounts.google.com/o/oauth2/v2/auth?'.$query,
        ];
    }

    public function completeCallback(?string $code, ?string $state, ?string $providerError, Request $request): string
    {
        $stateRow = is_string($state) && $state !== ''
            ? $this->auth->consumeActionToken('oauth_state', $state)
            : null;
        if ($stateRow === null) {
            return '/auth/callback?error='.rawurlencode('Google sign-in could not be completed. Start it again from this page.');
        }

        $payload = $stateRow->decoded_payload ?? [];
        $native = (bool) ($payload['native'] ?? false);
        $verifier = (string) ($payload['verifier'] ?? '');
        $targetBase = $native ? 'habuilt://auth/callback' : '/auth/callback';

        if (($providerError !== null && $providerError !== '') || !is_string($code) || trim($code) === '' || $verifier === '') {
            return $targetBase.'?error='.rawurlencode('Google sign-in could not be completed. Try again.');
        }

        if (!$this->isConfigured()) {
            return $targetBase.'?error='.rawurlencode('Google sign-in is not configured on this server.');
        }

        try {
            $tokenResponse = Http::timeout(12)->asForm()->acceptJson()->post('https://oauth2.googleapis.com/token', [
                'client_id' => trim((string) config('services.google.client_id', '')),
                'client_secret' => trim((string) config('services.google.client_secret', '')),
                'code' => trim($code),
                'code_verifier' => $verifier,
                'grant_type' => 'authorization_code',
                'redirect_uri' => $this->redirectUri($request),
            ]);
        } catch (\Throwable) {
            return $targetBase.'?error='.rawurlencode('Authentication service temporarily unavailable. Please try again.');
        }

        $googleAccess = $tokenResponse->successful() ? $tokenResponse->json('access_token') : null;
        if (!is_string($googleAccess) || $googleAccess === '') {
            return $targetBase.'?error='.rawurlencode('Google sign-in could not be completed. Try again.');
        }

        try {
            $profileResponse = Http::timeout(12)->acceptJson()
                ->withToken($googleAccess)
                ->get('https://openidconnect.googleapis.com/v1/userinfo');
        } catch (\Throwable) {
            return $targetBase.'?error='.rawurlencode('Authentication service temporarily unavailable. Please try again.');
        }

        if (!$profileResponse->successful()) {
            return $targetBase.'?error='.rawurlencode('Google sign-in could not be verified. Try again.');
        }

        $profile = $profileResponse->json();
        $sub = is_array($profile) && is_string($profile['sub'] ?? null) ? trim($profile['sub']) : '';
        $email = is_array($profile) && is_string($profile['email'] ?? null) ? $this->auth->normalizeEmail($profile['email']) : '';
        $emailVerified = is_array($profile) && ($profile['email_verified'] ?? false) === true;
        $fullName = is_array($profile) && is_string($profile['name'] ?? null) ? substr(trim($profile['name']), 0, 120) : '';

        if ($sub === '' || $email === '' || !$emailVerified) {
            return $targetBase.'?error='.rawurlencode('Your Google account must have a verified email address.');
        }

        $userId = $this->findOrCreateGoogleUser($sub, $email, $fullName);
        $exchangeCode = $this->auth->createActionToken('oauth_code', $userId, $email, 120, [
            'native' => $native,
        ]);

        return $targetBase.'?code='.rawurlencode($exchangeCode);
    }

    /**
     * @param array<string, mixed> $sessionContext
     * @return array{user: array{id: string, email: string, user_metadata: array<string, mixed>}, access_token: string, refresh_token: string, expires_in: int}|null
     */
    public function exchangeCode(string $rawCode, array $sessionContext = []): ?array
    {
        $row = $this->auth->consumeActionToken('oauth_code', $rawCode);
        if ($row === null || !is_string($row->user_id ?? null) || $row->user_id === '') {
            return null;
        }

        $user = DB::table('users')->where('id', $row->user_id)->first();
        if ($user === null) {
            return null;
        }

        $payload = is_array($row->decoded_payload ?? null) ? $row->decoded_payload : [];
        $authMethod = in_array(($payload['auth_method'] ?? 'google'), ['google', 'passkey'], true)
            ? (string) ($payload['auth_method'] ?? 'google')
            : 'google';

        return $this->auth->issueSessionForUser($user, $sessionContext + [
            'auth_method' => $authMethod,
        ]);
    }

    private function findOrCreateGoogleUser(string $googleSub, string $email, string $fullName): string
    {
        return DB::transaction(function () use ($googleSub, $email, $fullName): string {
            $now = now()->utc();
            $bySub = DB::table('users')->where('google_sub', $googleSub)->lockForUpdate()->first();
            if ($bySub !== null) {
                $metadata = $this->auth->userPayload($bySub)['user_metadata'];
                if ($fullName !== '' && !isset($metadata['full_name'])) {
                    $metadata['full_name'] = $fullName;
                }
                DB::table('users')->where('id', (string) $bySub->id)->update([
                    'email_verified_at' => $bySub->email_verified_at ?? $now,
                    'user_metadata' => json_encode($metadata),
                    'updated_at' => $now,
                ]);

                return (string) $bySub->id;
            }

            $byEmail = DB::table('users')->where('email', $email)->lockForUpdate()->first();
            if ($byEmail !== null) {
                $metadata = $this->auth->userPayload($byEmail)['user_metadata'];
                if ($fullName !== '' && !isset($metadata['full_name'])) {
                    $metadata['full_name'] = $fullName;
                }
                $updates = [
                    'google_sub' => $googleSub,
                    'email_verified_at' => $byEmail->email_verified_at ?? $now,
                    'user_metadata' => json_encode($metadata),
                    'updated_at' => $now,
                ];
                // Clear unverified password hashes so an unverified signup cannot retain password access after verified Google takeover.
                if ($byEmail->email_verified_at === null) {
                    $updates['password'] = null;
                }
                DB::table('users')->where('id', (string) $byEmail->id)->update($updates);

                return (string) $byEmail->id;
            }

            $userId = (string) Str::uuid();
            $metadata = $fullName !== '' ? ['full_name' => $fullName] : [];
            DB::table('users')->insert([
                'id' => $userId,
                'email' => $email,
                'email_verified_at' => $now,
                'password' => null,
                'google_sub' => $googleSub,
                'user_metadata' => json_encode($metadata),
                'created_at' => $now,
                'updated_at' => $now,
            ]);

            return $userId;
        });
    }

    private function base64UrlEncode(string $bytes): string
    {
        return rtrim(strtr(base64_encode($bytes), '+/', '-_'), '=');
    }
}
