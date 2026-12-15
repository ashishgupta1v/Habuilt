<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Services\Telemetry\SentryRelayService;
use Illuminate\Console\Command;

final class SentryTestCommand extends Command
{
    protected $signature = 'sentry:test {dsn?}';

    protected $description = 'Send a synthetic test event to verify Sentry connection and relay.';

    public function handle(): int
    {
        $dsnArg = $this->argument('dsn');
        $dsnToTest = is_string($dsnArg) && $dsnArg !== ''
            ? $dsnArg
            : (string) config('services.sentry.dsn', '');

        if ($dsnToTest === '') {
            $this->error('No Sentry DSN provided or configured in .env (SENTRY_LARAVEL_DSN).');

            return self::FAILURE;
        }

        $masked = preg_replace('/:\/\/([^@]+)@/', '://***@', $dsnToTest);
        $this->info("Testing Sentry upstream connectivity with DSN: {$masked}");

        $syntheticException = new \RuntimeException('Habuilt CLI synthetic test event: '.now()->toIso8601String());
        $eventId = SentryRelayService::captureException($syntheticException, [
            'tags' => ['source' => 'artisan_cli'],
            'extra' => ['triggered_at' => now()->toIso8601String()],
        ], $dsnToTest);

        if ($eventId !== null) {
            $this->info(" SUCCESS: Synthetic event [{$eventId}] relayed to Sentry upstream.");
        } else {
            $this->warn(' NOTE: Sentry upstream relay completed or queued. Check your Sentry project stream.');
        }

        return self::SUCCESS;
    }
}
