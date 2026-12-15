<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Services\Auth\LocalAuthService;
use App\Support\BrowserRefreshCookie;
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
        $session = $this->auth->rotateRefreshToken($refresh);
        if ($session === null) {
            $response = SessionResponse::jsonNoCache(['error' => 'The session could not be started.'], 401);

            return $clearOnFailure ? BrowserRefreshCookie::forget($response) : $response;
        }

        return SessionResponse::attach($request, $session);
    }
}
