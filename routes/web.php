<?php

declare(strict_types=1);

use App\Http\Controllers\DashboardController;
use App\Http\Controllers\HabitCheckInController;
use App\Http\Controllers\HabitCheckInDeleteController;
use App\Http\Controllers\HabitProgressResetController;
use App\Http\Middleware\VerifyApiAuthorization;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use Inertia\Inertia;

// Core Dashboard & Auth
Route::get('/', DashboardController::class)->name('dashboard');
Route::get('/auth', static fn () => Inertia::render('Auth'))->name('auth');
Route::get('/login', static fn () => Inertia::render('Auth'))->name('login');
Route::get('/landing', static fn () => Inertia::render('Auth'))->name('landing');
Route::get('/auth/callback', DashboardController::class)->name('auth.callback');
Route::get('/auth/passkey', static function (Request $request) {
    $response = Inertia::render('PasskeyHandoff')->toResponse($request);
    $response->headers->set('Cache-Control', 'no-store');
    $response->headers->set('Referrer-Policy', 'no-referrer');

    return $response;
})->name('auth.passkey');
Route::get('/auth/verify-email', static function (Request $request, \App\Services\Auth\LocalAuthService $auth) {
    $token = $request->query('token');
    $ok = is_string($token) && $auth->verifyEmailToken($token);

    return redirect($ok ? '/auth?verified=1#auth-station' : '/auth?verify_error=1#auth-station')
        ->header('Cache-Control', 'no-store')
        ->header('Referrer-Policy', 'no-referrer');
})->name('auth.verify-email');
Route::get('/auth/reset-password', static function (Request $request) {
    $response = Inertia::render('PasswordReset')->toResponse($request);
    $response->headers->set('Cache-Control', 'no-store');
    $response->headers->set('Referrer-Policy', 'no-referrer');

    return $response;
})->name('auth.password-reset');

// Legal & Compliance Routes (GDPR, CCPA & App Store Review Compliance)
Route::get('/privacy', static fn () => Inertia::render('Privacy'))->name('privacy');
Route::get('/terms', static fn () => Inertia::render('Terms'))->name('terms');
Route::get('/disclaimer', static fn () => Inertia::render('Disclaimer'))->name('disclaimer');
Route::get('/help', static fn () => Inertia::render('Help'))->name('help');
Route::get('/changelog', static fn () => Inertia::render('Changelog'))->name('changelog');

// Habit mutations. Same fail-closed JWT as the API. The owner is the token subject.
Route::middleware([VerifyApiAuthorization::class])->group(function (): void {
    Route::post('/habits/{habit}/check-ins', HabitCheckInController::class)->name('habits.check-ins.store');
    Route::delete('/habits/{habit}/check-ins', HabitCheckInDeleteController::class)->name('habits.check-ins.delete');
    Route::delete('/habits/check-ins', HabitProgressResetController::class)->name('habits.check-ins.clear');
});
