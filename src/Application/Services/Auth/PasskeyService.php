<?php

declare(strict_types=1);

namespace App\Services\Auth;

use Carbon\CarbonImmutable;
use Cose\Algorithm\Signature\ECDSA\ES256;
use Cose\Algorithm\Signature\RSA\RS256;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Symfony\Component\Serializer\SerializerInterface;
use Webauthn\AttestationStatement\AttestationStatementSupportManager;
use Webauthn\AuthenticatorAssertionResponse;
use Webauthn\AuthenticatorAssertionResponseValidator;
use Webauthn\AuthenticatorAttestationResponse;
use Webauthn\AuthenticatorAttestationResponseValidator;
use Webauthn\AuthenticatorSelectionCriteria;
use Webauthn\CeremonyStep\CeremonyStepManagerFactory;
use Webauthn\CredentialRecord;
use Webauthn\Denormalizer\WebauthnSerializerFactory;
use Webauthn\PublicKeyCredential;
use Webauthn\PublicKeyCredentialCreationOptions;
use Webauthn\PublicKeyCredentialDescriptor;
use Webauthn\PublicKeyCredentialParameters;
use Webauthn\PublicKeyCredentialRequestOptions;
use Webauthn\PublicKeyCredentialRpEntity;
use Webauthn\PublicKeyCredentialUserEntity;

final class PasskeyService
{
    public const CHALLENGE_TTL_SECONDS = 300;

    public const STEP_UP_TTL_SECONDS = 300;

    public function __construct(
        private readonly LocalAuthService $auth,
    ) {
    }

    /**
     * @return array{
     *   passkeys: array<int, array<string, mixed>>,
     *   stepUpEnabled: bool,
     *   hasPassword: bool,
     *   hasGoogle: bool
     * }
     */
    public function accountSecurityState(string $userId): array
    {
        $user = DB::table('users')->where('id', $userId)->first();
        $passkeys = $this->listPasskeys($userId);

        return [
            'passkeys' => $passkeys,
            'stepUpEnabled' => (bool) ($user->passkey_step_up ?? false) && $passkeys !== [],
            'hasPassword' => is_string($user?->password) && $user->password !== '',
            'hasGoogle' => is_string($user?->google_sub) && $user->google_sub !== '',
        ];
    }

    /**
     * @return array<int, array{id: string, label: string, transports: array<int, string>, backedUp: bool, created_at: string|null, last_used_at: string|null}>
     */
    public function listPasskeys(string $userId): array
    {
        if (!Schema::hasTable('user_passkeys')) {
            return [];
        }

        return DB::table('user_passkeys')
            ->where('user_id', $userId)
            ->orderByDesc('last_used_at')
            ->orderByDesc('created_at')
            ->get()
            ->map(function (object $row): array {
                $transports = is_string($row->transports ?? null)
                    ? json_decode($row->transports, true)
                    : ($row->transports ?? []);

                return [
                    'id' => (string) $row->id,
                    'label' => (string) ($row->label ?: 'Passkey'),
                    'transports' => is_array($transports) ? array_values(array_filter($transports, 'is_string')) : [],
                    'backedUp' => (bool) ($row->backup_state ?? false),
                    'created_at' => $this->isoTime($row->created_at ?? null),
                    'last_used_at' => $this->isoTime($row->last_used_at ?? null),
                ];
            })
            ->all();
    }

