<?php

declare(strict_types=1);

namespace App\Services\Auth;

use App\Mail\AuthActionMail;
use App\Support\AccessTokenService;
use App\Support\SessionResponse;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

final class LocalAuthService
{
    /**
     * Valid bcrypt hash used to keep missing-user / passwordless-user login timing uniform.
     */
    private const DUMMY_BCRYPT_HASH = '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi';

    private const ALLOWED_METADATA_KEYS = [
        'full_name',
        'name',
        'onboarding_completed',
        'preferred_archetype',
        'focus_goal',
    ];

    public function __construct(
        private readonly AccessTokenService $tokens,
    ) {
    }

    public function normalizeEmail(string $email): string
    {
        return strtolower(trim($email));
    }

    /**
     * @return array{id: string, email: string, user_metadata: array<string, mixed>}
     */
    public function userPayload(object $user): array
    {
        $metadata = [];
        $rawMeta = $user->user_metadata ?? null;
        if (is_string($rawMeta) && $rawMeta !== '') {
            $decoded = json_decode($rawMeta, true);
            if (is_array($decoded)) {
                $metadata = $decoded;
            }
        } elseif (is_array($rawMeta)) {
            $metadata = $rawMeta;
        }

        return [
            'id' => (string) $user->id,
            'email' => (string) ($user->email ?? ''),
            'user_metadata' => $metadata,
        ];
    }

    /**
     * @return array{ok: true, message: string}|array{ok: false, status: int, code: string, error: string}
     */
    public function register(string $email, string $password): array
    {
        $normalized = $this->normalizeEmail($email);
        if (DB::table('users')->where('email', $normalized)->exists()) {
            return [
                'ok' => false,
                'status' => 409,
                'code' => 'user_exists',
                'error' => 'An account with that email already exists. Sign in, or use Google.',
            ];
        }

        DB::transaction(function () use ($normalized, $password): void {
            $userId = (string) Str::uuid();
            $now = now()->utc();
            DB::table('users')->insert([
                'id' => $userId,
                'email' => $normalized,
                'email_verified_at' => null,
                'password' => Hash::make($password),
                'google_sub' => null,
                'user_metadata' => json_encode([]),
                'created_at' => $now,
                'updated_at' => $now,
            ]);

            $this->sendVerificationEmail($userId, $normalized);
        });

        return [
            'ok' => true,
            'message' => 'Account created. Check your email to confirm, then sign in.',
        ];
    }

    public function resendVerification(string $email): void
    {
        $normalized = $this->normalizeEmail($email);
        $user = DB::table('users')->where('email', $normalized)->first();
        if ($user === null || $user->email_verified_at !== null) {
            return;
        }

        DB::table('auth_action_tokens')
            ->where('purpose', 'verify_email')
            ->where('user_id', (string) $user->id)
            ->whereNull('consumed_at')
            ->update(['consumed_at' => now()->utc()]);

        $this->sendVerificationEmail((string) $user->id, $normalized);
    }

    public function verifyEmailToken(string $rawToken): bool
    {
        $row = $this->consumeActionToken('verify_email', $rawToken);
        if ($row === null || !is_string($row->user_id ?? null) || $row->user_id === '') {
            return false;
        }

        $now = now()->utc();
        DB::table('users')
            ->where('id', $row->user_id)
            ->whereNull('email_verified_at')
            ->update([
                'email_verified_at' => $now,
                'updated_at' => $now,
            ]);

        return true;
    }

