<?php

declare(strict_types=1);

use App\Http\Controllers\Api\FocusGoalController;
use App\Http\Controllers\Api\AccountProductController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\BrowserSessionController;
use App\Http\Controllers\Api\HabitLedgerApiController;
use App\Http\Controllers\Api\PasskeyController;
use App\Http\Controllers\Api\PushController;
use App\Http\Controllers\Api\ReadinessController;
use App\Http\Controllers\Api\TelemetryApiController;
use App\Http\Controllers\Api\ZoetiCoachProxyController;
use App\Http\Middleware\VerifyApiAuthorization;
use Illuminate\Support\Facades\Route;

// Healthcheck & Telemetry (Public). The tunnel only relays the configured DSN.
Route::get('/health', fn () => response()->json(['status' => 'healthy', 'server' => 'Hostinger KVM 2', 'db' => 'pgsql', 'time' => now()]));
Route::get('/ready', ReadinessController::class);
Route::get('/telemetry/health', [TelemetryApiController::class, 'health']);
Route::post('/telemetry/tunnel', [TelemetryApiController::class, 'tunnel'])->middleware('throttle:30,1');
Route::post('/push/action', [PushController::class, 'handleSignedAction'])->middleware('throttle:60,1');

// Habuilt Auth & Session Endpoints (refresh token is an httpOnly cookie on web).
Route::middleware('throttle:20,1')->group(function (): void {
    Route::post('/auth/register', [AuthController::class, 'register']);
    Route::post('/auth/resend-verification', [AuthController::class, 'resendVerification']);
    Route::post('/auth/login', [AuthController::class, 'login']);
    Route::post('/auth/forgot-password', [AuthController::class, 'forgotPassword']);
    Route::post('/auth/reset-password', [AuthController::class, 'resetPassword']);
    Route::post('/auth/google/start', [AuthController::class, 'googleStart']);
    Route::get('/auth/google/callback', [AuthController::class, 'googleCallback']);
    Route::post('/auth/exchange', [AuthController::class, 'exchange']);
    Route::post('/auth/passkey/login/options', [PasskeyController::class, 'loginOptions']);
    Route::post('/auth/passkey/login/verify', [PasskeyController::class, 'loginVerify']);
    Route::post('/auth/passkeys/native/register/options', [PasskeyController::class, 'nativeRegisterOptions']);
    Route::post('/auth/passkeys/native/register/verify', [PasskeyController::class, 'nativeRegisterVerify']);
});

Route::post('/auth/google/poll', [AuthController::class, 'googlePoll'])->middleware('throttle:60,1');

Route::post('/auth/session', [BrowserSessionController::class, 'store']);
Route::get('/auth/session', [BrowserSessionController::class, 'show']);
Route::delete('/auth/session', [BrowserSessionController::class, 'destroy']);

