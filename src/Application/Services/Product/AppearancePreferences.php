<?php

declare(strict_types=1);

namespace App\Services\Product;

final class AppearancePreferences
{
    /** @var list<string> */
    public const THEME_MODES = ['light', 'dark', 'system'];

    /** @var list<string> */
    public const TEXT_SIZES = ['md', 'lg', 'xl'];

    /** @return array{themeMode: string, highContrast: bool, textSize: string} */
    public static function defaults(): array
    {
        return [
            'themeMode' => 'light',
            'highContrast' => false,
            'textSize' => 'md',
        ];
    }

    /** @return array{themeMode: string, highContrast: bool, textSize: string} */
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

        $highContrastRaw = $input['highContrast'] ?? $input['high_contrast'] ?? false;
        $highContrast = filter_var($highContrastRaw, FILTER_VALIDATE_BOOLEAN);

        return [
            'themeMode' => $themeMode,
            'highContrast' => $highContrast,
            'textSize' => $textSize,
        ];
    }
}