    /**
     * @return array{client_type: string, device_label: string}
     */
    public static function sessionDeviceContext(Request $request): array
    {
        $native = SessionResponse::wantsNativeRefresh($request) || (bool) $request->boolean('native');
        if ($native) {
            return ['client_type' => 'android', 'device_label' => 'Habuilt Android'];
        }

        $ua = (string) ($request->userAgent() ?? '');
        $browser = str_contains($ua, 'Edg/')
            ? 'Edge'
            : (str_contains($ua, 'Firefox/')
                ? 'Firefox'
                : ((str_contains($ua, 'Chrome/') || str_contains($ua, 'CriOS/'))
                    ? 'Chrome'
                    : (str_contains($ua, 'Safari/') ? 'Safari' : 'Web browser')));

        $platform = stripos($ua, 'Android') !== false
            ? 'Android'
            : ((stripos($ua, 'iPhone') !== false || stripos($ua, 'iPad') !== false || stripos($ua, 'iPod') !== false)
                ? 'iPhone/iPad'
                : (stripos($ua, 'Windows') !== false
                    ? 'Windows'
                    : ((stripos($ua, 'Macintosh') !== false || stripos($ua, 'Mac OS') !== false)
                        ? 'Mac'
                        : (stripos($ua, 'Linux') !== false ? 'Linux' : ''))));

        $label = $platform !== '' ? "{$browser} on {$platform}" : $browser;

        return [
            'client_type' => 'web',
            'device_label' => mb_substr($label, 0, 120),
        ];
    }

    /**
     * @param array<string, mixed> $context
     * @return array{ok: true, user: array{id: string, email: string, user_metadata: array<string, mixed>}, access_token: string, refresh_token: string, expires_in: int}|array{ok: false, status: int, code: string, error: string}
     */
    public function login(string $email, string $password, array $context = []): array
    {
        $normalized = $this->normalizeEmail($email);
        $user = DB::table('users')->where('email', $normalized)->first();
        $storedHash = is_string($user?->password) && $user->password !== '' ? $user->password : self::DUMMY_BCRYPT_HASH;

        // Always execute password_verify to keep response timing consistent.
        $matches = password_verify($password, $storedHash);
        if ($user === null || !is_string($user->password) || $user->password === '' || !$matches) {
            return [
                'ok' => false,
                'status' => 401,
                'code' => 'invalid_credentials',
                'error' => 'Invalid email or password. If you signed up with Google, use Google.',
            ];
        }

        if ($user->email_verified_at === null) {
            return [
                'ok' => false,
                'status' => 403,
                'code' => 'email_not_confirmed',
                'error' => 'Your email is not confirmed yet. Check your inbox, or continue with Google.',
            ];
        }

        if (password_needs_rehash($user->password, PASSWORD_BCRYPT)) {
            DB::table('users')->where('id', (string) $user->id)->update([
                'password' => Hash::make($password),
                'updated_at' => now()->utc(),
            ]);
        }

        return ['ok' => true] + $this->issueSessionForUser($user, $context + ['auth_method' => 'password']);
    }

    public function requestPasswordReset(string $email): void
    {
        $normalized = $this->normalizeEmail($email);
        $user = DB::table('users')->where('email', $normalized)->first();
        if ($user === null) {
            return;
        }

        DB::table('auth_action_tokens')
            ->where('purpose', 'reset_password')
            ->where('user_id', (string) $user->id)
            ->whereNull('consumed_at')
            ->update(['consumed_at' => now()->utc()]);

        $rawToken = $this->createActionToken('reset_password', (string) $user->id, $normalized, 3600);
        $resetUrl = url('/auth/reset-password').'#type=recovery&token='.rawurlencode($rawToken);

        Mail::to($normalized)->send(new AuthActionMail(
            mailSubject: 'Reset your Habuilt password',
            headline: 'Reset your password',
            bodyText: 'Use the link below to choose a new password for your Habuilt account.',
            actionLabel: 'Reset password',
            actionUrl: $resetUrl,
            footnote: 'This link expires in 60 minutes. If you did not request a password reset, you can safely ignore this email.',
        ));
    }

