<?php

declare(strict_types=1);

namespace App\Support;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class SessionResponse
{
    public static function wantsNativeRefresh(Request $request): bool
    {
        return $request->header('X-Habuilt-Client') === 'native';
    }

    /**
     * @param array{user: array{id: string, email: string, user_metadata: array<string, mixed>}, access_token: string, refresh_token: string, expires_in: int} $session
     */
    public static function attach(Request $request, array $session): JsonResponse
    {
        $payload = [
            'user' => $session['user'],
            'access_token' => $session['access_token'],
            'expires_in' => $session['expires_in'],
        ];
        if (self::wantsNativeRefresh($request)) {
            $payload['refresh_token'] = $session['refresh_token'];
        }

        return BrowserRefreshCookie::attach(self::jsonNoCache($payload), $session['refresh_token']);
    }

    /**
     * @param array<string, mixed> $data
     */
    public static function jsonNoCache(array $data, int $status = 200): JsonResponse
    {
        return response()->json($data, $status)
            ->header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
            ->header('Pragma', 'no-cache');
    }
}
