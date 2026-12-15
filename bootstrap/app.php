<?php

declare(strict_types=1);

use App\Services\Telemetry\SentryRelayService;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;

$app = Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withCommands([
        __DIR__.'/../src/Application/Console/Commands',
    ])
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->web(append: [
            App\Http\Middleware\HandleInertiaRequests::class,
        ]);
        $middleware->validateCsrfTokens(except: [
            'api/*',
            'habits/*/check-ins',
            'habits/check-ins',
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(function ($request, Throwable $e): bool {
            return $request->expectsJson() || $request->is('api/*');
        });
        $exceptions->reportable(function (Throwable $e): void {
            SentryRelayService::captureException($e);
        });
    })
    ->create();

$app->useAppPath($app->basePath('src/Application'));

return $app;