    /**
     * @return array{ok: true}|array{ok: false, status: int, code: string, error: string}
     */
    public function resetPassword(string $rawToken, string $newPassword): array
    {
        $trimmed = trim($rawToken);
        if (strlen($trimmed) < 16 || strlen($trimmed) > 512) {
            return [
                'ok' => false,
                'status' => 400,
                'code' => 'invalid_token',
                'error' => 'This reset link is invalid or has expired.',
            ];
        }

        $hash = hash('sha256', $trimmed);

        return DB::transaction(function () use ($hash, $newPassword): array {
            $now = now()->utc();
            $row = DB::table('auth_action_tokens')
                ->where('purpose', 'reset_password')
                ->where('token_hash', $hash)
                ->whereNull('consumed_at')
                ->lockForUpdate()
                ->first();

            if ($row === null || $now->greaterThanOrEqualTo(CarbonImmutable::parse((string) $row->expires_at, 'UTC')) || !is_string($row->user_id ?? null) || $row->user_id === '') {
                return [
                    'ok' => false,
                    'status' => 400,
                    'code' => 'invalid_token',
                    'error' => 'This reset link is invalid or has expired.',
                ];
            }

            $user = DB::table('users')->where('id', $row->user_id)->lockForUpdate()->first();
            if ($user === null) {
                return [
                    'ok' => false,
                    'status' => 400,
                    'code' => 'invalid_token',
                    'error' => 'This reset link is invalid or has expired.',
                ];
            }

            if (is_string($user->password) && $user->password !== '' && password_verify($newPassword, $user->password)) {
                return [
                    'ok' => false,
                    'status' => 422,
                    'code' => 'same_password',
                    'error' => 'Choose a password different from your current one.',
                ];
            }

            DB::table('auth_action_tokens')->where('id', (string) $row->id)->update(['consumed_at' => $now]);
            DB::table('users')->where('id', (string) $user->id)->update([
                'password' => Hash::make($newPassword),
                'email_verified_at' => $user->email_verified_at ?? $now,
                'updated_at' => $now,
            ]);

            $this->revokeAllUserSessions((string) $user->id);

            return ['ok' => true];
        });
    }

    /**
     * @param array{family_id?: string, client_type?: string, device_label?: string, auth_method?: string, session_started_at?: mixed} $context
     * @return array{user: array{id: string, email: string, user_metadata: array<string, mixed>}, access_token: string, refresh_token: string, expires_in: int}
     */
    public function issueSessionForUser(object $user, array $context = []): array
    {
        $rawRefresh = bin2hex(random_bytes(40));
        $refreshDays = max(1, (int) config('services.auth.refresh_ttl_days', 30));
        $accessTtl = max(60, (int) config('services.auth.access_ttl', 3600));
        $now = now()->utc();
        $rowId = (string) Str::uuid();
        $familyId = is_string($context['family_id'] ?? null) && $context['family_id'] !== ''
            ? $context['family_id']
            : $rowId;
        $clientType = in_array(($context['client_type'] ?? 'web'), ['web', 'android'], true)
            ? (string) ($context['client_type'] ?? 'web')
            : 'web';
        $deviceLabel = is_string($context['device_label'] ?? null) && trim($context['device_label']) !== ''
            ? mb_substr(trim($context['device_label']), 0, 120)
            : ($clientType === 'android' ? 'Habuilt Android' : 'Web browser');
        $authMethod = in_array(($context['auth_method'] ?? 'password'), ['password', 'google', 'passkey'], true)
            ? (string) ($context['auth_method'] ?? 'password')
            : 'password';
        $startedAt = $context['session_started_at'] ?? $now;

        $row = [
            'id' => $rowId,
            'user_id' => (string) $user->id,
            'token_hash' => hash('sha256', $rawRefresh),
            'expires_at' => $now->copy()->addDays($refreshDays),
            'revoked_at' => null,
            'last_used_at' => $now,
            'created_at' => $now,
        ];
        if (Schema::hasColumn('auth_refresh_tokens', 'family_id')) {
            $row['family_id'] = $familyId;
            $row['client_type'] = $clientType;
            $row['device_label'] = $deviceLabel;
            $row['auth_method'] = $authMethod;
            $row['session_started_at'] = $startedAt;
        }

        DB::table('auth_refresh_tokens')->insert($row);

        return [
            'user' => $this->userPayload($user),
            'access_token' => $this->tokens->issue((string) $user->id, $accessTtl, $familyId),
            'refresh_token' => $rawRefresh,
            'expires_in' => $accessTtl,
        ];
    }

