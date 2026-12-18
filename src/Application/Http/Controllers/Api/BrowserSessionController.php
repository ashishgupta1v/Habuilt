<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Services\Auth\LocalAuthService;
use App\Services\Auth\PasskeyService;
use App\Support\BrowserRefreshCookie;
use App\Support\CurrentUserResolver;
use App\Support\SessionResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Browser and native session rotation backed by Habuilt refresh tokens.
 * Web keeps the refresh token in an httpOnly cookie; native clients receive it in JSON.
 */
final class BrowserSessionController
{
    public function __construct(
        private readonly LocalAuthService $auth,
        private readonly CurrentUserResolver $users,
        private readonly PasskeyService $passkeys,
    ) {
    }

    public function store(Request $request): JsonResponse
    {
        $refresh = $request->input('refresh_token');
        if (!is_string($refresh)) {
            return SessionResponse::jsonNoCache(['error' => 'A refresh token is required.'], 422);
        }

        $refresh = trim($refresh);
        if (strlen($refresh) < 10 || strlen($refresh) > 8192) {
            return SessionResponse::jsonNoCache(['error' => 'A refresh token is required.'], 422);
        }

        return $this->exchange($request, $refresh);
    }

    public function show(Request $request): JsonResponse
    {
        $refresh = BrowserRefreshCookie::read($request);
        if ($refresh === null) {
            return SessionResponse::jsonNoCache(['error' => 'No session.'], 401);
        }

        return $this->exchange($request, $refresh, true);
    }

    public function destroy(Request $request): JsonResponse
    {
        $refresh = BrowserRefreshCookie::read($request);
        if ($refresh === null && SessionResponse::wantsNativeRefresh($request)) {
            $refresh = $this->nativeRefreshFromBody($request);
        }
        if ($refresh !== null) {
            $this->auth->revokeRefreshToken($refresh);
        }

        return BrowserRefreshCookie::forget(SessionResponse::jsonNoCache(['ok' => true]));
    }

    public function index(Request $request): JsonResponse
    {
        $userId = $this->users->authenticatedSubject($request);
        if ($userId === null) {
            return SessionResponse::jsonNoCache(['error' => 'Unauthenticated'], 401);
        }

        $currentSessionId = $this->currentSessionId($request);
        if (!$this->auth->isSessionFamilyActive($userId, $currentSessionId)) {
            return SessionResponse::jsonNoCache(['error' => 'This session is no longer active.'], 401);
        }

        return SessionResponse::jsonNoCache([
            'sessions' => $this->auth->activeSessions($userId, $currentSessionId),
        ]);
    }

    public function revoke(Request $request, string $familyId): JsonResponse
    {
        $userId = $this->users->authenticatedSubject($request);
        if ($userId === null) {
            return SessionResponse::jsonNoCache(['error' => 'Unauthenticated'], 401);
        }

        $currentSessionId = $this->currentSessionId($request);
        if (!$this->auth->isSessionFamilyActive($userId, $currentSessionId)) {
            return SessionResponse::jsonNoCache(['error' => 'This session is no longer active.'], 401);
        }

        $revoked = $this->auth->revokeSessionFamily($userId, trim($familyId));
        if ($revoked === 0) {
            return SessionResponse::jsonNoCache(['error' => 'Session not found.'], 404);
        }

        $revokedCurrent = $currentSessionId !== null && hash_equals($currentSessionId, trim($familyId));
        $response = SessionResponse::jsonNoCache([
            'success' => true,
            'revokedCurrent' => $revokedCurrent,
            'sessions' => $this->auth->activeSessions($userId, $currentSessionId),
        ]);

        return $revokedCurrent ? BrowserRefreshCookie::forget($response) : $response;
    }

    public function revokeOthers(Request $request): JsonResponse
    {
        $userId = $this->users->authenticatedSubject($request);
        if ($userId === null) {
            return SessionResponse::jsonNoCache(['error' => 'Unauthenticated'], 401);
        }

        $currentSessionId = $this->currentSessionId($request);
        if (!$this->auth->isSessionFamilyActive($userId, $currentSessionId)) {
            return SessionResponse::jsonNoCache(['error' => 'This session is no longer active.'], 401);
        }
        if ($currentSessionId === null || $currentSessionId === '') {
            return SessionResponse::jsonNoCache(['error' => 'Current session identifier missing.'], 422);
        }

        if (!$this->passkeys->authorizeSensitiveAction($request, $userId, $currentSessionId)) {
            return SessionResponse::jsonNoCache([
                'code' => 'step_up_required',
                'error' => 'Verify with a passkey or sign in again before signing out other devices.',
            ], 403);
        }

        $count = $this->auth->revokeOtherSessions($userId, $currentSessionId);

        return SessionResponse::jsonNoCache([
            'success' => true,
            'revokedCount' => $count,
            'sessions' => $this->auth->activeSessions($userId, $currentSessionId),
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

    private function nativeRefreshFromBody(Request $request): ?string
    {
        $refresh = $request->input('refresh_token');
        if (!is_string($refresh)) {
            return null;
        }
        $refresh = trim($refresh);
        if (strlen($refresh) < 10 || strlen($refresh) > 8192) {
            return null;
        }

        return $refresh;
    }

    private function exchange(Request $request, string $refresh, bool $clearOnFailure = false): JsonResponse
    {
        $session = $this->auth->rotateRefreshToken(
            $refresh,
            LocalAuthService::sessionDeviceContext($request),
        );
        if ($session === null) {
            $response = SessionResponse::jsonNoCache(['error' => 'The session could not be started.'], 401);

            return $clearOnFailure ? BrowserRefreshCookie::forget($response) : $response;
        }

        return SessionResponse::attach($request, $session);
    }
}
