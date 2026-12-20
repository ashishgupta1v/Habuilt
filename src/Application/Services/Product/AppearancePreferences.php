<?php

declare(strict_types=1);

namespace App\Services\Product;

use DateInterval;
use DateTimeImmutable;

final class AppearancePreferences
{
    /** @var list<string> */
    public const THEME_MODES = ['light', 'dark', 'system'];

    /** @var list<string> */
    public const TEXT_SIZES = ['md', 'lg', 'xl'];

    /** @var list<string> */
    public const WEEK_STARTS = ['mon', 'sun'];

    /** @return array{themeMode: string, highContrast: bool, textSize: string, weekStart: string} */
    public static function defaults(): array
    {
        return [
            'themeMode' => 'light',
            'highContrast' => false,
            'textSize' => 'md',
            'weekStart' => 'mon',
        ];
    }

    /** @return array{themeMode: string, highContrast: bool, textSize: string, weekStart: string} */
    public static function normalize(mixed $raw): array
    {
        if (is_string($raw)) {
            $decoded = json_decode($raw, true);
            $raw = is_array($decoded) ? $decoded : [];
        }
        $input = is_array($raw) ? $raw : [];

        $themeMode = strtolower(trim((string) ($input['themeMode'] ?? $input['theme_mode'] ?? 'light')));
        if (!in_array($themeMode, self::THEME_MODES, true)) {
            $themeMode = 'light';
        }

        $textSize = strtolower(trim((string) ($input['textSize'] ?? $input['text_size'] ?? 'md')));
        if (!in_array($textSize, self::TEXT_SIZES, true)) {
            $textSize = 'md';
        }

        $weekStart = strtolower(trim((string) ($input['weekStart'] ?? $input['week_start'] ?? 'mon')));
        if (!in_array($weekStart, self::WEEK_STARTS, true)) {
            $weekStart = 'mon';
        }

        $highContrastRaw = $input['highContrast'] ?? $input['high_contrast'] ?? false;
        $highContrast = filter_var($highContrastRaw, FILTER_VALIDATE_BOOLEAN);

        return [
            'themeMode' => $themeMode,
            'highContrast' => $highContrast,
            'textSize' => $textSize,
            'weekStart' => $weekStart,
        ];
    }

    public static function readWeekStart(mixed $raw): string
    {
        return self::normalize($raw)['weekStart'];
    }

    /**
     * Explicit day-of-week arithmetic avoids PHP's `modify('sunday this week')` jump on Mondays.
     */
    public static function startOfWeek(DateTimeImmutable $date, string $weekStart = 'mon'): DateTimeImmutable
    {
        $dow = (int) $date->format('w'); // Sunday=0 .. Saturday=6
        $offset = $weekStart === 'sun' ? $dow : (($dow + 6) % 7);

        return $offset > 0 ? $date->sub(new DateInterval('P'.$offset.'D')) : $date;
    }
}
