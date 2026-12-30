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
use Illuminate\Http\Response;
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

        $payload = ['url' => $result['url']];
        if (isset($result['poll_token'])) {
            $payload['poll_token'] = $result['poll_token'];
        }

        return SessionResponse::jsonNoCache($payload);
    }

    public function googlePoll(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'poll_token' => ['required', 'string', 'min:32', 'max:512'],
        ]);

        $result = $this->google->pollNativeSignIn(
            (string) $validated['poll_token'],
            LocalAuthService::sessionDeviceContext($request),
        );

        return match ($result['status']) {
            'authenticated' => SessionResponse::attach($request, $result['session']),
            'pending' => SessionResponse::jsonNoCache(['status' => 'pending'], 202),
            'error' => SessionResponse::jsonNoCache(['status' => 'error', 'error' => $result['error']], 401),
            default => SessionResponse::jsonNoCache([
                'status' => 'expired',
                'error' => 'Google sign-in expired. Start it again from the app.',
            ], 410),
        };
    }

    public function googleCallback(Request $request): RedirectResponse|Response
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

        if (str_starts_with($target, 'habuilt://auth/callback?')) {
            return $this->nativeOAuthHandoffResponse($target);
        }

        return redirect()->away($target)
            ->header('Cache-Control', 'no-store')
            ->header('Referrer-Policy', 'no-referrer');
    }

    /**
     * Render a CSP-safe (zero inline JS) handoff page for native Android/iOS Custom Tabs.
     * Chrome 159 on Android blocks bare 302 cross-scheme redirects to habuilt:// without a user gesture.
     */
    private function nativeOAuthHandoffResponse(string $target): Response
    {
        $rawQuery = (string) parse_url($target, PHP_URL_QUERY);
        $query = [];
        parse_str($rawQuery, $query);
        $errorText = is_string($query['error'] ?? null) ? trim($query['error']) : '';
        $isError = $errorText !== '';

        $intentTarget = 'intent://auth/callback?'.$rawQuery.'#Intent;scheme=habuilt;package=com.habuilt.app;end';
        $intentCancel = 'intent://auth/callback?error=cancelled#Intent;scheme=habuilt;package=com.habuilt.app;end';

        $safeIntent = htmlspecialchars($intentTarget, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $safeDirect = htmlspecialchars($target, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $safeCancel = htmlspecialchars($intentCancel, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $heading = $isError ? 'Google sign-in paused' : 'You are signed in';
        $body = $isError
            ? htmlspecialchars($errorText, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8')
            : 'Tap Open Habuilt app below, or switch back to Habuilt — it will finish signing you in.';
        $buttonLabel = $isError ? 'Back to Habuilt app' : 'Open Habuilt app';
        $metaRefresh = $isError
            ? ''
            : "\n    <meta http-equiv=\"refresh\" content=\"0;url={$safeDirect}\">";
        $secondaryLink = $isError
            ? "\n        <a class=\"link\" href=\"{$safeDirect}\">Try direct app link</a>"
            : "\n        <a class=\"link\" href=\"{$safeDirect}\">Try direct app link</a>\n        <a class=\"link\" href=\"{$safeCancel}\">Cancel and return</a>";

        $html = <<<HTML
<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">{$metaRefresh}
    <title>Return to Habuilt</title>
    <style>
        :root { color-scheme: light dark; }
        * { box-sizing: border-box; }
        body {
            margin: 0;
            min-height: 100vh;
            display: grid;
            place-items: center;
            padding: 24px 16px;
            background: #f6f7f2;
            color: #171713;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        }
        main {
            width: min(420px, 100%);
            padding: 28px 24px;
            border-radius: 20px;
            border: 1px solid #e2e3d8;
            background: #ffffff;
            display: grid;
            gap: 14px;
            text-align: center;
        }
        .brand {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 8px;
            font-weight: 700;
            font-size: 16px;
            letter-spacing: -0.02em;
        }
        .badge {
            width: 28px;
            height: 28px;
            border-radius: 8px;
            background: #171713;
            color: #d9f27a;
            display: inline-grid;
            place-items: center;
            font-weight: 800;
            font-size: 15px;
        }
        h1 { margin: 4px 0 0; font-size: 22px; letter-spacing: -0.025em; }
        p { margin: 0; color: #54564a; font-size: 14px; line-height: 1.5; }
        .actions { display: grid; gap: 10px; margin-top: 8px; }
        .btn {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            min-height: 48px;
            padding: 12px 18px;
            border-radius: 12px;
            background: #d9f27a;
            color: #11150c;
            border: 1px solid #c2dc5f;
            font-weight: 650;
            font-size: 15px;
            text-decoration: none;
        }
        .link {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            min-height: 44px;
            color: #54564a;
            font-size: 14px;
            text-decoration: underline;
            text-underline-offset: 3px;
        }
        @media (prefers-color-scheme: dark) {
            body { background: #0e120f; color: #f1f4ea; }
            main { background: #161c17; border-color: #273028; }
            p, .link { color: #a7b0a0; }
            .badge { background: #d9f27a; color: #11150c; }
        }
    </style>
</head>
<body>
    <main>
        <div class="brand"><span class="badge" aria-hidden="true">H</span><span>Habuilt</span></div>
        <h1>{$heading}</h1>
        <p>{$body}</p>
        <div class="actions">
            <a class="btn" href="{$safeIntent}">{$buttonLabel}</a>{$secondaryLink}
        </div>
    </main>
</body>
</html>
HTML;

        return response($html, 200)
            ->header('Content-Type', 'text/html; charset=UTF-8')
            ->header('Cache-Control', 'no-store')
            ->header('Referrer-Policy', 'no-referrer')
            ->header('X-Content-Type-Options', 'nosniff')
            ->header('X-Frame-Options', 'DENY');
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
