<?php

declare(strict_types=1);

namespace App\Services\Auth;

use Carbon\CarbonImmutable;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/**
 * Imports user records exported from Supabase Postgres auth.users (+ auth.identities)
 * while preserving UUIDs, email verification state, bcrypt hashes, and Google identities.
 */
final class SupabaseUserImporter
{
    public function run(string $path, Command $console): int
    {
        if (!is_file($path)) {
            $console->error('Export file not found: '.$path);

            return 1;
        }

        $raw = trim((string) file_get_contents($path));
        if ($raw === '') {
            $console->error('Export file is empty.');

            return 1;
        }

        $rows = $this->parseRows($raw);
        if ($rows === null) {
            $console->error('Could not parse JSON array or JSON lines from export file.');

            return 1;
        }

        $imported = 0;
        $updated = 0;
        $skipped = 0;

        DB::transaction(function () use ($rows, &$imported, &$updated, &$skipped): void {
            $now = now()->utc();
            foreach ($rows as $row) {
                if (!is_array($row)) {
                    $skipped++;
                    continue;
                }

                $id = trim((string) ($row['id'] ?? ''));
                $email = strtolower(trim((string) ($row['email'] ?? '')));
                if ($id === '' || $email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
                    $skipped++;
                    continue;
                }

                $password = is_string($row['encrypted_password'] ?? null) && $row['encrypted_password'] !== ''
                    ? $row['encrypted_password']
                    : (is_string($row['password'] ?? null) && $row['password'] !== '' ? $row['password'] : null);
                $verifiedAt = $this->parseTimestamp($row['email_confirmed_at'] ?? $row['email_verified_at'] ?? null);
                $googleSub = is_string($row['google_sub'] ?? null) && trim($row['google_sub']) !== ''
                    ? trim($row['google_sub'])
                    : null;
                $metadata = $this->parseMetadata($row['raw_user_meta_data'] ?? $row['user_metadata'] ?? null);
                $createdAt = $this->parseTimestamp($row['created_at'] ?? null) ?? $now;

                $existing = DB::table('users')->where('id', $id)->orWhere('email', $email)->first();
                if ($existing !== null) {
                    $mergedMeta = array_merge($metadata, $this->parseMetadata($existing->user_metadata ?? null));
                    DB::table('users')->where('id', (string) $existing->id)->update([
                        'email_verified_at' => $existing->email_verified_at ?? $verifiedAt,
                        'password' => $existing->password ?? $password,
                        'google_sub' => $existing->google_sub ?? $googleSub,
                        'user_metadata' => json_encode($mergedMeta),
                        'updated_at' => $now,
                    ]);
                    $updated++;
                    continue;
                }

                DB::table('users')->insert([
                    'id' => $id,
                    'email' => $email,
                    'email_verified_at' => $verifiedAt,
                    'password' => $password,
                    'google_sub' => $googleSub,
                    'user_metadata' => json_encode($metadata),
                    'created_at' => $createdAt,
                    'updated_at' => $now,
                ]);
                $imported++;
            }
        });

        $console->info(sprintf('imported=%d updated=%d skipped=%d', $imported, $updated, $skipped));

        return 0;
    }

    /**
     * @return array<int, mixed>|null
     */
    private function parseRows(string $raw): ?array
    {
        $decoded = json_decode($raw, true);
        if (is_array($decoded)) {
            if (array_is_list($decoded)) {
                return $decoded;
            }
            if (isset($decoded['users']) && is_array($decoded['users'])) {
                return $decoded['users'];
            }
        }

        $lines = preg_split("/\r\n|\n|\r/", $raw) ?: [];
        $rows = [];
        foreach ($lines as $line) {
            $trimmed = trim($line);
            if ($trimmed === '') {
                continue;
            }
            $item = json_decode($trimmed, true);
            if (!is_array($item)) {
                return null;
            }
            $rows[] = $item;
        }

        return $rows !== [] ? $rows : null;
    }

    private function parseTimestamp(mixed $value): ?CarbonImmutable
    {
        if (!is_string($value) || trim($value) === '') {
            return null;
        }

        try {
            return CarbonImmutable::parse($value, 'UTC')->utc();
        } catch (\Throwable) {
            return null;
        }
    }

    /**
     * @return array<string, mixed>
     */
    private function parseMetadata(mixed $value): array
    {
        if (is_string($value) && trim($value) !== '') {
            $decoded = json_decode($value, true);
            $value = is_array($decoded) ? $decoded : [];
        }
        if (!is_array($value)) {
            return [];
        }

        $clean = [];
        foreach (['full_name', 'name', 'onboarding_completed', 'preferred_archetype', 'focus_goal'] as $key) {
            if (!array_key_exists($key, $value)) {
                continue;
            }
            if ($key === 'onboarding_completed') {
                $clean[$key] = (bool) $value[$key];
            } elseif (is_string($value[$key])) {
                $clean[$key] = substr(trim($value[$key]), 0, 120);
            }
        }

        return $clean;
    }
}