    /**
     * @param array<string, mixed> $context
     * @return array{user: array{id: string, email: string, user_metadata: array<string, mixed>}, access_token: string, refresh_token: string, expires_in: int}|null
     */
    public function rotateRefreshToken(string $rawToken, array $context = []): ?array
    {
        $trimmed = trim($rawToken);
        if (strlen($trimmed) < 10 || strlen($trimmed) > 8192) {
            return null;
        }

        $hash = hash('sha256', $trimmed);

        return DB::transaction(function () use ($hash, $context): ?array {
            $tokenRow = DB::table('auth_refresh_tokens')
                ->where('token_hash', $hash)
                ->lockForUpdate()
                ->first();

            if ($tokenRow === null) {
                return null;
            }

            if ($tokenRow->revoked_at !== null) {
                // A replay revokes the compromised device's session family.
                if (Schema::hasColumn('auth_refresh_tokens', 'family_id')) {
                    $this->revokeSessionFamily((string) $tokenRow->user_id, (string) ($tokenRow->family_id ?: $tokenRow->id));
                } else {
                    $this->revokeAllUserSessions((string) $tokenRow->user_id);
                }

                return null;
            }

            $now = now()->utc();
            if ($now->greaterThanOrEqualTo(CarbonImmutable::parse((string) $tokenRow->expires_at, 'UTC'))) {
                return null;
            }

            $user = DB::table('users')->where('id', (string) $tokenRow->user_id)->first();
            if ($user === null) {
                DB::table('auth_refresh_tokens')->where('id', (string) $tokenRow->id)->update(['revoked_at' => $now]);

                return null;
            }

            DB::table('auth_refresh_tokens')->where('id', (string) $tokenRow->id)->update([
                'revoked_at' => $now,
                'last_used_at' => $now,
            ]);

            $familyId = is_string($tokenRow->family_id ?? null) && $tokenRow->family_id !== ''
                ? (string) $tokenRow->family_id
                : (string) $tokenRow->id;

            return $this->issueSessionForUser($user, [
                'family_id' => $familyId,
                'client_type' => $context['client_type'] ?? ($tokenRow->client_type ?? 'web'),
                'device_label' => ($tokenRow->device_label ?? null) ?: ($context['device_label'] ?? 'Web browser'),
                'auth_method' => $tokenRow->auth_method ?? 'password',
                'session_started_at' => $tokenRow->session_started_at ?? $tokenRow->created_at ?? $now,
            ]);
        });
    }

    /**
     * @return array<int, array{id: string, client_type: string, device_label: string, auth_method: string, started_at: string|null, last_active_at: string|null, expires_at: string|null, is_current: bool}>
     */
    public function activeSessions(string $userId, ?string $currentFamilyId = null): array
    {
        if (!Schema::hasTable('auth_refresh_tokens')) {
            return [];
        }

        $now = now()->utc();
        $rows = DB::table('auth_refresh_tokens')
            ->where('user_id', $userId)
            ->whereNull('revoked_at')
            ->where('expires_at', '>', $now)
            ->orderByDesc('last_used_at')
            ->orderByDesc('created_at')
            ->get();

        $seen = [];
        $sessions = [];
        foreach ($rows as $row) {
            $familyId = is_string($row->family_id ?? null) && $row->family_id !== ''
                ? (string) $row->family_id
                : (string) $row->id;
            if (isset($seen[$familyId])) {
                continue;
            }
            $seen[$familyId] = true;
            $clientType = in_array(($row->client_type ?? 'web'), ['web', 'android'], true)
                ? (string) ($row->client_type ?? 'web')
                : 'web';
            $sessions[] = [
                'id' => $familyId,
                'client_type' => $clientType,
                'device_label' => is_string($row->device_label ?? null) && trim($row->device_label) !== ''
                    ? trim($row->device_label)
                    : ($clientType === 'android' ? 'Habuilt Android' : 'Web browser'),
                'auth_method' => is_string($row->auth_method ?? null) && $row->auth_method !== ''
                    ? (string) $row->auth_method
                    : 'password',
                'started_at' => $this->formatTimestamp($row->session_started_at ?? $row->created_at ?? null),
                'last_active_at' => $this->formatTimestamp($row->last_used_at ?? $row->created_at ?? null),
                'expires_at' => $this->formatTimestamp($row->expires_at ?? null),
                'is_current' => $currentFamilyId !== null && $currentFamilyId !== '' && hash_equals($currentFamilyId, $familyId),
            ];
        }

        return $sessions;
    }

