<?php

declare(strict_types=1);

namespace App\Services\Ledger;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/**
 * Authenticated write path for browser and API habit completions.
 * The point value is the one saved on the caller's habit or protocol.
 * A missing price is 1. Client-supplied points are ignored.
 */
final class SpaCheckInLedger
{
    public const DEFAULT_POINTS = 1;

    public const MAX_STORED_POINTS = 100;

    /**
     * A repeated delivery of an existing kept day succeeds even if the
     * definition has since been removed. A new row always needs a definition.
     */
    public function record(
        string $userId,
        string $habitId,
        string $monthKey,
        int $day,
        string $completedOn,
        string $habitName = '',
        ?string $canonicalKey = null,
        string $source = 'web',
    ): ?int {
        return DB::transaction(function () use ($userId, $habitId, $monthKey, $day, $completedOn, $habitName, $canonicalKey, $source): ?int {
            $rows = $this->dayRows($userId, $habitId, $monthKey, $day);
            $existing = $rows->value('points');
            if ($existing !== null) {
                return (int) $existing;
            }
            $definition = $this->ownedDefinition($userId, $habitId);
            if ($definition === null) {
                return null;
            }

            DB::table('habit_check_ins')->insertOrIgnore([
                'id' => (string) Str::uuid(),
                'user_id' => $userId,
                'habit_id' => $definition['id'],
                'habit_name' => $habitName,
                'month_key' => $monthKey,
                'day' => $day,
                'completed_on' => $completedOn,
                'points' => max(self::DEFAULT_POINTS, min(self::MAX_STORED_POINTS, $definition['points'])),
                'canonical_key' => $canonicalKey,
                'source' => $source,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
            return (int) $rows->firstOrFail(['points'])->points;
        });
    }

    private function dayRows(string $userId, string $habitId, string $monthKey, int $day): \Illuminate\Database\Query\Builder
    {
        return DB::table('habit_check_ins')
            ->where('user_id', $userId)
            ->where('month_key', $monthKey)
            ->where('day', $day)
            ->whereRaw('LOWER(habit_id) = LOWER(?)', [$habitId]);
    }

    public function remove(string $userId, string $habitId, string $monthKey, int $day): void
    {
        $this->dayRows($userId, $habitId, $monthKey, $day)->delete();
    }

    public function clearMonth(string $userId, string $monthKey): int
    {
        return DB::table('habit_check_ins')
            ->where('user_id', $userId)
            ->where('month_key', $monthKey)
            ->delete();
    }

    /** @return array{id: string, points: int}|null */
    private function ownedDefinition(string $userId, string $habitId): ?array
    {
        if ($userId === '' || $habitId === '') {
            return null;
        }

        if (Schema::hasTable('user_settings')) {
            $settings = DB::table('user_settings')->where('user_id', $userId)->lockForUpdate()->first();
            $fromSettings = $this->definitionFromList($settings->custom_habits ?? null, $habitId);
            $habits = $this->decodeList($settings->custom_habits ?? null);
            $review = $this->decodeList($settings->weekly_reviews ?? null);
            if ($fromSettings !== null || $habits !== [] || ($review['listSaved'] ?? false) === true) {
                return $fromSettings;
            }
        }

        if (Schema::hasTable('user_protocols')) {
            $protocols = DB::table('user_protocols')->where('user_id', $userId)->lockForUpdate()->get(['habits']);
            foreach ($protocols as $protocol) {
                $fromHabits = $this->definitionFromList($protocol->habits ?? null, $habitId);
                if ($fromHabits !== null) {
                    return $fromHabits;
                }
            }
        }

        if (Schema::hasTable('habits')) {
            $row = DB::table('habits')
                ->where('user_id', $userId)
                ->whereRaw('LOWER(id) = LOWER(?)', [$habitId])
                ->lockForUpdate()->first(['id', 'points_per_check_in']);
            if ($row !== null && isset($row->points_per_check_in)) {
                return ['id' => (string) $row->id, 'points' => (int) $row->points_per_check_in];
            }
        }

        return null;
    }

    private function decodeList(mixed $value): array
    {
        $value = is_string($value) ? json_decode($value, true) : $value;
        return is_array($value) ? $value : [];
    }

    /** @return array{id: string, points: int}|null */
    private function definitionFromList(mixed $value, string $habitId): ?array
    {
        foreach ($this->decodeList($value) as $item) {
            if (is_string($item) && $this->sameId($item, $habitId)) {
                return ['id' => $item, 'points' => self::DEFAULT_POINTS];
            }
            if (!is_array($item)) {
                continue;
            }
            $id = (string) ($item['id'] ?? $item['habit_id'] ?? '');
            if ($this->sameId($id, $habitId)) {
                return ['id' => $id, 'points' => (int) ($item['points'] ?? $item['points_per_check_in'] ?? self::DEFAULT_POINTS)];
            }
        }
        return null;
    }

    private function sameId(string $left, string $right): bool
    {
        return $left !== '' && strtolower($left) === strtolower($right);
    }
}
