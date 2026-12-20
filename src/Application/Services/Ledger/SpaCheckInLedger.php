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
        $result = $this->recordDetailed(
            $userId,
            $habitId,
            $monthKey,
            $day,
            $completedOn,
            $habitName,
            $canonicalKey,
            $source,
        );

        return $result['points'] ?? null;
    }

    /**
     * Records a new check-in or updates an existing same-day quantitative/floor entry.
     * Passing null for both $progressValue and $completionTier preserves existing kept rows verbatim.
     *
     * @return array{
     *   points: int,
     *   completion_tier: string,
     *   progress_value: float|null,
     *   target_value: float|null,
     *   unit: string|null
     * }|null
     */
    public function recordDetailed(
        string $userId,
        string $habitId,
        string $monthKey,
        int $day,
        string $completedOn,
        string $habitName = '',
        ?string $canonicalKey = null,
        string $source = 'web',
        ?float $progressValue = null,
        ?string $completionTier = null,
    ): ?array {
        $requestedTier = in_array($completionTier, ['partial', 'floor', 'full'], true) ? $completionTier : null;
        $hasProgressColumns = Schema::hasTable('habit_check_ins')
            && Schema::hasColumn('habit_check_ins', 'completion_tier');

        return DB::transaction(function () use (
            $userId,
            $habitId,
            $monthKey,
            $day,
            $completedOn,
            $habitName,
            $canonicalKey,
            $source,
            $progressValue,
            $requestedTier,
            $hasProgressColumns,
        ): ?array {
            $rows = $this->dayRows($userId, $habitId, $monthKey, $day);
            $select = $hasProgressColumns
                ? ['id', 'points', 'progress_value', 'target_value', 'unit', 'completion_tier']
                : ['id', 'points'];
            $existing = $rows->first($select);

            if ($existing !== null && $progressValue === null && $requestedTier === null) {
                $existingTier = $hasProgressColumns && is_string($existing->completion_tier ?? null)
                    ? $existing->completion_tier
                    : 'full';
                if ($existingTier !== 'partial') {
                    return $this->formatRecordResult($existing, $hasProgressColumns);
                }
            }

            $definition = $this->ownedDefinition($userId, $habitId);
            if ($definition === null) {
                if ($existing !== null) {
                    return $this->formatRecordResult($existing, $hasProgressColumns);
                }

                return null;
            }

            $resolved = $this->resolveCheckInValues($definition, $progressValue, $requestedTier);

            if ($existing === null) {
                $insert = [
                    'id' => (string) Str::uuid(),
                    'user_id' => $userId,
                    'habit_id' => $definition['id'],
                    'habit_name' => $habitName,
                    'month_key' => $monthKey,
                    'day' => $day,
                    'completed_on' => $completedOn,
                    'points' => $resolved['points'],
                    'canonical_key' => $canonicalKey,
                    'source' => $source,
                    'created_at' => now(),
                    'updated_at' => now(),
                ];
                if ($hasProgressColumns) {
                    $insert['progress_value'] = $resolved['progress_value'];
                    $insert['target_value'] = $resolved['target_value'];
                    $insert['unit'] = $resolved['unit'];
                    $insert['completion_tier'] = $resolved['completion_tier'];
                }
                DB::table('habit_check_ins')->insertOrIgnore($insert);
                $stored = $rows->first($select);
                if ($stored === null) {
                    return null;
                }

                return $this->formatRecordResult($stored, $hasProgressColumns);
            }

            $update = [
                'points' => $resolved['points'],
                'updated_at' => now(),
            ];
            if ($hasProgressColumns) {
                $update['progress_value'] = $resolved['progress_value'];
                $update['target_value'] = $resolved['target_value'];
                $update['unit'] = $resolved['unit'];
                $update['completion_tier'] = $resolved['completion_tier'];
            }
            DB::table('habit_check_ins')->where('id', (string) $existing->id)->update($update);

            return $resolved;
        });
    }

    /**
     * @param array{
     *   id: string,
     *   points: int,
     *   tracking_mode: string,
     *   target_value: float|null,
     *   unit: string|null,
     *   floor_value: float|null,
     *   floor_points: int|null,
     *   has_floor: bool
     * } $definition
     * @return array{points: int, completion_tier: string, progress_value: float|null, target_value: float|null, unit: string|null}
     */
    private function resolveCheckInValues(array $definition, ?float $progressValue, ?string $requestedTier): array
    {
        $fullPoints = max(self::DEFAULT_POINTS, min(self::MAX_STORED_POINTS, $definition['points']));
        $defaultFloorPoints = $fullPoints <= 1 ? 1 : max(1, (int) ceil($fullPoints / 2));
        $floorPoints = $definition['floor_points'] !== null
            ? max(1, min($fullPoints, $definition['floor_points']))
            : $defaultFloorPoints;

        $isQuant = in_array($definition['tracking_mode'], ['count', 'duration'], true) && $definition['target_value'] !== null;
        $target = $isQuant ? $definition['target_value'] : null;
        $unit = $isQuant ? $definition['unit'] : null;
        $floorValue = $isQuant ? $definition['floor_value'] : null;
        $hasFloor = $definition['has_floor'];

        if (!$isQuant) {
            if ($requestedTier === 'floor' && $hasFloor) {
                return [
                    'points' => $floorPoints,
                    'completion_tier' => 'floor',
                    'progress_value' => null,
                    'target_value' => null,
                    'unit' => null,
                ];
            }

            return [
                'points' => $fullPoints,
                'completion_tier' => 'full',
                'progress_value' => null,
                'target_value' => null,
                'unit' => null,
            ];
        }

        if ($progressValue !== null) {
            $val = max(0.0, min(999999.0, round($progressValue, 2)));
            if ($val >= $target) {
                return [
                    'points' => $fullPoints,
                    'completion_tier' => 'full',
                    'progress_value' => $val,
                    'target_value' => $target,
                    'unit' => $unit,
                ];
            }
            if ($hasFloor && ($requestedTier === 'floor' || ($floorValue !== null && $val >= $floorValue))) {
                return [
                    'points' => $floorPoints,
                    'completion_tier' => 'floor',
                    'progress_value' => $val,
                    'target_value' => $target,
                    'unit' => $unit,
                ];
            }

            return [
                'points' => 0,
                'completion_tier' => 'partial',
                'progress_value' => $val,
                'target_value' => $target,
                'unit' => $unit,
            ];
        }

        if ($requestedTier === 'floor' && $hasFloor) {
            return [
                'points' => $floorPoints,
                'completion_tier' => 'floor',
                'progress_value' => $floorValue,
                'target_value' => $target,
                'unit' => $unit,
            ];
        }

        if ($requestedTier === 'partial') {
            return [
                'points' => 0,
                'completion_tier' => 'partial',
                'progress_value' => 0.0,
                'target_value' => $target,
                'unit' => $unit,
            ];
        }

        return [
            'points' => $fullPoints,
            'completion_tier' => 'full',
            'progress_value' => $target,
            'target_value' => $target,
            'unit' => $unit,
        ];
    }

    /**
     * @return array{points: int, completion_tier: string, progress_value: float|null, target_value: float|null, unit: string|null}
     */
    private function formatRecordResult(object $row, bool $hasProgressColumns): array
    {
        return [
            'points' => (int) ($row->points ?? 0),
            'completion_tier' => $hasProgressColumns && is_string($row->completion_tier ?? null) && $row->completion_tier !== ''
                ? $row->completion_tier
                : 'full',
            'progress_value' => $hasProgressColumns && isset($row->progress_value) ? (float) $row->progress_value : null,
            'target_value' => $hasProgressColumns && isset($row->target_value) ? (float) $row->target_value : null,
            'unit' => $hasProgressColumns && is_string($row->unit ?? null) ? $row->unit : null,
        ];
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

    /**
     * @return array{
     *   id: string,
     *   points: int,
     *   tracking_mode: string,
     *   target_value: float|null,
     *   unit: string|null,
     *   floor_value: float|null,
     *   floor_points: int|null,
     *   has_floor: bool
     * }|null
     */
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
                return [
                    'id' => (string) $row->id,
                    'points' => (int) $row->points_per_check_in,
                    'tracking_mode' => 'binary',
                    'target_value' => null,
                    'unit' => null,
                    'floor_value' => null,
                    'floor_points' => null,
                    'has_floor' => false,
                ];
            }
        }

        return null;
    }

    private function decodeList(mixed $value): array
    {
        $value = is_string($value) ? json_decode($value, true) : $value;
        return is_array($value) ? $value : [];
    }

    /**
     * @return array{
     *   id: string,
     *   points: int,
     *   tracking_mode: string,
     *   target_value: float|null,
     *   unit: string|null,
     *   floor_value: float|null,
     *   floor_points: int|null,
     *   has_floor: bool
     * }|null
     */
    private function definitionFromList(mixed $value, string $habitId): ?array
    {
        foreach ($this->decodeList($value) as $item) {
            if (is_string($item) && $this->sameId($item, $habitId)) {
                return [
                    'id' => $item,
                    'points' => self::DEFAULT_POINTS,
                    'tracking_mode' => 'binary',
                    'target_value' => null,
                    'unit' => null,
                    'floor_value' => null,
                    'floor_points' => null,
                    'has_floor' => false,
                ];
            }
            if (!is_array($item)) {
                continue;
            }
            $id = (string) ($item['id'] ?? $item['habit_id'] ?? '');
            if ($this->sameId($id, $habitId)) {
                $rawMode = strtolower(trim((string) ($item['trackingMode'] ?? 'binary')));
                $mode = in_array($rawMode, ['count', 'duration'], true) ? $rawMode : 'binary';
                $targetValue = $mode !== 'binary' && is_numeric($item['targetValue'] ?? null) && (float) $item['targetValue'] > 0
                    ? round((float) $item['targetValue'], 2)
                    : null;
                $unit = $mode !== 'binary'
                    ? mb_substr(trim((string) ($item['unit'] ?? ($mode === 'duration' ? 'min' : 'times'))), 0, 32)
                    : null;
                $floorValue = $mode !== 'binary' && is_numeric($item['floorValue'] ?? null) && (float) $item['floorValue'] > 0
                    ? round((float) $item['floorValue'], 2)
                    : null;
                $floorPoints = is_numeric($item['floorPoints'] ?? null) && (int) $item['floorPoints'] >= 1
                    ? (int) $item['floorPoints']
                    : null;
                $floorLabel = trim((string) ($item['floorLabel'] ?? ''));
                $hasFloor = $floorLabel !== '' || $floorValue !== null || $floorPoints !== null;

                return [
                    'id' => $id,
                    'points' => (int) ($item['points'] ?? $item['points_per_check_in'] ?? self::DEFAULT_POINTS),
                    'tracking_mode' => $targetValue !== null ? $mode : 'binary',
                    'target_value' => $targetValue,
                    'unit' => $unit,
                    'floor_value' => $floorValue,
                    'floor_points' => $floorPoints,
                    'has_floor' => $hasFloor,
                ];
            }
        }
        return null;
    }

    private function sameId(string $left, string $right): bool
    {
        return $left !== '' && strtolower($left) === strtolower($right);
    }
}