    public function isSessionFamilyActive(string $userId, ?string $familyId): bool
    {
        if ($familyId === null || $familyId === '') {
            return true;
        }
        if (!Schema::hasTable('auth_refresh_tokens')) {
            return false;
        }

        $now = now()->utc();

        return DB::table('auth_refresh_tokens')
            ->where('user_id', $userId)
            ->whereNull('revoked_at')
            ->where('expires_at', '>', $now)
            ->where(function ($query) use ($familyId): void {
                $query->where('id', $familyId);
                if (Schema::hasColumn('auth_refresh_tokens', 'family_id')) {
                    $query->orWhere('family_id', $familyId);
                }
            })
            ->exists();
    }

    public function isSessionRecentlyAuthenticated(string $userId, ?string $familyId, int $windowSeconds = 300): bool
    {
        if ($familyId === null || $familyId === '' || !Schema::hasTable('auth_refresh_tokens')) {
            return false;
        }

        $now = now()->utc();
        $row = DB::table('auth_refresh_tokens')
            ->where('user_id', $userId)
            ->whereNull('revoked_at')
            ->where('expires_at', '>', $now)
            ->where(function ($query) use ($familyId): void {
                $query->where('id', $familyId);
                if (Schema::hasColumn('auth_refresh_tokens', 'family_id')) {
                    $query->orWhere('family_id', $familyId);
                }
            })
            ->orderByDesc('created_at')
            ->first();

        if ($row === null) {
            return false;
        }
        $startedRaw = $row->session_started_at ?? $row->created_at ?? null;
        if (!is_string($startedRaw) || $startedRaw === '') {
            return false;
        }

        return CarbonImmutable::parse($startedRaw, 'UTC')->greaterThanOrEqualTo($now->subSeconds($windowSeconds));
    }

    public function revokeSessionFamily(string $userId, string $familyId): int
    {
        if (!Schema::hasTable('auth_refresh_tokens')) {
            return 0;
        }

        return DB::table('auth_refresh_tokens')
            ->where('user_id', $userId)
            ->whereNull('revoked_at')
            ->where(function ($query) use ($familyId): void {
                $query->where('id', $familyId);
                if (Schema::hasColumn('auth_refresh_tokens', 'family_id')) {
                    $query->orWhere('family_id', $familyId);
                }
            })
            ->update(['revoked_at' => now()->utc()]);
    }

    public function revokeOtherSessions(string $userId, string $currentFamilyId): int
    {
        if (!Schema::hasTable('auth_refresh_tokens')) {
            return 0;
        }

        return DB::table('auth_refresh_tokens')
            ->where('user_id', $userId)
            ->whereNull('revoked_at')
            ->where(function ($query) use ($currentFamilyId): void {
                if (Schema::hasColumn('auth_refresh_tokens', 'family_id')) {
                    $query->where(function ($sub) use ($currentFamilyId): void {
                        $sub->whereNull('family_id')->where('id', '!=', $currentFamilyId);
                    })->orWhere('family_id', '!=', $currentFamilyId);
                } else {
                    $query->where('id', '!=', $currentFamilyId);
                }
            })
            ->update(['revoked_at' => now()->utc()]);
    }

    private function formatTimestamp(mixed $value): ?string
    {
        if (!is_string($value) || $value === '') {
            return null;
        }

        return CarbonImmutable::parse($value, 'UTC')->toIso8601String();
    }

    public function revokeRefreshToken(string $rawToken): void
    {
        $trimmed = trim($rawToken);
        if ($trimmed === '') {
            return;
        }

        DB::table('auth_refresh_tokens')
            ->where('token_hash', hash('sha256', $trimmed))
            ->whereNull('revoked_at')
            ->update(['revoked_at' => now()->utc()]);
    }

    public function revokeAllUserSessions(string $userId): void
    {
        DB::table('auth_refresh_tokens')
            ->where('user_id', $userId)
            ->whereNull('revoked_at')
            ->update(['revoked_at' => now()->utc()]);
    }

