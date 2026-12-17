<?php

declare(strict_types=1);

namespace App\Console\Commands;

use Base64Url\Base64Url;
use Illuminate\Console\Command;
use Minishlink\WebPush\VAPID;

final class GenerateVapidKeysCommand extends Command
{
    protected $signature = 'habuilt:vapid-keys
        {--write : Write VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY into the local .env file if unset}
        {--force : Overwrite existing VAPID keys in .env when used with --write}
        {--subject=mailto:support@habuilt.com : VAPID subject URI}';

    protected $description = 'Generate P-256 VAPID keys for Habuilt Web Push notifications';

    public function handle(): int
    {
        $keys = $this->createKeys();
        $subject = trim((string) $this->option('subject')) ?: 'mailto:support@habuilt.com';

        if (!$this->option('write')) {
            $this->line('VAPID_SUBJECT='.$subject);
            $this->line('VAPID_PUBLIC_KEY='.$keys['publicKey']);
            $this->line('VAPID_PRIVATE_KEY='.$keys['privateKey']);

            return self::SUCCESS;
        }

        $envPath = base_path('.env');
        if (!is_file($envPath)) {
            $this->error('.env file not found.');

            return self::FAILURE;
        }

        $content = (string) file_get_contents($envPath);
        $force = (bool) $this->option('force');
        $hasExisting = preg_match('/^VAPID_PUBLIC_KEY=.+/m', $content) === 1
            && preg_match('/^VAPID_PRIVATE_KEY=.+/m', $content) === 1;
        if ($hasExisting && !$force) {
            $this->info('VAPID keys are already configured in .env.');

            return self::SUCCESS;
        }

        $content = $this->upsertEnvLine($content, 'VAPID_SUBJECT', $subject);
        $content = $this->upsertEnvLine($content, 'VAPID_PUBLIC_KEY', $keys['publicKey']);
        $content = $this->upsertEnvLine($content, 'VAPID_PRIVATE_KEY', $keys['privateKey']);
        file_put_contents($envPath, $content);
        $this->info('Configured VAPID keys in .env.');

        return self::SUCCESS;
    }

    private function upsertEnvLine(string $content, string $key, string $value): string
    {
        $line = "{$key}={$value}";
        if (preg_match('/^'.preg_quote($key, '/').'=.*$/m', $content) === 1) {
            return (string) preg_replace('/^'.preg_quote($key, '/').'=.*$/m', $line, $content);
        }

        return rtrim($content).PHP_EOL.$line.PHP_EOL;
    }

    /**
     * @return array{publicKey: string, privateKey: string}
     */
    private function createKeys(): array
    {
        try {
            return VAPID::createVapidKeys();
        } catch (\Throwable $e) {
            $conf = $this->findOpenSslConfig();
            if ($conf === null) {
                throw $e;
            }
            $key = openssl_pkey_new([
                'curve_name' => 'prime256v1',
                'private_key_type' => OPENSSL_KEYTYPE_EC,
                'config' => $conf,
            ]);
            if ($key === false) {
                throw $e;
            }
            $details = openssl_pkey_get_details($key);
            $ec = is_array($details) ? ($details['ec'] ?? null) : null;
            if (!is_array($ec) || !isset($ec['x'], $ec['y'], $ec['d'])) {
                throw $e;
            }
            $x = str_pad((string) $ec['x'], 32, "\x00", STR_PAD_LEFT);
            $y = str_pad((string) $ec['y'], 32, "\x00", STR_PAD_LEFT);
            $d = str_pad((string) $ec['d'], 32, "\x00", STR_PAD_LEFT);

            return [
                'publicKey' => Base64Url::encode("\x04".$x.$y),
                'privateKey' => Base64Url::encode($d),
            ];
        }
    }

    private function findOpenSslConfig(): ?string
    {
        $candidates = [
            dirname(PHP_BINARY).'/extras/ssl/openssl.cnf',
            dirname(PHP_BINARY).'/openssl.cnf',
        ];
        foreach ($candidates as $path) {
            if (is_file($path)) {
                return $path;
            }
        }

        return null;
    }
}
