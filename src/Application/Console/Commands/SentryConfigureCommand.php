<?php

declare(strict_types=1);

namespace App\Console\Commands;

use Illuminate\Console\Command;

final class SentryConfigureCommand extends Command
{
    protected $signature = 'sentry:configure {dsn}';

    protected $description = 'Configure SENTRY_LARAVEL_DSN in .env and refresh config cache.';

    public function handle(): int
    {
        $dsn = trim((string) $this->argument('dsn'));
        if (!filter_var($dsn, FILTER_VALIDATE_URL) || !str_contains($dsn, 'sentry.io')) {
            $this->error('Invalid Sentry DSN format. Expected: https://<key>@<host>/<projectId>');

            return self::FAILURE;
        }

        $envFile = base_path('.env');
        if (!file_exists($envFile)) {
            $this->error('.env file does not exist.');

            return self::FAILURE;
        }

        $content = (string) file_get_contents($envFile);
        if (str_contains($content, 'SENTRY_LARAVEL_DSN=')) {
            $content = (string) preg_replace('/^SENTRY_LARAVEL_DSN=.*$/m', "SENTRY_LARAVEL_DSN={$dsn}", $content);
        } else {
            $content .= "\nSENTRY_LARAVEL_DSN={$dsn}\n";
        }

        if (str_contains($content, 'VITE_SENTRY_DSN=')) {
            $content = (string) preg_replace('/^VITE_SENTRY_DSN=.*$/m', 'VITE_SENTRY_DSN=', $content);
        }

        file_put_contents($envFile, $content);
        $this->info(' Successfully updated SENTRY_LARAVEL_DSN in .env. The browser bundle is not given the DSN.');
        $this->call('config:clear');

        return self::SUCCESS;
    }
}