    /**
     * @param array<string, mixed> $payload
     */
    public function createActionToken(string $purpose, ?string $userId, ?string $email, int $ttlSeconds, array $payload = []): string
    {
        $rawToken = bin2hex(random_bytes(32));
        $now = now()->utc();

        DB::table('auth_action_tokens')->insert([
            'id' => (string) Str::uuid(),
            'purpose' => $purpose,
            'user_id' => $userId,
            'email' => $email,
            'token_hash' => hash('sha256', $rawToken),
            'payload' => json_encode($payload),
            'expires_at' => $now->copy()->addSeconds(max(30, $ttlSeconds)),
            'consumed_at' => null,
            'created_at' => $now,
        ]);

        return $rawToken;
    }

    public function consumeActionToken(string $purpose, string $rawToken): ?object
    {
        $trimmed = trim($rawToken);
        if (strlen($trimmed) < 16 || strlen($trimmed) > 512) {
            return null;
        }

        $hash = hash('sha256', $trimmed);

        return DB::transaction(function () use ($purpose, $hash): ?object {
            $row = DB::table('auth_action_tokens')
                ->where('purpose', $purpose)
                ->where('token_hash', $hash)
                ->whereNull('consumed_at')
                ->lockForUpdate()
                ->first();

            if ($row === null) {
                return null;
            }

            $now = now()->utc();
            if ($now->greaterThanOrEqualTo(CarbonImmutable::parse((string) $row->expires_at, 'UTC'))) {
                return null;
            }

            DB::table('auth_action_tokens')
                ->where('id', (string) $row->id)
                ->update(['consumed_at' => $now]);

            $decoded = [];
            if (is_string($row->payload ?? null) && $row->payload !== '') {
                $parsed = json_decode($row->payload, true);
                if (is_array($parsed)) {
                    $decoded = $parsed;
                }
            }
            $row->decoded_payload = $decoded;

            return $row;
        });
    }

    /**
     * @param array<string, mixed> $updates
     * @return array{id: string, email: string, user_metadata: array<string, mixed>}|null
     */
    public function updateProfileMetadata(string $userId, array $updates): ?array
    {
        return DB::transaction(function () use ($userId, $updates): ?array {
            $user = DB::table('users')->where('id', $userId)->lockForUpdate()->first();
            if ($user === null) {
                return null;
            }

            $current = $this->userPayload($user)['user_metadata'];
            foreach (self::ALLOWED_METADATA_KEYS as $key) {
                if (!array_key_exists($key, $updates)) {
                    continue;
                }
                $value = $updates[$key];
                if ($key === 'onboarding_completed') {
                    $current[$key] = (bool) $value;
                } elseif (is_string($value)) {
                    $current[$key] = substr(trim($value), 0, 120);
                } elseif ($value === null) {
                    unset($current[$key]);
                }
            }

            DB::table('users')->where('id', $userId)->update([
                'user_metadata' => json_encode($current),
                'updated_at' => now()->utc(),
            ]);

            $user->user_metadata = $current;

            return $this->userPayload($user);
        });
    }

    public function deleteAuthUser(string $userId): bool
    {
        if (Schema::hasTable('auth_refresh_tokens')) {
            DB::table('auth_refresh_tokens')->where('user_id', $userId)->delete();
        }
        if (Schema::hasTable('auth_action_tokens')) {
            DB::table('auth_action_tokens')->where('user_id', $userId)->delete();
        }
        if (Schema::hasTable('user_passkeys')) {
            DB::table('user_passkeys')->where('user_id', $userId)->delete();
        }
        if (!Schema::hasTable('users')) {
            return false;
        }

        return DB::table('users')->where('id', $userId)->delete() > 0;
    }

    private function sendVerificationEmail(string $userId, string $email): void
    {
        $rawToken = $this->createActionToken('verify_email', $userId, $email, 86400);
        $verifyUrl = url('/auth/verify-email').'?token='.rawurlencode($rawToken);

        Mail::to($email)->send(new AuthActionMail(
            mailSubject: 'Confirm your Habuilt email',
            headline: 'Confirm your email',
            bodyText: 'Open the link below to confirm your email address and sign in to Habuilt.',
            actionLabel: 'Confirm email',
            actionUrl: $verifyUrl,
            footnote: 'This link expires in 24 hours. If you did not create a Habuilt account, you can ignore this email.',
        ));
    }
}