    /**
     * @return array{challengeToken: string, publicKey: array<string, mixed>}
     */
    public function createRegistrationOptions(string $userId, Request $request, ?string $sessionId = null, bool $native = false): array
    {
        $user = DB::table('users')->where('id', $userId)->firstOrFail();
        $payload = $this->auth->userPayload($user);
        $displayName = trim((string) ($payload['user_metadata']['full_name'] ?? $payload['user_metadata']['name'] ?? ''));
        if ($displayName === '') {
            $displayName = $payload['email'];
        }

        $rpId = $this->rpId($request);
        $rpName = trim((string) config('habuilt.webauthn.rp_name', 'Habuilt')) ?: 'Habuilt';
        $challenge = random_bytes(32);

        $exclude = [];
        if (Schema::hasTable('user_passkeys')) {
            $rows = DB::table('user_passkeys')->where('user_id', $userId)->get(['public_key_credential_source']);
            $serializer = $this->serializer();
            foreach ($rows as $row) {
                try {
                    /** @var CredentialRecord $record */
                    $record = $serializer->deserialize((string) $row->public_key_credential_source, CredentialRecord::class, 'json');
                    $exclude[] = $record->getPublicKeyCredentialDescriptor();
                } catch (\Throwable) {
                    // Ignore malformed legacy rows cleanly.
                }
            }
        }

        $options = PublicKeyCredentialCreationOptions::create(
            rp: PublicKeyCredentialRpEntity::create($rpName, $rpId),
            user: PublicKeyCredentialUserEntity::create($payload['email'], $userId, $displayName),
            challenge: $challenge,
            pubKeyCredParams: [
                PublicKeyCredentialParameters::create('public-key', ES256::ID),
                PublicKeyCredentialParameters::create('public-key', RS256::ID),
            ],
            authenticatorSelection: AuthenticatorSelectionCriteria::create(
                authenticatorAttachment: null,
                userVerification: AuthenticatorSelectionCriteria::USER_VERIFICATION_REQUIREMENT_REQUIRED,
                residentKey: AuthenticatorSelectionCriteria::RESIDENT_KEY_REQUIREMENT_REQUIRED,
            ),
            attestation: PublicKeyCredentialCreationOptions::ATTESTATION_CONVEYANCE_PREFERENCE_NONE,
            excludeCredentials: $exclude,
            timeout: 120000,
        );

        $optionsJson = $this->serializer()->serialize($options, 'json');
        $challengeToken = $this->auth->createActionToken($native ? 'webauthn_reg_native' : 'webauthn_reg', $userId, $payload['email'], self::CHALLENGE_TTL_SECONDS, [
            'options' => $optionsJson,
            'rp_id' => $rpId,
            'session_id' => $sessionId,
        ]);

        return [
            'challengeToken' => $challengeToken,
            'publicKey' => json_decode($optionsJson, true, 512, JSON_THROW_ON_ERROR),
        ];
    }

