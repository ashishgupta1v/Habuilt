<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Services\Auth\GoogleOAuthService;
use App\Services\Auth\LocalAuthService;
use App\Support\CurrentUserResolver;
use App\Support\SessionResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Symfony\Component\Mailer\Exception\TransportExceptionInterface;

final class AuthController
{
    public function __construct(
        private readonly LocalAuthService $auth,
        private readonly GoogleOAuthService $google,
        private readonly CurrentUserResolver $users,
    ) {
    }

    public function register(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'string', 'email', 'max:255'],
            'password' => ['required', 'string', 'min:6', 'max:255'],
        ]);

        try {
            $result = $this->auth->register((string) $validated['email'], (string) $validated['password']);
        } catch (TransportExceptionInterface) {
            return SessionResponse::jsonNoCache([
                'code' => 'mail_delivery_failed',
                'error' => 'The confirmation email could not be sent just now. Wait a little, then try again.',
            ], 503);
        }

        if (!$result['ok']) {
            return SessionResponse::jsonNoCache([
                'code' => $result['code'],
                'error' => $result['error'],
            ], $result['status']);
        }

        return SessionResponse::jsonNoCache([
            'success' => true,
            'message' => $result['message'],
        ], 201);
    }

    public function resendVerification(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'string', 'email', 'max:255'],
        ]);

        try {
            $this->auth->resendVerification((string) $validated['email']);
        } catch (TransportExceptionInterface) {
            return SessionResponse::jsonNoCache([
                'code' => 'mail_delivery_failed',
                'error' => 'The confirmation email could not be sent just now. Wait a little, then try again.',
            ], 503);
        }

        return SessionResponse::jsonNoCache([
            'success' => true,
            'message' => 'If your account still needs confirmation, a fresh confirmation link has been sent.',
        ]);
    }

    public function login(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'string', 'email', 'max:255'],
            'password' => ['required', 'string', 'min:1', 'max:255'],
        ]);

        $result = $this->auth->login(
            (string) $validated['email'],
            (string) $validated['password'],
            LocalAuthService::sessionDeviceContext($request),
        );
        if (!$result['ok']) {
            return SessionResponse::jsonNoCache([
                'code' => $result['code'],
                'error' => $result['error'],
            ], $result['status']);
        }

        return SessionResponse::attach($request, $result);
    }

    public function forgotPassword(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'string', 'email', 'max:255'],
        ]);

        try {
            $this->auth->requestPasswordReset((string) $validated['email']);
        } catch (TransportExceptionInterface) {
            return SessionResponse::jsonNoCache([
                'error' => 'We couldn’t request a reset link. Try again in a moment.',
            ], 503);
        }

        return SessionResponse::jsonNoCache([
            'success' => true,
            'message' => 'If that email is registered, you’ll receive a reset link. Check your inbox and spam folder.',
        ]);
    }

    public function resetPassword(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'token' => ['required', 'string', 'min:16', 'max:512'],
            'password' => ['required', 'string', 'min:6', 'max:255', 'confirmed'],
        ]);

        $result = $this->auth->resetPassword((string) $validated['token'], (string) $validated['password']);
        if (!$result['ok']) {
            return SessionResponse::jsonNoCache([
                'code' => $result['code'],
                'error' => $result['error'],
            ], $result['status']);
        }

        return SessionResponse::jsonNoCache(['success' => true]);
    }

    public function googleStart(Request $request): JsonResponse
    {
        $native = SessionResponse::wantsNativeRefresh($request) || (bool) $request->boolean('native');
        $result = $this->google->startAuthorization($native, $request);
        if (!$result['ok']) {
            return SessionResponse::jsonNoCache(['error' => $result['error']], $result['status']);
        }

        return SessionResponse::jsonNoCache(['url' => $result['url']]);
    }

    public function googleCallback(Request $request): RedirectResponse
    {
        $code = $request->query('code');
        $state = $request->query('state');
        $error = $request->query('error_description') ?? $request->query('error');

        $target = $this->google->completeCallback(
            is_string($code) ? $code : null,
            is_string($state) ? $state : null,
            is_string($error) ? $error : null,
            $request,
        );

        return redirect()->away($target)
            ->header('Cache-Control', 'no-store')
            ->header('Referrer-Policy', 'no-referrer');
    }

    public function exchange(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'code' => ['required', 'string', 'min:16', 'max:512'],
        ]);

        $session = $this->google->exchangeCode(
            (string) $validated['code'],
            LocalAuthService::sessionDeviceContext($request),
        );
        if ($session === null) {
            return SessionResponse::jsonNoCache([
                'error' => 'Google sign-in could not be completed. Start it again from this page.',
            ], 401);
        }

        return SessionResponse::attach($request, $session);
    }

    public function updateProfile(Request $request): JsonResponse
    {
        $userId = $this->users->authenticatedSubject($request);
        if ($userId === null) {
            return SessionResponse::jsonNoCache(['error' => 'Unauthenticated'], 401);
        }

        $data = $request->input('data');
        $payload = is_array($data) ? $data : $request->all();
        $user = $this->auth->updateProfileMetadata($userId, $payload);
        if ($user === null) {
            return SessionResponse::jsonNoCache(['error' => 'User account not found.'], 404);
        }

        return SessionResponse::jsonNoCache(['user' => $user]);
    }
}