// Multi-tenant Protected API Endpoints (Requires Bearer Token & User Ownership)
Route::middleware([VerifyApiAuthorization::class])->group(function (): void {
    // Habit Check-ins Ledger
    Route::get('/habits/check-ins', [HabitLedgerApiController::class, 'getCheckIns']);
    Route::post('/habits/check-ins', [HabitLedgerApiController::class, 'recordCheckIn']);
    Route::delete('/habits/check-ins', [HabitLedgerApiController::class, 'removeCheckIn']);

    // User Settings & Progressive Tiers
    Route::get('/user-settings', [HabitLedgerApiController::class, 'getUserSettings']);
    Route::post('/user-settings', [HabitLedgerApiController::class, 'saveUserSettings']);
    Route::post('/user-settings/time-zone', [HabitLedgerApiController::class, 'saveTimeZone']);
    Route::get('/user-settings/appearance', [HabitLedgerApiController::class, 'getAppearancePreferences']);
    Route::post('/user-settings/appearance', [HabitLedgerApiController::class, 'saveAppearancePreferences']);
    Route::post('/user-settings/reminders', [PushController::class, 'savePreferences']);
    Route::post('/guest-import', [HabitLedgerApiController::class, 'importGuest']);

    // Web Push subscriptions, test alert, and snooze
    Route::get('/push/config', [PushController::class, 'config']);
    Route::post('/push/subscriptions', [PushController::class, 'storeSubscription']);
    Route::delete('/push/subscriptions', [PushController::class, 'destroySubscription']);
    Route::post('/push/test', [PushController::class, 'sendTest'])->middleware('throttle:12,1');
    Route::post('/push/snooze', [PushController::class, 'snoozeHabit']);

    // User Protocols
    Route::get('/user-protocols', [HabitLedgerApiController::class, 'getUserProtocols']);
    Route::post('/user-protocols', [HabitLedgerApiController::class, 'saveUserProtocol']);
    Route::delete('/user-protocols/{id}', [HabitLedgerApiController::class, 'deleteUserProtocol']);

    // Biomarkers & Wellness Logs
    Route::get('/user-biomarkers', [HabitLedgerApiController::class, 'getUserBiomarkers']);
    Route::post('/user-biomarkers', [HabitLedgerApiController::class, 'saveUserBiomarker']);

    // Universal Partner Pairing
    Route::get('/partner-connections', [HabitLedgerApiController::class, 'getPartnerConnections']);
    Route::post('/partner-connections', [HabitLedgerApiController::class, 'savePartnerConnection']);
    Route::post('/partner-connections/accept', [HabitLedgerApiController::class, 'acceptPartnerInvite']);
    Route::post('/partner-connections/cancel-invite', [HabitLedgerApiController::class, 'cancelPartnerInvite']);
    Route::post('/partner-connections/revoke', [HabitLedgerApiController::class, 'revokePartnerConnections']);
    Route::get('/partner-metrics', [HabitLedgerApiController::class, 'getPartnerMetrics']);
    Route::get('/partner-signals', [AccountProductController::class, 'showPartnerSignals']);
    Route::post('/partner-signals', [AccountProductController::class, 'sendPartnerSignal']);
    Route::post('/partner-signals/{id}/dismiss', [AccountProductController::class, 'dismissPartnerSignal']);
    Route::get('/partner-preferences', [AccountProductController::class, 'getPartnerPreferences']);
    Route::patch('/partner-preferences', [AccountProductController::class, 'updatePartnerPreferences']);

    // Shared household day, Sunday review, and the reward shop. JWT subject only.
    Route::get('/household-day', [AccountProductController::class, 'showHouseholdDay']);
    Route::post('/household-day', [AccountProductController::class, 'saveHouseholdDay']);
    Route::get('/sunday-review', [AccountProductController::class, 'sundayReview']);
    Route::get('/rewards', [AccountProductController::class, 'rewards']);
    Route::post('/rewards', [AccountProductController::class, 'saveRewards']);
    Route::patch('/rewards/{id}/favorite', [AccountProductController::class, 'toggleRewardFavorite']);
    Route::post('/rewards/{id}/redeem', [AccountProductController::class, 'redeemReward']);

    // Single Main Focus (4DX D1-D3) and optional metadata-only focus sessions.
    Route::get('/focus-goal', [FocusGoalController::class, 'show']);
    Route::post('/focus-goal', [FocusGoalController::class, 'store']);
    Route::post('/focus-goal/readings', [FocusGoalController::class, 'addReading']);
    Route::post('/focus-goal/milestones/{milestoneId}/toggle', [FocusGoalController::class, 'toggleMilestone']);
    Route::post('/focus-goal/archive', [FocusGoalController::class, 'archive']);
    Route::get('/focus-sessions', [FocusGoalController::class, 'listSessions']);
    Route::post('/focus-sessions', [FocusGoalController::class, 'storeSession']);

    // Account & Data Management (Apple Guideline 5.1.1(v) & GDPR Right to Erasure)
    Route::patch('/auth/profile', [AuthController::class, 'updateProfile']);
    Route::get('/auth/sessions', [BrowserSessionController::class, 'index']);
    Route::delete('/auth/sessions/{familyId}', [BrowserSessionController::class, 'revoke']);
    Route::post('/auth/sessions/revoke-others', [BrowserSessionController::class, 'revokeOthers']);
    Route::get('/auth/passkeys', [PasskeyController::class, 'index']);
    Route::post('/auth/passkeys/register/options', [PasskeyController::class, 'registerOptions']);
    Route::post('/auth/passkeys/register/verify', [PasskeyController::class, 'registerVerify']);
    Route::post('/auth/passkeys/native-ticket', [PasskeyController::class, 'nativeTicket']);
    Route::patch('/auth/passkeys/{id}', [PasskeyController::class, 'update']);
    Route::delete('/auth/passkeys/{id}', [PasskeyController::class, 'destroy']);
    Route::post('/auth/passkeys/step-up-policy', [PasskeyController::class, 'stepUpPolicy']);
    Route::post('/auth/passkeys/step-up/options', [PasskeyController::class, 'stepUpOptions']);
    Route::post('/auth/passkeys/step-up/verify', [PasskeyController::class, 'stepUpVerify']);
    Route::get('/account-export', [HabitLedgerApiController::class, 'exportAccount']);
    Route::delete('/user-account', [HabitLedgerApiController::class, 'deleteUserAccount']);

    // ZoetiCoach. The server attaches its own credential. Clients never send that bearer token.
    Route::get('/zoeticoach/connection', [ZoetiCoachProxyController::class, 'getConnection']);
    Route::post('/zoeticoach/connection', [ZoetiCoachProxyController::class, 'saveConnection']);
    Route::post('/zoeticoach/events', [ZoetiCoachProxyController::class, 'storeEvent']);
    Route::get('/zoeticoach/adherence', [ZoetiCoachProxyController::class, 'adherence']);
});