    /**
     * @param array<string, mixed> $credentialPayload
     * @return array<string, mixed>
     */
    public function verifyRegistration(
        ?string $userId,
        string $challengeToken,
        array $credentialPayload,
        string $label,
        Request $request,
        ?string $sessionId = null,
        bool $native = false,
    ): array {
        $action = $this->auth->consumeActionToken($native ? 'webauthn_reg_native' : 'webauthn_reg', $challengeToken);
        $owner = (string) ($action->user_id ?? '');
        if ($action === null || $owner === '' || (!$native && $owner !== $userId)) {
            throw new \RuntimeException('Passkey registration expired. Try adding the passkey again.');
        }

        $decoded = $action->decoded_payload ?? [];
        $boundSessionId = $decoded['session_id'] ?? null;
        if (!is_string($boundSessionId) || $boundSessionId === '' || (!$native && $boundSessionId !== $sessionId)
            || !$this->auth->isSessionFamilyActive($owner, $boundSessionId)) {
            throw new \RuntimeException('Passkey registration expired. Sign in again and try again.');
        }
        $userId = $owner;
        $optionsJson = is_string($decoded['options'] ?? null) ? $decoded['options'] : '';
        $rpId = is_string($decoded['rp_id'] ?? null) && $decoded['rp_id'] !== '' ? $decoded['rp_id'] : $this->rpId($request);
        if ($optionsJson === '') {
            throw new \RuntimeException('Passkey challenge is invalid.');
        }

        $serializer = $this->serializer();
        /** @var PublicKeyCredentialCreationOptions $options */
        $options = $serializer->deserialize($optionsJson, PublicKeyCredentialCreationOptions::class, 'json');
        /** @var PublicKeyCredential $credential */
        $credential = $serializer->deserialize(
            json_encode($credentialPayload, JSON_THROW_ON_ERROR),
            PublicKeyCredential::class,
            'json',
        );

        if (!$credential->response instanceof AuthenticatorAttestationResponse) {
            throw new \RuntimeException('Unexpected authenticator response.');
        }

        $validator = AuthenticatorAttestationResponseValidator::create($this->ceremonyFactory($request, $rpId)->creationCeremony());
        $record = $validator->check($credential->response, $options, $rpId);

        $credentialIdB64 = $this->base64UrlEncode($record->publicKeyCredentialId);
        if (DB::table('user_passkeys')->where('credential_id', $credentialIdB64)->exists()) {
            throw new \RuntimeException('This passkey is already registered on an account.');
        }

        $cleanLabel = mb_substr(trim($label) !== '' ? trim($label) : LocalAuthService::sessionDeviceContext($request)['device_label'], 0, 120);
        $now = now()->utc();
        $id = (string) Str::uuid();

        DB::table('user_passkeys')->insert([
            'id' => $id,
            'user_id' => $userId,
            'credential_id' => $credentialIdB64,
            'public_key_credential_source' => $serializer->serialize($record, 'json'),
            'label' => $cleanLabel,
            'aaguid' => $record->aaguid->toRfc4122(),
            'transports' => json_encode(array_values($record->transports), JSON_THROW_ON_ERROR),
            'backup_eligible' => (bool) ($record->backupEligible ?? false),
            'backup_state' => (bool) ($record->backupStatus ?? false),
            'sign_count' => max(0, $record->counter),
            'last_used_at' => null,
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        return [
            'id' => $id,
            'label' => $cleanLabel,
            'transports' => array_values($record->transports),
            'backedUp' => (bool) ($record->backupStatus ?? false),
            'created_at' => $now->toIso8601String(),
            'last_used_at' => null,
        ];
    }

    /**
     * @return array{challengeToken: string, publicKey: array<string, mixed>}
     */
    public function createAuthenticationOptions(Request $request, ?string $userIdForStepUp = null): array
    {
        $rpId = $this->rpId($request);
        $allowCredentials = [];

        if ($userIdForStepUp !== null && $userIdForStepUp !== '' && Schema::hasTable('user_passkeys')) {
            $rows = DB::table('user_passkeys')->where('user_id', $userIdForStepUp)->get(['public_key_credential_source']);
            $serializer = $this->serializer();
            foreach ($rows as $row) {
                try {
                    /** @var CredentialRecord $record */
                    $record = $serializer->deserialize((string) $row->public_key_credential_source, CredentialRecord::class, 'json');
                    $allowCredentials[] = $record->getPublicKeyCredentialDescriptor();
                } catch (\Throwable) {
                    // Ignore malformed rows cleanly.
                }
            }
            if ($allowCredentials === []) {
                throw new \RuntimeException('No passkey is registered on this account.');
            }
        }

        $options = PublicKeyCredentialRequestOptions::create(
            challenge: random_bytes(32),
            rpId: $rpId,
            allowCredentials: $allowCredentials,
            userVerification: PublicKeyCredentialRequestOptions::USER_VERIFICATION_REQUIREMENT_REQUIRED,
            timeout: 120000,
        );

        $optionsJson = $this->serializer()->serialize($options, 'json');
        $purpose = $userIdForStepUp !== null ? 'webauthn_stepup' : 'webauthn_auth';
        $challengeToken = $this->auth->createActionToken($purpose, $userIdForStepUp, null, self::CHALLENGE_TTL_SECONDS, [
            'options' => $optionsJson,
            'rp_id' => $rpId,
        ]);

        return [
            'challengeToken' => $challengeToken,
            'publicKey' => json_decode($optionsJson, true, 512, JSON_THROW_ON_ERROR),
        ];
    }

    /**
     * @param array<string, mixed> $credentialPayload
     */
    public function verifyAuthentication(
        string $challengeToken,
        array $credentialPayload,
        Request $request,
        ?string $expectedUserId = null,
    ): object {
        $purpose = $expectedUserId !== null ? 'webauthn_stepup' : 'webauthn_auth';
        $action = $this->auth->consumeActionToken($purpose, $challengeToken);
        if ($action === null || ($expectedUserId !== null && (string) ($action->user_id ?? '') !== $expectedUserId)) {
            throw new \RuntimeException('Passkey sign-in expired. Try again.');
        }

        $decoded = $action->decoded_payload ?? [];
        $optionsJson = is_string($decoded['options'] ?? null) ? $decoded['options'] : '';
        $rpId = is_string($decoded['rp_id'] ?? null) && $decoded['rp_id'] !== '' ? $decoded['rp_id'] : $this->rpId($request);
        if ($optionsJson === '' || !Schema::hasTable('user_passkeys')) {
            throw new \RuntimeException('Passkey challenge is invalid.');
        }

        $serializer = $this->serializer();
        /** @var PublicKeyCredentialRequestOptions $options */
        $options = $serializer->deserialize($optionsJson, PublicKeyCredentialRequestOptions::class, 'json');
        /** @var PublicKeyCredential $credential */
        $credential = $serializer->deserialize(
            json_encode($credentialPayload, JSON_THROW_ON_ERROR),
            PublicKeyCredential::class,
            'json',
        );

        if (!$credential->response instanceof AuthenticatorAssertionResponse) {
            throw new \RuntimeException('Unexpected authenticator response.');
        }

        $credentialIdB64 = $this->base64UrlEncode($credential->rawId);
        $query = DB::table('user_passkeys')->where('credential_id', $credentialIdB64);
        if ($expectedUserId !== null) {
            $query->where('user_id', $expectedUserId);
        }
        $stored = $query->first();
        if ($stored === null) {
            throw new \RuntimeException('That passkey is not linked to an active Habuilt account.');
        }

        /** @var CredentialRecord $record */
        $record = $serializer->deserialize((string) $stored->public_key_credential_source, CredentialRecord::class, 'json');
        $validator = AuthenticatorAssertionResponseValidator::create($this->ceremonyFactory($request, $rpId)->requestCeremony());

        $updatedRecord = $validator->check(
            $record,
            $credential->response,
            $options,
            $rpId,
            $expectedUserId,
        );

        $user = DB::table('users')->where('id', (string) $stored->user_id)->first();
        if ($user === null) {
            throw new \RuntimeException('Account not found.');
        }

        $now = now()->utc();
        DB::table('user_passkeys')->where('id', (string) $stored->id)->update([
            'public_key_credential_source' => $serializer->serialize($updatedRecord, 'json'),
            'backup_state' => (bool) ($updatedRecord->backupStatus ?? false),
            'sign_count' => max(0, $updatedRecord->counter),
            'last_used_at' => $now,
            'updated_at' => $now,
        ]);

        return $user;
    }

    public function issueStepUpToken(string $userId, ?string $sessionId = null): string
    {
        return $this->auth->createActionToken('step_up', $userId, null, self::STEP_UP_TTL_SECONDS, ['session_id' => $sessionId]);
    }

    public function authorizeSensitiveAction(Request $request, string $userId, ?string $currentSessionId = null): bool
    {
        $user = DB::table('users')->where('id', $userId)->first(['passkey_step_up']);
        if (!(bool) ($user->passkey_step_up ?? false)) {
            return true;
        }
        if ($this->listPasskeys($userId) === []) {
            return true;
        }

        return $this->recentAuthentication($request, $userId, $currentSessionId);
    }

    public function recentAuthentication(Request $request, string $userId, ?string $currentSessionId): bool
    {
        $stepUpToken = trim((string) ($request->header('X-Habuilt-Step-Up') ?: $request->input('step_up_token', '')));
        if ($stepUpToken !== '') {
            $row = $this->auth->consumeActionToken('step_up', $stepUpToken);
            if ($row !== null && (string) ($row->user_id ?? '') === $userId && $currentSessionId !== null
                && ($row->decoded_payload['session_id'] ?? null) === $currentSessionId) {
                return true;
            }
        }

        // GDPR-safe recovery fallback: a fresh password, Google, or passkey sign-in within 5 minutes satisfies step-up.
        return $this->auth->isSessionRecentlyAuthenticated($userId, $currentSessionId, self::STEP_UP_TTL_SECONDS);
    }

    public function renamePasskey(string $userId, string $passkeyId, string $label): ?array
    {
        $clean = mb_substr(trim($label), 0, 120);
        if ($clean === '') {
            return null;
        }

        $updated = DB::table('user_passkeys')
            ->where('id', $passkeyId)
            ->where('user_id', $userId)
            ->update([
                'label' => $clean,
                'updated_at' => now()->utc(),
            ]);

        if ($updated === 0) {
            return null;
        }

        return $this->listPasskeys($userId);
    }

    public function deletePasskey(string $userId, string $passkeyId): ?array
    {
        $deleted = DB::transaction(function () use ($userId, $passkeyId): int {
            $count = DB::table('user_passkeys')
                ->where('id', $passkeyId)
                ->where('user_id', $userId)
                ->delete();

            if ($count > 0 && !DB::table('user_passkeys')->where('user_id', $userId)->exists()) {
                DB::table('users')->where('id', $userId)->update([
                    'passkey_step_up' => false,
                    'updated_at' => now()->utc(),
                ]);
            }

            return $count;
        });

        if ($deleted === 0) {
            return null;
        }

        return $this->accountSecurityState($userId);
    }

    public function updateStepUpPolicy(string $userId, bool $enabled): array
    {
        if ($enabled && $this->listPasskeys($userId) === []) {
            throw new \RuntimeException('Add a passkey before enabling passkey verification for sensitive actions.');
        }

        DB::table('users')->where('id', $userId)->update([
            'passkey_step_up' => $enabled,
            'updated_at' => now()->utc(),
        ]);

        return $this->accountSecurityState($userId);
    }

    public function serializer(): SerializerInterface
    {
        return (new WebauthnSerializerFactory(AttestationStatementSupportManager::create()))->create();
    }

    public function ceremonyFactory(Request $request, string $rpId): CeremonyStepManagerFactory
    {
        $factory = new CeremonyStepManagerFactory();
        $origins = $this->allowedOrigins($request, $rpId);
        $securedRp = app()->environment('local', 'testing') ? ['localhost', '127.0.0.1'] : [];
        $factory->setAllowedOrigins($origins, false);
        $factory->setSecuredRelyingPartyId($securedRp);

        return $factory;
    }

    public function rpId(Request $request): string
    {
        $configured = trim((string) config('habuilt.webauthn.rp_id', ''));
        if ($configured !== '') {
            return $configured;
        }

        $appHost = parse_url((string) config('app.url', ''), PHP_URL_HOST);
        $reqHost = strtolower($request->getHost());
        if (is_string($appHost) && $appHost !== '') {
            if ($reqHost === strtolower($appHost) || str_ends_with($reqHost, '.'.strtolower($appHost))) {
                return strtolower($appHost);
            }

            return strtolower($appHost);
        }

        return $reqHost !== '' ? $reqHost : 'localhost';
    }

    /**
     * @return string[]
     */
    private function allowedOrigins(Request $request, string $rpId): array
    {
        $configured = config('habuilt.webauthn.allowed_origins', []);
        $origins = is_array($configured) ? array_values(array_filter($configured, 'is_string')) : [];

        $appUrl = rtrim((string) config('app.url', ''), '/');
        if ($appUrl !== '' && parse_url($appUrl, PHP_URL_HOST) !== false) {
            $origins[] = $appUrl;
        }

        $reqOrigin = $request->getSchemeAndHttpHost();
        $reqHost = strtolower((string) parse_url($reqOrigin, PHP_URL_HOST));
        $lowerRp = strtolower($rpId);
        if ($reqHost === $lowerRp || $reqHost === 'www.'.$lowerRp) {
            $origins[] = $reqOrigin;
            if ($lowerRp !== 'localhost' && $lowerRp !== '127.0.0.1') {
                $origins[] = 'https://'.$lowerRp;
                $origins[] = 'https://www.'.$lowerRp;
            }
        }

        return array_values(array_unique(array_filter($origins)));
    }

    private function base64UrlEncode(string $raw): string
    {
        return rtrim(strtr(base64_encode($raw), '+/', '-_'), '=');
    }

    private function isoTime(mixed $value): ?string
    {
        if (!is_string($value) || $value === '') {
            return null;
        }

        return CarbonImmutable::parse($value, 'UTC')->toIso8601String();
    }
}
