<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Services\Auth\LocalAuthService;
use App\Services\Auth\PasskeyService;
use App\Support\CurrentUserResolver;
use App\Support\SessionResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class PasskeyController
{
    public function __construct(
        private readonly LocalAuthService $auth,
        private readonly PasskeyService $passkeys,
        private readonly CurrentUserResolver $users,
    ) {
    }

    public function loginOptions(Request $request): JsonResponse
    {
        $options = $this->passkeys->createAuthenticationOptions($request);

        return SessionResponse::jsonNoCache($options);
    }

    public function loginVerify(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'challengeToken' => ['required', 'string', 'min:16', 'max:512'],
            'credential' => ['required', 'array'],
            'native' => ['sometimes', 'boolean'],
        ]);

        try {
            $user = $this->passkeys->verifyAuthentication(
                (string) $validated['challengeToken'],
                $validated['credential'],
                $request,
            );
        } catch (\Throwable) {
            return SessionResponse::jsonNoCache([
                'error' => 'Passkey verification failed. Try again, or use email or Google.',
            ], 401);
        }

        if ((bool) ($validated['native'] ?? false)) {
            $code = $this->auth->createActionToken('oauth_code', (string) $user->id, (string) ($user->email ?? ''), 120, [
                'native' => true,
                'auth_method' => 'passkey',
            ]);

            return SessionResponse::jsonNoCache([
                'success' => true,
                'redirectUrl' => 'habuilt://auth/callback?code='.rawurlencode($code),
            ]);
        }

        $session = $this->auth->issueSessionForUser(
            $user,
            LocalAuthService::sessionDeviceContext($request) + ['auth_method' => 'passkey'],
        );

        return SessionResponse::attach($request, $session);
    }

    public function index(Request $request): JsonResponse
    {
        $userId = $this->users->authenticatedSubject($request);
        if ($userId === null) {
            return SessionResponse::jsonNoCache(['error' => 'Unauthenticated'], 401);
        }
        $sessionId = $this->currentSessionId($request);
        if (!$this->auth->isSessionFamilyActive($userId, $sessionId)) {
            return SessionResponse::jsonNoCache(['error' => 'This session is no longer active.'], 401);
        }

        return SessionResponse::jsonNoCache($this->passkeys->accountSecurityState($userId));
    }

    public function registerOptions(Request $request): JsonResponse
    {
        $userId = $this->users->authenticatedSubject($request);
        if ($userId === null) {
            return SessionResponse::jsonNoCache(['error' => 'Unauthenticated'], 401);
        }
        $sessionId = $this->currentSessionId($request);
        if (!$this->auth->isSessionFamilyActive($userId, $sessionId)) {
            return SessionResponse::jsonNoCache(['error' => 'This session is no longer active.'], 401);
        }

        if (!$this->passkeys->recentAuthentication($request, $userId, $sessionId)) {
            return SessionResponse::jsonNoCache(['code' => 'step_up_required', 'error' => 'Sign in again or verify with an existing passkey before adding a passkey.'], 403);
        }

        return SessionResponse::jsonNoCache($this->passkeys->createRegistrationOptions($userId, $request, $sessionId));
    }

    public function registerVerify(Request $request): JsonResponse
    {
        $userId = $this->users->authenticatedSubject($request);
        if ($userId === null) {
            return SessionResponse::jsonNoCache(['error' => 'Unauthenticated'], 401);
        }
        $sessionId = $this->currentSessionId($request);
        if (!$this->auth->isSessionFamilyActive($userId, $sessionId)) {
            return SessionResponse::jsonNoCache(['error' => 'This session is no longer active.'], 401);
        }

        $validated = $request->validate([
            'challengeToken' => ['required', 'string', 'min:16', 'max:512'],
            'credential' => ['required', 'array'],
            'label' => ['sometimes', 'nullable', 'string', 'max:120'],
        ]);

        try {
            $passkey = $this->passkeys->verifyRegistration(
                $userId,
                (string) $validated['challengeToken'],
                $validated['credential'],
                (string) ($validated['label'] ?? ''),
                $request,
                $sessionId,
            );
        } catch (\Throwable $e) {
            return SessionResponse::jsonNoCache(['error' => $e->getMessage()], 422);
        }

        return SessionResponse::jsonNoCache([
            'success' => true,
            'passkey' => $passkey,
        ] + $this->passkeys->accountSecurityState($userId), 201);
    }

    public function nativeTicket(Request $request): JsonResponse
    {
        $userId = $this->users->authenticatedSubject($request);
        if ($userId === null) {
            return SessionResponse::jsonNoCache(['error' => 'Unauthenticated'], 401);
        }
        $sessionId = $this->currentSessionId($request);
        if (!$this->auth->isSessionFamilyActive($userId, $sessionId)) {
            return SessionResponse::jsonNoCache(['error' => 'This session is no longer active.'], 401);
        }

        if (!$this->passkeys->recentAuthentication($request, $userId, $sessionId)) {
            return SessionResponse::jsonNoCache(['code' => 'step_up_required', 'error' => 'Sign in again before adding a passkey on Android.'], 403);
        }

        $label = trim((string) $request->input('label', ''));
        $ticket = $this->auth->createActionToken('native_passkey_reg', $userId, null, 120, [
            'label' => mb_substr($label, 0, 120),
            'session_id' => $sessionId,
        ]);

        return SessionResponse::jsonNoCache(['ticket' => $ticket]);
    }

    public function nativeRegisterOptions(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'ticket' => ['required', 'string', 'min:16', 'max:512'],
        ]);

        $row = $this->auth->consumeActionToken('native_passkey_reg', (string) $validated['ticket']);
        if ($row === null || !is_string($row->user_id ?? null) || $row->user_id === '') {
            return SessionResponse::jsonNoCache(['error' => 'That passkey setup link has expired. Start again from Habuilt Settings.'], 401);
        }

        $payload = is_array($row->decoded_payload ?? null) ? $row->decoded_payload : [];

        $sessionId = $payload['session_id'] ?? null;
        if (!is_string($sessionId) || $sessionId === '' || !$this->auth->isSessionFamilyActive((string) $row->user_id, $sessionId)) {
            return SessionResponse::jsonNoCache(['error' => 'That passkey setup session has expired. Sign in again.'], 401);
        }

        return SessionResponse::jsonNoCache(
            $this->passkeys->createRegistrationOptions((string) $row->user_id, $request, $sessionId, true) + [
                'defaultLabel' => (string) ($payload['label'] ?? ''),
            ],
        );
    }

    public function nativeRegisterVerify(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'challengeToken' => ['required', 'string', 'min:16', 'max:512'],
            'credential' => ['required', 'array'],
            'label' => ['sometimes', 'nullable', 'string', 'max:120'],
        ]);

        try {
            $this->passkeys->verifyRegistration(
                null,
                (string) $validated['challengeToken'],
                $validated['credential'],
                (string) ($validated['label'] ?? 'Habuilt Android'),
                $request,
                null,
                true,
            );
        } catch (\Throwable $e) {
            return SessionResponse::jsonNoCache(['error' => $e->getMessage()], 422);
        }

        return SessionResponse::jsonNoCache([
            'success' => true,
            'redirectUrl' => 'habuilt://auth/callback?passkey=registered',
        ], 201);
    }

    public function update(Request $request, string $id): JsonResponse
    {
        $userId = $this->users->authenticatedSubject($request);
        if ($userId === null) {
            return SessionResponse::jsonNoCache(['error' => 'Unauthenticated'], 401);
        }
        $sessionId = $this->currentSessionId($request);
        if (!$this->auth->isSessionFamilyActive($userId, $sessionId)) {
            return SessionResponse::jsonNoCache(['error' => 'This session is no longer active.'], 401);
        }

        $validated = $request->validate([
            'label' => ['required', 'string', 'min:1', 'max:120'],
        ]);

        $passkeys = $this->passkeys->renamePasskey($userId, trim($id), (string) $validated['label']);
        if ($passkeys === null) {
            return SessionResponse::jsonNoCache(['error' => 'Passkey not found.'], 404);
        }

        return SessionResponse::jsonNoCache(['success' => true, 'passkeys' => $passkeys]);
    }

    public function destroy(Request $request, string $id): JsonResponse
    {
        $userId = $this->users->authenticatedSubject($request);
        if ($userId === null) {
            return SessionResponse::jsonNoCache(['error' => 'Unauthenticated'], 401);
        }
        $sessionId = $this->currentSessionId($request);
        if (!$this->auth->isSessionFamilyActive($userId, $sessionId)) {
            return SessionResponse::jsonNoCache(['error' => 'This session is no longer active.'], 401);
        }

        if (!$this->passkeys->recentAuthentication($request, $userId, $sessionId)) {
            return SessionResponse::jsonNoCache([
                'code' => 'step_up_required',
                'error' => 'Verify with your passkey or sign in again before removing a passkey.',
            ], 403);
        }

        $state = $this->passkeys->deletePasskey($userId, trim($id));
        if ($state === null) {
            return SessionResponse::jsonNoCache(['error' => 'Passkey not found.'], 404);
        }

        return SessionResponse::jsonNoCache(['success' => true] + $state);
    }

    public function stepUpPolicy(Request $request): JsonResponse
    {
        $userId = $this->users->authenticatedSubject($request);
        if ($userId === null) {
            return SessionResponse::jsonNoCache(['error' => 'Unauthenticated'], 401);
        }
        $sessionId = $this->currentSessionId($request);
        if (!$this->auth->isSessionFamilyActive($userId, $sessionId)) {
            return SessionResponse::jsonNoCache(['error' => 'This session is no longer active.'], 401);
        }

        $enabled = (bool) $request->boolean('enabled');
        if (!$enabled && !$this->passkeys->authorizeSensitiveAction($request, $userId, $sessionId)) {
            return SessionResponse::jsonNoCache([
                'code' => 'step_up_required',
                'error' => 'Verify with a passkey or sign in again before turning off passkey verification.',
            ], 403);
        }

        try {
            $state = $this->passkeys->updateStepUpPolicy($userId, $enabled);
        } catch (\Throwable $e) {
            return SessionResponse::jsonNoCache(['error' => $e->getMessage()], 422);
        }

        return SessionResponse::jsonNoCache(['success' => true] + $state);
    }

    public function stepUpOptions(Request $request): JsonResponse
    {
        $userId = $this->users->authenticatedSubject($request);
        if ($userId === null) {
            return SessionResponse::jsonNoCache(['error' => 'Unauthenticated'], 401);
        }
        $sessionId = $this->currentSessionId($request);
        if (!$this->auth->isSessionFamilyActive($userId, $sessionId)) {
            return SessionResponse::jsonNoCache(['error' => 'This session is no longer active.'], 401);
        }

        try {
            return SessionResponse::jsonNoCache($this->passkeys->createAuthenticationOptions($request, $userId));
        } catch (\Throwable $e) {
            return SessionResponse::jsonNoCache(['error' => $e->getMessage()], 422);
        }
    }

    public function stepUpVerify(Request $request): JsonResponse
    {
        $userId = $this->users->authenticatedSubject($request);
        if ($userId === null) {
            return SessionResponse::jsonNoCache(['error' => 'Unauthenticated'], 401);
        }
        $sessionId = $this->currentSessionId($request);
        if (!$this->auth->isSessionFamilyActive($userId, $sessionId)) {
            return SessionResponse::jsonNoCache(['error' => 'This session is no longer active.'], 401);
        }

        $validated = $request->validate([
            'challengeToken' => ['required', 'string', 'min:16', 'max:512'],
            'credential' => ['required', 'array'],
        ]);

        try {
            $this->passkeys->verifyAuthentication(
                (string) $validated['challengeToken'],
                $validated['credential'],
                $request,
                $userId,
            );
        } catch (\Throwable) {
            return SessionResponse::jsonNoCache(['error' => 'Passkey verification failed.'], 401);
        }

        return SessionResponse::jsonNoCache([
            'success' => true,
            'stepUpToken' => $this->passkeys->issueStepUpToken($userId, $sessionId),
            'expiresIn' => PasskeyService::STEP_UP_TTL_SECONDS,
        ]);
    }

    private function currentSessionId(Request $request): ?string
    {
        $sid = $request->attributes->get('auth_session_id');
        if (is_string($sid) && trim($sid) !== '') {
            return trim($sid);
        }

        return null;
    }
}
