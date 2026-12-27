<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Services\Review\HabitScheduleHistory;

use App\Services\Auth\LocalAuthService;
use App\Services\Auth\PasskeyService;
use App\Services\Ledger\SpaCheckInLedger;
use App\Services\Product\AppearancePreferences;
use App\Services\Product\PartnerDay;
use App\Support\BrowserRefreshCookie;
use App\Support\CurrentUserResolver;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

final class HabitLedgerApiController
{
    public function __construct(
        private readonly SpaCheckInLedger $checkIns,
        private readonly LocalAuthService $auth,
        private readonly PasskeyService $passkeys,
    ) {
    }

    /**
     * Get check-ins for the signed-in user (optionally filtered by month).
     */
    public function getCheckIns(Request $request): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        $query = DB::table('habit_check_ins')->where('user_id', $userId);

        if ($request->has('month_key') && $request->input('month_key') !== '') {
            $query->where('month_key', (string) $request->input('month_key'));
        }

        $records = $query->orderBy('day', 'asc')->get();

        return response()->json($records);
    }

    /**
     * Record/upsert a habit check-in for the signed-in user.
     */
    public function recordCheckIn(Request $request): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        $habitId = (string) $request->input('habit_id');
        $monthKey = (string) $request->input('month_key');
        $day = (int) $request->input('day');

        if ($habitId === '' || $monthKey === '' || $day < 1 || $day > 31) {
            return response()->json(['error' => 'Invalid check-in payload'], 400);
        }

        $completedOn = (string) ($request->input('completed_on') ?: sprintf('%s-%02d', $monthKey, $day));
        if ($completedOn !== sprintf('%s-%02d', $monthKey, $day)
            || !preg_match('/^(\d{4})-(\d{2})$/D', $monthKey, $parts)
            || !checkdate((int) $parts[2], $day, (int) $parts[1])) {
            return response()->json(['error' => 'Invalid check-in date'], 400);
        }
        $habitName = (string) $request->input('habit_name', '');
        $canonicalKey = $request->input('canonical_key');
        $source = (string) $request->input('source', 'web');
        $rawProgress = $request->input('progress_value');
        $progressValue = null;
        if ($rawProgress !== null && $rawProgress !== '') {
            if (!is_numeric($rawProgress) || (float) $rawProgress < 0 || (float) $rawProgress > 999999) {
                return response()->json(['error' => 'Invalid progress value'], 400);
            }
            $progressValue = (float) $rawProgress;
        }
        $rawTier = $request->input('completion_tier');
        $completionTier = null;
        if ($rawTier !== null && $rawTier !== '') {
            if (!is_string($rawTier) || !in_array($rawTier, ['partial', 'floor', 'full'], true)) {
                return response()->json(['error' => 'Invalid completion tier'], 400);
            }
            $completionTier = $rawTier;
        }

        $recorded = $this->checkIns->recordDetailed(
            $userId,
            $habitId,
            $monthKey,
            $day,
            $completedOn,
            $habitName,
            is_string($canonicalKey) ? $canonicalKey : null,
            $source,
            $progressValue,
            $completionTier,
        );
        if ($recorded === null) {
            return response()->json(['error' => 'Unknown habit'], 422);
        }

        return response()->json([
            'success' => true,
            'points' => $recorded['points'],
            'completion_tier' => $recorded['completion_tier'],
            'progress_value' => $recorded['progress_value'],
            'target_value' => $recorded['target_value'],
            'unit' => $recorded['unit'],
        ]);
    }

    /**
     * Remove a habit check-in owned by the signed-in user.
     */
    public function removeCheckIn(Request $request): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        $habitId = (string) $request->input('habit_id');
        $monthKey = (string) $request->input('month_key');
        $day = (int) $request->input('day');

        if ($habitId === '' || $monthKey === '' || $day < 1) {
            return response()->json(['error' => 'Invalid check-in removal payload'], 400);
        }

        $this->checkIns->remove($userId, $habitId, $monthKey, $day);

        return response()->json(['success' => true]);
    }

    /**
     * Get user settings.
     */
    public function getUserSettings(Request $request): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        $record = DB::table('user_settings')->where('user_id', $userId)->first();
        if (!$record) {
            return JsonResponse::fromJsonString('null');
        }

        $data = (array) $record;
        foreach (['progressive_settings', 'custom_habits', 'rewards', 'reward_ledger', 'weekly_reviews', 'enhanced_state', 'habit_schedule_history', 'reminder_preferences', 'appearance_preferences'] as $jsonCol) {
            if (isset($data[$jsonCol]) && is_string($data[$jsonCol])) {
                $data[$jsonCol] = json_decode($data[$jsonCol], true);
            }
        }

        return response()->json($data);
    }

    public function saveTimeZone(Request $request): JsonResponse
    {
        $owner = $this->actor($request);
        if ($owner instanceof JsonResponse) {
            return $owner;
        }
        $zone = $request->input('time_zone');
        if (!is_string($zone) || !in_array($zone, \DateTimeZone::listIdentifiers(\DateTimeZone::ALL_WITH_BC), true)) {
            return response()->json(['error' => 'Invalid time zone'], 422);
        }
        // Keep the checklist's optimistic concurrency token independent of zone reports.
        DB::table('user_settings')->upsert([
            'user_id' => $owner, 'time_zone' => $zone, 'created_at' => now(),
        ], ['user_id'], ['time_zone']);

        return response()->json(['success' => true]);
    }

    public function getAppearancePreferences(Request $request): JsonResponse
    {
        $owner = $this->actor($request);
        if ($owner instanceof JsonResponse) {
            return $owner;
        }
        $raw = null;
        if (Schema::hasTable('user_settings') && Schema::hasColumn('user_settings', 'appearance_preferences')) {
            $raw = DB::table('user_settings')->where('user_id', $owner)->value('appearance_preferences');
        }

        return response()->json([
            'configured' => $raw !== null,
            'preferences' => AppearancePreferences::normalize($raw),
        ]);
    }

    public function saveAppearancePreferences(Request $request): JsonResponse
    {
        $owner = $this->actor($request);
        if ($owner instanceof JsonResponse) {
            return $owner;
        }
        $validated = $request->validate([
            'themeMode' => ['sometimes', 'string', 'in:light,dark,system'],
            'highContrast' => ['sometimes', 'boolean'],
            'textSize' => ['sometimes', 'string', 'in:md,lg,xl'],
            'weekStart' => ['sometimes', 'string', 'in:mon,sun'],
        ]);

        if (!Schema::hasTable('user_settings') || !Schema::hasColumn('user_settings', 'appearance_preferences')) {
            return response()->json(['error' => 'Appearance preferences storage unavailable'], 503);
        }

        $existing = DB::table('user_settings')->where('user_id', $owner)->value('appearance_preferences');
        $merged = array_merge(AppearancePreferences::normalize($existing), $validated);
        $normalized = AppearancePreferences::normalize($merged);
        $encoded = json_encode($normalized, JSON_THROW_ON_ERROR);

        // Keep custom_habits optimistic concurrency token (updated_at) independent of appearance prefs.
        DB::table('user_settings')->upsert([
            'user_id' => $owner,
            'appearance_preferences' => $encoded,
            'created_at' => now(),
        ], ['user_id'], ['appearance_preferences']);

        return response()->json([
            'success' => true,
            'preferences' => $normalized,
        ]);
    }

    /**
     * Save the habit definition and the personal Sunday review.
     * Omitted columns stay as they are. updated_at also serves as the write version.
     */
    public function saveUserSettings(Request $request): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        $writesHabits = $request->exists('custom_habits');
        $writesReviews = $request->exists('weekly_reviews');
        if ($writesHabits && !is_array($request->input('custom_habits'))) {
            return response()->json(['error' => 'custom_habits must be a list'], 422);
        }
        if ($writesReviews && !is_array($request->input('weekly_reviews'))) {
            return response()->json(['error' => 'weekly_reviews must be an object'], 422);
        }

        $existing = DB::table('user_settings')->where('user_id', $userId)->first();
        if (!$writesHabits && !$writesReviews) {
            return response()->json([
                'success' => true,
                'updated_at' => $existing->updated_at ?? null,
            ]);
        }

        $incomingHabits = $writesHabits ? $this->habitDefinitions($request->input('custom_habits')) : null;
        $incomingReview = $writesReviews ? $this->personalReviewDocument($request->input('weekly_reviews')) : null;
        $deliberate = is_array($incomingReview) && ($incomingReview['listSaved'] ?? false) === true;

        // An unmarked empty list is the old wiped row, not a deliberate blank checklist.
        if ($writesHabits && $incomingHabits === [] && !$deliberate) {
            $writesHabits = false;
        }
        if ($writesReviews && $this->reviewIsUnmarkedBlank($incomingReview)) {
            $writesReviews = false;
        }
        if (!$writesHabits && !$writesReviews) {
            return response()->json([
                'success' => true,
                'updated_at' => $existing->updated_at ?? null,
            ]);
        }

        if ($writesReviews) {
            $incomingReview['listSaved'] = true;
            if (($incomingReview['reflections'] ?? []) === []) {
                $incomingReview['reflections'] = new \stdClass();
            }
        }

        $expected = $request->exists('expected_updated_at') ? $request->input('expected_updated_at') : null;
        if (!$this->updatedAtMatches($existing->updated_at ?? null, $expected)) {
            Log::warning('Dropped settings retry because updated_at moved');

            return $this->settingsConflict($existing);
        }

        $version = $this->nextSettingsVersion($existing->updated_at ?? null);
        $history = HabitScheduleHistory::read($existing);
        $update = ['updated_at' => $version];
        if ($writesHabits) {
            $update['custom_habits'] = json_encode(array_values($incomingHabits), JSON_UNESCAPED_UNICODE);
            $history = HabitScheduleHistory::record($existing, $incomingHabits);
            $update['habit_schedule_history'] = json_encode($history, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
        }
        if ($writesReviews) {
            $update['weekly_reviews'] = json_encode($incomingReview, JSON_UNESCAPED_UNICODE);
        }

        if ($existing === null) {
            $update['user_id'] = $userId;
            $update['created_at'] = $update['updated_at'];
            try {
                DB::table('user_settings')->insert($update);
            } catch (\Throwable $e) {
                $current = DB::table('user_settings')->where('user_id', $userId)->first();
                if ($current === null) {
                    throw $e;
                }
                Log::warning('Dropped settings retry because updated_at moved');

                return $this->settingsConflict($current);
            }
        } else {
            $query = DB::table('user_settings')->where('user_id', $userId);
            if ($existing->updated_at === null) {
                $query->whereNull('updated_at');
            } else {
                $query->where('updated_at', $existing->updated_at);
            }
            $wrote = $query->update($update);
            if ($wrote !== 1) {
                $current = DB::table('user_settings')->where('user_id', $userId)->first();
                Log::warning('Dropped settings retry because updated_at moved');

                return $this->settingsConflict($current);
            }
        }

        if ($writesHabits && Schema::hasTable('user_focus_goals')) {
            $activeHabitIds = array_values(array_filter(array_map(
                static fn (array $h): string => ($h['archived'] ?? false) === true ? '' : trim((string) ($h['id'] ?? '')),
                $incomingHabits ?? [],
            )));
            $focusRow = DB::table('user_focus_goals')
                ->where('user_id', $userId)
                ->where('status', 'active')
                ->first();
            if ($focusRow !== null) {
                $linked = json_decode((string) ($focusRow->linked_habit_ids ?? '[]'), true);
                if (is_array($linked)) {
                    $pruned = array_values(array_intersect($linked, $activeHabitIds));
                    if ($pruned !== array_values($linked)) {
                        DB::table('user_focus_goals')
                            ->where('id', $focusRow->id)
                            ->update([
                                'linked_habit_ids' => json_encode($pruned, JSON_UNESCAPED_UNICODE),
                                'updated_at' => now()->utc(),
                            ]);
                    }
                }
            }
        }

        return response()->json([
            'success' => true,
            'updated_at' => $version,
            'habit_schedule_history' => $history,
        ]);
    }

    /**
     * Import this phone's guest definitions and missing kept days once.
     * A saved account list is left unchanged. Existing check-in points stay put.
     */
    public function importGuest(Request $request): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        if ($request->exists('custom_habits') && !is_array($request->input('custom_habits'))) {
            return response()->json(['error' => 'custom_habits must be a list'], 422);
        }
        if ($request->exists('weekly_reviews') && !is_array($request->input('weekly_reviews'))) {
            return response()->json(['error' => 'weekly_reviews must be an object'], 422);
        }

        $keptDays = $this->guestKeptDays($request->input('kept_days'));
        $result = ['kind' => 'skipped', 'updated_at' => null, 'row' => null];

        DB::transaction(function () use ($request, $userId, $keptDays, &$result): void {
            $existing = DB::table('user_settings')->where('user_id', $userId)->first();
            $storedReview = $this->decodeStoredReview($existing);
            if (($storedReview['listSaved'] ?? false) === true) {
                $result = [
                    'kind' => 'skipped',
                    'updated_at' => $existing->updated_at ?? null,
                    'row' => null,
                ];

                return;
            }

            $writesHabits = $request->exists('custom_habits');
            $writesReviews = $request->exists('weekly_reviews');
            $incomingHabits = $writesHabits ? $this->habitDefinitions($request->input('custom_habits')) : null;
            $incomingReview = $writesReviews ? $this->personalReviewDocument($request->input('weekly_reviews')) : null;
            $deliberate = is_array($incomingReview) && ($incomingReview['listSaved'] ?? false) === true;
            if ($writesHabits && $incomingHabits === [] && !$deliberate) {
                $writesHabits = false;
            }
            if ($writesReviews && $this->reviewIsUnmarkedBlank($incomingReview)) {
                $writesReviews = false;
            }
            if (!$writesHabits && !$writesReviews) {
                $result = [
                    'kind' => 'skipped',
                    'updated_at' => $existing->updated_at ?? null,
                    'row' => null,
                ];

                return;
            }
            if ($writesReviews) {
                $incomingReview['listSaved'] = true;
                if (($incomingReview['reflections'] ?? []) === []) {
                    $incomingReview['reflections'] = new \stdClass();
                }
            }

            $expected = $request->exists('expected_updated_at') ? $request->input('expected_updated_at') : null;
            if (!$this->updatedAtMatches($existing->updated_at ?? null, $expected)) {
                if ($existing === null) {
                    Log::warning('Dropped guest import because there was no settings row');
                } else {
                    Log::warning('Dropped guest import because updated_at moved');
                }
                $result = ['kind' => 'conflict', 'updated_at' => null, 'row' => $existing];

                return;
            }

            $version = $this->nextSettingsVersion($existing->updated_at ?? null);
            $update = ['updated_at' => $version];
            if ($writesHabits) {
                $update['custom_habits'] = json_encode(array_values($incomingHabits), JSON_UNESCAPED_UNICODE);
                $history = HabitScheduleHistory::record($existing, $incomingHabits);
                $update['habit_schedule_history'] = json_encode($history, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
            }
            if ($writesReviews) {
                $update['weekly_reviews'] = json_encode($incomingReview, JSON_UNESCAPED_UNICODE);
            }

            if ($existing === null) {
                $update['user_id'] = $userId;
                $update['created_at'] = $update['updated_at'];
                try {
                    DB::table('user_settings')->insert($update);
                } catch (\Throwable $e) {
                    $current = DB::table('user_settings')->where('user_id', $userId)->first();
                    if ($current === null) {
                        throw $e;
                    }
                    Log::warning('Dropped guest import because updated_at moved');
                    $result = ['kind' => 'conflict', 'updated_at' => null, 'row' => $current];

                    return;
                }
            } else {
                $query = DB::table('user_settings')->where('user_id', $userId);
                if ($existing->updated_at === null) {
                    $query->whereNull('updated_at');
                } else {
                    $query->where('updated_at', $existing->updated_at);
                }
                $wrote = $query->update($update);
                if ($wrote !== 1) {
                    $current = DB::table('user_settings')->where('user_id', $userId)->first();
                    Log::warning('Dropped guest import because updated_at moved');
                    $result = ['kind' => 'conflict', 'updated_at' => null, 'row' => $current];

                    return;
                }
            }

            foreach ($keptDays as $day) {
                $recorded = $this->checkIns->record(
                    $userId,
                    $day['habit_id'],
                    $day['month_key'],
                    $day['day'],
                    $day['completed_on'],
                    $this->habitNameFromList($incomingHabits, $day['habit_id']),
                    source: 'guest-import',
                );
                if ($recorded === null) {
                    abort(response()->json(['error' => 'Unknown habit'], 422));
                }
            }

            $result = [
                'kind' => 'imported',
                'updated_at' => $version,
                'row' => null,
            ];
        });

        if ($result['kind'] === 'conflict') {
            return $this->settingsConflict($result['row'] ?? null);
        }
        if ($result['kind'] !== 'imported') {
            return response()->json([
                'success' => true,
                'imported' => false,
                'reason' => 'list-saved',
                'updated_at' => $result['updated_at'] ?? null,
            ]);
        }

        return response()->json([
            'success' => true,
            'imported' => true,
            'updated_at' => $result['updated_at'] ?? null,
        ]);
    }

    /**
     * Get user custom protocols.
     */
    public function getUserProtocols(Request $request): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        $protocols = DB::table('user_protocols')
            ->where('user_id', $userId)
            ->orderBy('created_at', 'desc')
            ->get();

        $result = [];
        foreach ($protocols as $p) {
            $row = (array) $p;
            if (isset($row['slots']) && is_string($row['slots'])) {
                $row['slots'] = json_decode($row['slots'], true);
            }
            if (isset($row['habits']) && is_string($row['habits'])) {
                $row['habits'] = json_decode($row['habits'], true);
            }
            $result[] = $row;
        }

        return response()->json($result);
    }

    /**
     * Save/upsert a protocol owned by the signed-in user.
     * An id that already belongs to someone else is rejected.
     */
    public function saveUserProtocol(Request $request): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        $id = trim((string) $request->input('id', ''));
        $existingRow = null;
        if ($id === '' || (DB::connection()->getDriverName() === 'pgsql' && !Str::isUuid($id))) {
            $id = (string) Str::uuid();
        } else {
            $existingRow = DB::table('user_protocols')->where('id', $id)->first();
            if ($existingRow !== null && (string) $existingRow->user_id !== $userId) {
                return response()->json(['error' => 'Forbidden'], 403);
            }
        }
        $now = now();
        $row = [
            'id' => $id,
            'user_id' => $userId,
            'updated_at' => $now,
            'created_at' => $existingRow->created_at ?? $now,
        ];
        $update = ['updated_at'];
        $textDefaults = [
            'name' => 'Custom Protocol',
            'archetype' => 'custom',
            'description' => null,
            'wake_time' => '05:00',
            'sleep_time' => '22:00',
            'work_start' => '08:30',
            'work_end' => '18:30',
        ];
        foreach ($textDefaults as $field => $default) {
            if ($request->exists($field) || $existingRow === null) {
                $row[$field] = $request->exists($field) ? $request->input($field) : $default;
                if ($existingRow !== null) {
                    $update[] = $field;
                }
            } else {
                $row[$field] = $existingRow->{$field} ?? $default;
            }
        }
        if ($request->exists('is_active') || $existingRow === null) {
            $row['is_active'] = (bool) $request->input('is_active', true);
            if ($existingRow !== null) {
                $update[] = 'is_active';
            }
        } else {
            $row['is_active'] = (bool) ($existingRow->is_active ?? true);
        }
        if ($request->exists('slots')) {
            $slots = $request->input('slots');
            $row['slots'] = json_encode(is_array($slots) ? $slots : []);
            if ($existingRow !== null) {
                $update[] = 'slots';
            }
        } else {
            $row['slots'] = $existingRow === null
                ? json_encode([])
                : (is_string($existingRow->slots ?? null) ? $existingRow->slots : json_encode($existingRow->slots ?? []));
        }
        if ($request->exists('habits')) {
            $habits = $request->input('habits');
            $row['habits'] = json_encode(is_array($habits) ? $habits : []);
            if ($existingRow !== null) {
                $update[] = 'habits';
            }
        } else {
            $row['habits'] = $existingRow === null
                ? json_encode([])
                : (is_string($existingRow->habits ?? null) ? $existingRow->habits : json_encode($existingRow->habits ?? []));
        }
        if ($existingRow === null) {
            $update = array_values(array_diff(array_keys($row), ['id', 'created_at', 'user_id']));
        }

        DB::table('user_protocols')->upsert([$row], ['id'], $update);

        return response()->json(['success' => true, 'id' => $id]);
    }

    /**
     * Delete a protocol only when it belongs to the signed-in user.
     */
    public function deleteUserProtocol(Request $request, string $id): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        if (DB::connection()->getDriverName() === 'pgsql' && !Str::isUuid($id)) {
            return response()->json(['error' => 'Not found'], 404);
        }

        $existing = DB::table('user_protocols')->where('id', $id)->first();
        if ($existing === null) {
            return response()->json(['error' => 'Not found'], 404);
        }
        if ((string) $existing->user_id !== $userId) {
            return response()->json(['error' => 'Forbidden'], 403);
        }

        DB::table('user_protocols')->where('id', $id)->where('user_id', $userId)->delete();

        return response()->json(['success' => true]);
    }

    /**
     * Get user biomarkers.
     */
    public function getUserBiomarkers(Request $request): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        $query = DB::table('user_biomarkers')->where('user_id', $userId);
        if ($request->boolean('latest')) {
            $latest = $query->orderBy('log_date', 'desc')->first();

            return response()->json($latest);
        }

        return response()->json($query->orderBy('log_date', 'desc')->limit(30)->get());
    }

    /**
     * Save a biomarker for the signed-in user.
     * A client id that belongs to someone else is rejected.
     */
    public function saveUserBiomarker(Request $request): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        $logDate = (string) $request->input('log_date');
        if ($logDate === '') {
            return response()->json(['error' => 'user_id and log_date required'], 400);
        }

        $requestedId = trim((string) $request->input('id', ''));
        if ($requestedId !== '') {
            $existing = DB::table('user_biomarkers')->where('id', $requestedId)->first();
            if ($existing !== null && (string) $existing->user_id !== $userId) {
                return response()->json(['error' => 'Forbidden'], 403);
            }
        }

        DB::table('user_biomarkers')->upsert([
            'id' => (string) Str::uuid(),
            'user_id' => $userId,
            'log_date' => $logDate,
            'stiffness_minutes' => (int) $request->input('stiffness_minutes', 0),
            'hydration_ml' => (int) $request->input('hydration_ml', 0),
            'energy_level' => $request->input('energy_level'),
            'sleep_hours' => $request->input('sleep_hours', 0),
            'notes' => $request->input('notes'),
            'updated_at' => now(),
            'created_at' => now(),
        ], ['user_id', 'log_date'], [
            'stiffness_minutes', 'hydration_ml', 'energy_level', 'sleep_hours', 'notes', 'updated_at',
        ]);

        return response()->json(['success' => true]);
    }

    /**
     * Get partner connections where the signed-in user is a party.
     */
    public function getPartnerConnections(Request $request): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        $hasExpiresAt = Schema::hasColumn('partner_connections', 'expires_at');
        $records = DB::table('partner_connections')
            ->where(function ($query) use ($userId): void {
                $query->where('user_id', $userId)
                    ->orWhere('partner_user_id', $userId);
            })
            ->get()
            ->map(static function (object $row) use ($hasExpiresAt): object {
                $status = strtolower((string) ($row->status ?? ''));
                if ($status === 'pending') {
                    $expiresRaw = $hasExpiresAt ? ($row->expires_at ?? null) : null;
                    $expiry = $expiresRaw
                        ? \Illuminate\Support\Carbon::parse((string) $expiresRaw, 'UTC')
                        : \Illuminate\Support\Carbon::parse((string) ($row->updated_at ?? $row->created_at ?? now()), 'UTC')->addDays(7);
                    $row->expires_at = $expiry->toIso8601ZuluString();
                    $row->is_expired = $expiry->isPast();
                } else {
                    $row->is_expired = false;
                }

                return $row;
            });

        return response()->json($records);
    }

    /**
     * Save a partner connection without adopting another user's row.
     */
    public function savePartnerConnection(Request $request): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        $inviteCode = (string) $request->input('invite_code');
        if ($inviteCode === '') {
            return response()->json(['error' => 'invite_code required'], 400);
        }

        $requestedId = trim((string) $request->input('id', ''));
        if ($requestedId !== '') {
            $byId = DB::table('partner_connections')->where('id', $requestedId)->first();
            if ($byId !== null && !$this->userIsParty($byId, $userId)) {
                return response()->json(['error' => 'Forbidden'], 403);
            }
        }

        $existing = DB::table('partner_connections')->where('invite_code', $inviteCode)->first();
        if ($existing !== null && !$this->userIsParty($existing, $userId)) {
            return response()->json(['error' => 'Forbidden'], 403);
        }

        // Callers may refresh their own invite. They cannot attach another person
        // or mark the row accepted; acceptPartnerInvite is the only consent path.
        $fields = [
            'alias' => $request->input('alias'),
            'permissions' => json_encode($request->input('permissions', (object) [])),
            'updated_at' => now(),
        ];

        $hasExpiresAt = Schema::hasColumn('partner_connections', 'expires_at');
        if ($existing !== null) {
            if ($hasExpiresAt && strtolower((string) ($existing->status ?? '')) === 'pending') {
                $curExp = $existing->expires_at ?? null;
                if (!$curExp || \Illuminate\Support\Carbon::parse((string) $curExp, 'UTC')->isPast()) {
                    $fields['expires_at'] = now()->utc()->addDays(7);
                }
            }
            DB::table('partner_connections')->where('id', $existing->id)->update($fields);

            return response()->json(['success' => true]);
        }

        $insertRow = [
            'id' => (string) Str::uuid(),
            'user_id' => $userId,
            'invite_code' => $inviteCode,
            'partner_user_id' => null,
            'status' => 'pending',
            'created_at' => now(),
            ...$fields,
        ];
        if ($hasExpiresAt) {
            $insertRow['expires_at'] = now()->utc()->addDays(7);
        }
        DB::table('partner_connections')->insert($insertRow);

        return response()->json(['success' => true]);
    }

    /**
     * Today's kept / not-yet status for an accepted pairing.
     * Pending invites and strangers are refused. Habit rows are not returned.
     */
    public function getPartnerMetrics(Request $request): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        $partnerUserId = trim((string) $request->query('partner_user_id', ''));
        if (
            $partnerUserId === ''
            || $partnerUserId === $userId
            || CurrentUserResolver::isGuestSubject($partnerUserId)
        ) {
            return response()->json(['error' => 'Invalid partner metrics request'], 400);
        }

        if (!$this->partnerOwnsLink($partnerUserId, $userId)) {
            return response()->json(['error' => 'Forbidden'], 403);
        }

        return response()->json(PartnerDay::current($partnerUserId))
            ->header('Cache-Control', 'private, no-store');
    }

    /**
     * Accept another person's invite without letting the client read their check-ins.
     */
    public function acceptPartnerInvite(Request $request): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        $inviteCode = strtoupper(trim((string) $request->input('invite_code', '')));
        if ($inviteCode === '') {
            return response()->json(['error' => 'invite_code required'], 400);
        }

        return DB::transaction(function () use ($request, $inviteCode, $userId): JsonResponse {
            $existing = DB::table('partner_connections')
                ->whereRaw('upper(invite_code) = ?', [$inviteCode])
                ->lockForUpdate()->first();
            if ($existing === null) {
                return response()->json(['error' => 'Invite code was not found.'], 404);
            }
            if ((string) $existing->user_id === $userId) {
                return response()->json(['error' => 'You cannot pair with your own invite code.'], 422);
            }

            $currentPartner = trim((string) ($existing->partner_user_id ?? ''));
            $status = strtolower((string) ($existing->status ?? ''));
            if ($status === 'revoked' || str_starts_with($inviteCode, 'PAIRED-')) {
                return response()->json(['error' => 'That invitation is closed.'], 409);
            }
            if ($status === 'pending') {
                $hasExpiresAt = Schema::hasColumn('partner_connections', 'expires_at');
                $expiresRaw = $hasExpiresAt ? ($existing->expires_at ?? null) : null;
                $expiry = $expiresRaw
                    ? \Illuminate\Support\Carbon::parse((string) $expiresRaw, 'UTC')
                    : \Illuminate\Support\Carbon::parse((string) ($existing->updated_at ?? $existing->created_at ?? now()), 'UTC')->addDays(7);
                if ($expiry->isPast()) {
                    return response()->json(['error' => 'That invite code has expired. Ask your partner for a new one.'], 410);
                }
            }
            if ($currentPartner !== '' && $currentPartner !== $userId && in_array($status, ['connected', 'accepted'], true)) {
                return response()->json(['error' => 'That invite is already paired.'], 409);
            }

            $alias = trim((string) $request->input('alias', ''));
            $reciprocalCode = 'PAIRED-'.$inviteCode;
            $reciprocal = DB::table('partner_connections')->where('invite_code', $reciprocalCode)->first();
            if ($reciprocal !== null && !$this->userIsParty($reciprocal, $userId)) {
                return response()->json(['error' => 'That invite is already paired.'], 409);
            }

            DB::table('partner_connections')->where('id', $existing->id)->update([
                'partner_user_id' => $userId,
                'status' => 'connected',
                'updated_at' => now(),
            ]);

            $fields = [
                'user_id' => $userId,
                'partner_user_id' => (string) $existing->user_id,
                'status' => 'connected',
                'alias' => $alias !== '' ? $alias : 'Partner',
                'updated_at' => now(),
            ];

            if ($reciprocal === null) {
                DB::table('partner_connections')->insert([
                    'id' => (string) Str::uuid(),
                    'invite_code' => $reciprocalCode,
                    'permissions' => json_encode((object) []),
                    'created_at' => now(),
                    ...$fields,
                ]);
            } else {
                DB::table('partner_connections')->where('id', $reciprocal->id)->update($fields);
            }

            return response()->json([
                'success' => true,
                'connection' => [
                    'user_id' => $userId,
                    'partner_user_id' => (string) $existing->user_id,
                    'invite_code' => $inviteCode,
                    'status' => 'connected',
                    'alias' => $alias !== '' ? $alias : 'Partner',
                    'updated_at' => now()->toIso8601String(),
                ],
            ]);
        });
    }

    /**
     * Cancel only the caller's pending invite rows without touching any connected pair.
     */
    public function cancelPartnerInvite(Request $request): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        $updated = 0;
        if (Schema::hasTable('partner_connections')) {
            $updated = DB::table('partner_connections')
                ->where('user_id', $userId)
                ->whereRaw('lower(status) = ?', ['pending'])
                ->update([
                    'status' => 'revoked',
                    'updated_at' => now(),
                ]);
        }

        return response()->json(['success' => true, 'updated' => $updated]);
    }

    /**
     * Mark every connection where the caller is a party as revoked.
     */
    public function revokePartnerConnections(Request $request): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        $updated = 0;
        if (Schema::hasTable('partner_signals')) {
            DB::table('partner_signals')
                ->where(function ($query) use ($userId): void {
                    $query->where('sender_id', $userId)
                        ->orWhere('recipient_id', $userId);
                })
                ->delete();
        }

        if (Schema::hasTable('partner_connections')) {
            $updated = DB::table('partner_connections')
                ->where(function ($query) use ($userId): void {
                    $query->where('user_id', $userId)
                        ->orWhere('partner_user_id', $userId);
                })
                ->update([
                    'status' => 'revoked',
                    'updated_at' => now(),
                ]);
        }

        return response()->json(['success' => true, 'updated' => $updated]);
    }

    /**
     * Delete the caller's rows and auth identity atomically in the app database.
     */
    public function deleteUserAccount(Request $request): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        $sessionId = $request->attributes->get('auth_session_id');
        $familyId = is_string($sessionId) && trim($sessionId) !== '' ? trim($sessionId) : null;
        if (!$this->auth->isSessionFamilyActive($userId, $familyId)) {
            return response()->json(['error' => 'This session is no longer active.'], 401);
        }

        if (!$this->passkeys->authorizeSensitiveAction($request, $userId, $familyId)) {
            return response()->json([
                'code' => 'step_up_required',
                'error' => 'Verify with a passkey or sign in again before deleting your account.',
            ], 403);
        }

        $authDeleted = DB::transaction(function () use ($userId): bool {
            $this->deleteSpaRows($userId);
            $this->deleteDomainRows($userId);

            return $this->auth->deleteAuthUser($userId);
        });

        return BrowserRefreshCookie::forget(response()->json([
            'success' => true,
            'user_id' => $userId,
            'app_data_deleted' => true,
            'auth_user_deleted' => $authDeleted,
            'auth_user_deletion' => $authDeleted ? 'deleted' : 'not_found',
            'auth_user_deletion_reason' => '',
            'message' => $authDeleted
                ? 'App data and the account identity were deleted.'
                : 'App data was deleted.',
        ]));
    }

    /**
     * Remove one user's SPA rows. Partner rows are included only when this user is a party.
     */
    private function deleteSpaRows(string $userId): void
    {
        foreach (['user_focus_readings', 'user_focus_goals', 'focus_sessions', 'habit_check_ins', 'user_settings', 'user_protocols', 'user_biomarkers', 'user_monthly_states', 'household_days', 'user_reward_items', 'user_reward_redemptions', 'push_subscriptions', 'push_dispatches'] as $table) {
            if (Schema::hasTable($table)) {
                DB::table($table)->where('user_id', $userId)->delete();
            }
        }

        if (Schema::hasTable('partner_signals')) {
            DB::table('partner_signals')
                ->where(function ($query) use ($userId): void {
                    $query->where('sender_id', $userId)
                        ->orWhere('recipient_id', $userId);
                })
                ->delete();
        }

        if (Schema::hasTable('partner_connections')) {
            DB::table('partner_connections')
                ->where(function ($query) use ($userId): void {
                    $query->where('user_id', $userId)
                        ->orWhere('partner_user_id', $userId);
                })
                ->delete();
        }
    }

    /**
     * Download the signed-in user's SPA rows from the app database.
     */
    public function exportAccount(Request $request): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        return response()->json([
            'user_id' => $userId,
            'exported_at' => now()->toIso8601String(),
            'app' => $this->exportOwnedRows($userId),
        ]);
    }

    /**
     * @return array{habit_check_ins: array<int, mixed>, user_settings: mixed, user_protocols: array<int, mixed>, user_biomarkers: array<int, mixed>, user_monthly_states: array<int, mixed>, household_days: array<int, mixed>, user_reward_items: array<int, mixed>, user_reward_redemptions: array<int, mixed>, push_subscriptions: array<int, mixed>, passkeys: array<int, mixed>, active_sessions: array<int, mixed>}
     */
    private function exportOwnedRows(string $userId): array
    {
        $rows = static function (string $table) use ($userId): array {
            if (!Schema::hasTable($table)) {
                return [];
            }

            return array_map(
                static fn (object $row): array => (array) $row,
                DB::table($table)->where('user_id', $userId)->get()->all(),
            );
        };

        $settings = null;
        if (Schema::hasTable('user_settings')) {
            $record = DB::table('user_settings')->where('user_id', $userId)->first();
            $settings = $record === null ? null : (array) $record;
        }

        $subscriptions = [];
        if (Schema::hasTable('push_subscriptions')) {
            $subscriptions = array_map(
                static fn (object $row): array => [
                    'id' => $row->id ?? null,
                    'endpoint' => $row->endpoint ?? null,
                    'device_label' => $row->device_label ?? null,
                    'content_encoding' => $row->content_encoding ?? null,
                    'last_seen_at' => $row->last_seen_at ?? null,
                    'created_at' => $row->created_at ?? null,
                ],
                DB::table('push_subscriptions')->where('user_id', $userId)->get()->all(),
            );
        }

        return [
            'habit_check_ins' => $rows('habit_check_ins'),
            'user_settings' => $settings,
            'user_protocols' => $rows('user_protocols'),
            'user_biomarkers' => $rows('user_biomarkers'),
            'user_monthly_states' => $rows('user_monthly_states'),
            'household_days' => $rows('household_days'),
            'user_reward_items' => $rows('user_reward_items'),
            'user_reward_redemptions' => $rows('user_reward_redemptions'),
            'user_focus_goals' => $rows('user_focus_goals'),
            'user_focus_readings' => $rows('user_focus_readings'),
            'focus_sessions' => $rows('focus_sessions'),
            'push_subscriptions' => $subscriptions,
            'passkeys' => $this->passkeys->listPasskeys($userId),
            'active_sessions' => $this->auth->activeSessions($userId),
        ];
    }

    private function deleteDomainRows(string $userId): void
    {
        $habitIds = [];
        if (Schema::hasTable('habits')) {
            $habitIds = DB::table('habits')->where('user_id', $userId)->pluck('id')->all();
        }

        if (Schema::hasTable('check_ins')) {
            DB::table('check_ins')->where('user_id', $userId)->delete();
            if ($habitIds !== []) {
                DB::table('check_ins')->whereIn('habit_id', $habitIds)->delete();
            }
        }

        if (Schema::hasTable('point_transactions')) {
            DB::table('point_transactions')->where('user_id', $userId)->delete();
        }

        if (Schema::hasTable('habits') && $habitIds !== []) {
            DB::table('habits')->where('user_id', $userId)->delete();
        }
    }

    private function userIsParty(object $row, string $userId): bool
    {
        return (string) ($row->user_id ?? '') === $userId
            || (string) ($row->partner_user_id ?? '') === $userId;
    }

    private function partnerOwnsLink(string $partnerUserId, string $userId): bool
    {
        if (!Schema::hasTable('partner_connections')) {
            return false;
        }

        if (CurrentUserResolver::isGuestSubject($partnerUserId) || CurrentUserResolver::isGuestSubject($userId)) {
            return false;
        }

        return DB::table('partner_connections')
            ->where(function ($query) use ($partnerUserId, $userId): void {
                $query->where(function ($forward) use ($partnerUserId, $userId): void {
                    $forward->where('user_id', $partnerUserId)
                        ->where('partner_user_id', $userId);
                })->orWhere(function ($legacy) use ($partnerUserId, $userId): void {
                    $legacy->where('user_id', $userId)
                        ->where('partner_user_id', $partnerUserId);
                });
            })
            ->whereRaw('lower(status) in (?, ?)', ['connected', 'accepted'])
            ->exists();
    }

    /**
     * @return array<int, array{habit_id: string, month_key: string, day: int, completed_on: string}>
     */
    private function guestKeptDays(mixed $value): array
    {
        if (!is_array($value)) {
            return [];
        }

        $days = [];
        foreach ($value as $row) {
            if (!is_array($row)) {
                continue;
            }
            $habitId = trim((string) ($row['habit_id'] ?? ''));
            $monthKey = trim((string) ($row['month_key'] ?? ''));
            $day = (int) ($row['day'] ?? 0);
            if ($habitId === '' || !preg_match('/^(\d{4})-(\d{2})$/D', $monthKey, $parts)
                || !checkdate((int) $parts[2], $day, (int) $parts[1])) {
                abort(response()->json(['error' => 'Invalid imported check-in'], 422));
            }
            $completed = sprintf('%s-%02d', $monthKey, $day);
            if (isset($row['completed_on']) && $row['completed_on'] !== $completed) {
                abort(response()->json(['error' => 'Inconsistent imported check-in date'], 422));
            }
            $days[] = [
                'habit_id' => $habitId,
                'month_key' => $monthKey,
                'day' => $day,
                'completed_on' => $completed,
            ];
        }

        return $days;
    }

    /**
     * @param array<int, array<string, mixed>>|null $habits
     */
    private function habitNameFromList(?array $habits, string $habitId): string
    {
        foreach ($habits ?? [] as $habit) {
            if ((string) ($habit['id'] ?? '') === $habitId) {
                return (string) ($habit['name'] ?? '');
            }
        }

        return '';
    }

    /**
     * @return array<string, mixed>
     */
    private function decodeStoredReview(?object $row): array
    {
        if ($row === null) {
            return [];
        }
        $decoded = $this->decodeJsonColumn($row->weekly_reviews ?? null, []);

        return is_array($decoded) ? $decoded : [];
    }

    /**
     * @param array<int, mixed> $habits
     * @return array<int, array<string, mixed>>
     */
    private function habitDefinitions(array $habits): array
    {
        $drop = [
            'completed_days',
            'completedDays',
            'coupleChecks',
            'coupleReflections',
            'couple_checks',
            'couple_reflections',
        ];
        $definitions = [];
        foreach ($habits as $habit) {
            if (!is_array($habit)) {
                continue;
            }
            $id = $habit['id'] ?? null;
            if ($id === null || $id === '') {
                continue;
            }
            foreach ($drop as $key) {
                unset($habit[$key]);
            }
            if (array_key_exists('points', $habit) && is_numeric($habit['points'])) {
                $points = $habit['points'] + 0;
                $habit['points'] = (float) $points === (float) (int) $points ? (int) $points : $points;
            }
            foreach (['startsOn', 'endsOn', 'pausedUntil'] as $dateField) {
                if (array_key_exists($dateField, $habit)) {
                    $dateVal = is_string($habit[$dateField]) ? trim($habit[$dateField]) : '';
                    if ($dateVal === '' || preg_match('/^\d{4}-\d{2}-\d{2}$/', $dateVal) !== 1) {
                        unset($habit[$dateField]);
                    } else {
                        $habit[$dateField] = $dateVal;
                    }
                }
            }
            $schedType = $habit['scheduleType'] ?? $habit['schedule'] ?? null;
            if ($schedType === 'weekly') {
                $rawTarget = $habit['weeklyTarget'] ?? 3;
                $target = is_numeric($rawTarget) ? (int) $rawTarget : 3;
                $habit['schedule'] = 'weekly';
                $habit['scheduleType'] = 'weekly';
                $habit['weeklyTarget'] = max(1, min(6, $target));
                $habit['days'] = [];
                $habit['daysOfWeek'] = [];
                unset($habit['customDays']);
            } elseif (array_key_exists('weeklyTarget', $habit)) {
                unset($habit['weeklyTarget']);
            }
            $rawMode = strtolower(trim((string) ($habit['trackingMode'] ?? 'binary')));
            if (in_array($rawMode, ['count', 'duration'], true) && is_numeric($habit['targetValue'] ?? null) && (float) $habit['targetValue'] > 0) {
                $targetVal = round(min(999999.0, (float) $habit['targetValue']), 2);
                $habit['trackingMode'] = $rawMode;
                $habit['targetValue'] = (float) $targetVal === (float) (int) $targetVal ? (int) $targetVal : $targetVal;
                $unit = mb_substr(trim((string) ($habit['unit'] ?? ($rawMode === 'duration' ? 'min' : 'times'))), 0, 32);
                $habit['unit'] = $unit !== '' ? $unit : ($rawMode === 'duration' ? 'min' : 'times');
                if (is_numeric($habit['stepValue'] ?? null) && (float) $habit['stepValue'] > 0) {
                    $stepVal = round(min($targetVal, (float) $habit['stepValue']), 2);
                    $habit['stepValue'] = (float) $stepVal === (float) (int) $stepVal ? (int) $stepVal : $stepVal;
                } else {
                    unset($habit['stepValue']);
                }
                if (is_numeric($habit['floorValue'] ?? null) && (float) $habit['floorValue'] > 0) {
                    $fv = round(min($targetVal, (float) $habit['floorValue']), 2);
                    $habit['floorValue'] = (float) $fv === (float) (int) $fv ? (int) $fv : $fv;
                } else {
                    unset($habit['floorValue']);
                }
            } else {
                unset($habit['trackingMode'], $habit['targetValue'], $habit['unit'], $habit['stepValue'], $habit['floorValue']);
            }
            if (array_key_exists('floorLabel', $habit)) {
                $fl = mb_substr(trim((string) $habit['floorLabel']), 0, 80);
                if ($fl === '') {
                    unset($habit['floorLabel']);
                } else {
                    $habit['floorLabel'] = $fl;
                }
            }
            if (array_key_exists('floorPoints', $habit)) {
                if (is_numeric($habit['floorPoints']) && (int) $habit['floorPoints'] >= 1) {
                    $maxPts = isset($habit['points']) && is_numeric($habit['points']) ? max(1, (int) $habit['points']) : 100;
                    $habit['floorPoints'] = max(1, min($maxPts, (int) $habit['floorPoints']));
                } else {
                    unset($habit['floorPoints']);
                }
            }
            if (array_key_exists('afterHabitId', $habit)) {
                $afterId = is_string($habit['afterHabitId']) ? mb_substr(trim($habit['afterHabitId']), 0, 120) : '';
                if ($afterId === '') {
                    unset($habit['afterHabitId'], $habit['followUpDelayMinutes']);
                } else {
                    $habit['afterHabitId'] = $afterId;
                }
            }
            if (array_key_exists('followUpDelayMinutes', $habit)) {
                $delay = $habit['followUpDelayMinutes'];
                $hasParent = isset($habit['afterHabitId']) && is_string($habit['afterHabitId']) && $habit['afterHabitId'] !== '';
                if ($hasParent && (is_int($delay) || (is_string($delay) && ctype_digit(trim($delay)))) && in_array((int) $delay, [0, 5, 15], true)) {
                    $habit['followUpDelayMinutes'] = (int) $delay;
                } else {
                    unset($habit['followUpDelayMinutes']);
                }
            }
            $definitions[] = $habit;
        }

        // Pass 2: drop self, missing, archived, or cyclic stacking references so stored definitions stay a DAG.
        $activeIds = [];
        $parentById = [];
        foreach ($definitions as $habit) {
            $hid = (string) $habit['id'];
            if (($habit['archived'] ?? false) !== true) {
                $activeIds[$hid] = true;
            }
            if (isset($habit['afterHabitId']) && is_string($habit['afterHabitId'])) {
                $parentById[$hid] = $habit['afterHabitId'];
            }
        }
        foreach ($definitions as &$habit) {
            if (!isset($habit['afterHabitId'])) {
                unset($habit['followUpDelayMinutes']);
                continue;
            }
            $hid = (string) $habit['id'];
            $pid = (string) $habit['afterHabitId'];
            if ($pid === $hid || !isset($activeIds[$pid]) || ($habit['archived'] ?? false) === true) {
                unset($habit['afterHabitId'], $habit['followUpDelayMinutes']);
                unset($parentById[$hid]);
                continue;
            }
            $visited = [$hid => true];
            $cursor = $pid;
            $hasCycle = false;
            while ($cursor !== '' && isset($parentById[$cursor])) {
                if (isset($visited[$cursor])) {
                    $hasCycle = true;
                    break;
                }
                $visited[$cursor] = true;
                $cursor = $parentById[$cursor];
            }
            if ($hasCycle) {
                unset($habit['afterHabitId'], $habit['followUpDelayMinutes']);
                unset($parentById[$hid]);
            }
        }
        unset($habit);

        return $definitions;
    }

    /**
     * @param array<string, mixed> $review
     * @return array<string, mixed>
     */
    private function personalReviewDocument(array $review): array
    {
        $reflections = $review['reflections'] ?? [];
        if (!is_array($reflections) || array_is_list($reflections)) {
            $reflections = [];
        }
        $checks = $review['checks'] ?? [];
        if (!is_array($checks) || !array_is_list($checks)) {
            $checks = [];
        }

        $currentSeason = is_string($review['currentSeason'] ?? null)
            ? mb_substr(trim($review['currentSeason']), 0, 80)
            : '';
        $reviewedOnRaw = is_string($review['reviewedOn'] ?? null) ? trim($review['reviewedOn']) : '';
        $reviewedOn = preg_match('/^\d{4}-\d{2}-\d{2}$/', $reviewedOnRaw) === 1 ? $reviewedOnRaw : '';
        $lastTweakRaw = is_string($review['lastTweakOutcome'] ?? null) ? trim($review['lastTweakOutcome']) : '';
        $lastTweakOutcome = in_array($lastTweakRaw, ['kept', 'partial', 'busy'], true) ? $lastTweakRaw : '';

        return [
            'reviewDate' => is_string($review['reviewDate'] ?? null) ? $review['reviewDate'] : '',
            'checks' => array_values($checks),
            'reflections' => $reflections,
            'activeExperiment' => $this->sanitizeActiveExperiment($review['activeExperiment'] ?? null),
            'experimentHistory' => $this->sanitizeExperimentHistory($review['experimentHistory'] ?? null),
            'currentSeason' => $currentSeason,
            'reviewedOn' => $reviewedOn,
            'lastTweakOutcome' => $lastTweakOutcome,
            'weeklyCommitments' => $this->sanitizeWeeklyCommitments($review['weeklyCommitments'] ?? null),
            'quietWeek' => $this->sanitizeQuietWeek($review['quietWeek'] ?? null),
            'listSaved' => ($review['listSaved'] ?? false) === true,
        ];
    }

    /**
     * @return array<string, mixed>|null
     */
    private function sanitizeActiveExperiment(mixed $raw): ?array
    {
        if (!is_array($raw) || array_is_list($raw)) {
            return null;
        }
        $id = mb_substr(trim((string) ($raw['id'] ?? '')), 0, 80);
        $habitId = mb_substr(trim((string) ($raw['habitId'] ?? '')), 0, 120);
        $preset = trim((string) ($raw['preset'] ?? ''));
        $allowedPresets = ['shift_time', 'weekly_frequency', 'trim_or_floor', 'raise_slightly', 'pause_week'];
        if ($id === '' || $habitId === '' || !in_array($preset, $allowedPresets, true)) {
            return null;
        }
        $startedOn = trim((string) ($raw['startedOn'] ?? ''));
        if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $startedOn) !== 1) {
            return null;
        }
        $weekStartDay = ($raw['weekStartDay'] ?? 'mon') === 'sun' ? 'sun' : 'mon';
        $baselineRaw = is_array($raw['baseline'] ?? null) ? $raw['baseline'] : [];
        $baseline = [
            'kept' => max(0, (int) ($baselineRaw['kept'] ?? 0)),
            'scheduled' => max(0, (int) ($baselineRaw['scheduled'] ?? 0)),
            'missed' => max(0, (int) ($baselineRaw['missed'] ?? 0)),
            'scheduleKnown' => ($baselineRaw['scheduleKnown'] ?? true) === true,
        ];
        $allowedFields = [
            'isTimed', 'startTime', 'endTime', 'time', 'timeSlot',
            'schedule', 'scheduleType', 'weeklyTarget', 'days', 'daysOfWeek', 'customDays',
            'trackingMode', 'targetValue', 'unit', 'stepValue', 'floorValue', 'floorLabel', 'floorPoints',
            'skippedDates',
        ];
        $cleanSnapshot = static function (mixed $map) use ($allowedFields): array {
            if (!is_array($map) || array_is_list($map)) {
                return [];
            }
            $out = [];
            foreach ($map as $field => $entry) {
                $key = (string) $field;
                if (!in_array($key, $allowedFields, true) || !is_array($entry)) {
                    continue;
                }
                $present = ($entry['present'] ?? false) === true;
                $out[$key] = $present
                    ? ['present' => true, 'value' => $entry['value'] ?? null]
                    : ['present' => false];
            }

            return $out;
        };
        $addedDates = [];
        if (is_array($raw['addedSkippedDates'] ?? null)) {
            foreach ($raw['addedSkippedDates'] as $d) {
                $dateStr = trim((string) $d);
                if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $dateStr) === 1 && !in_array($dateStr, $addedDates, true)) {
                    $addedDates[] = $dateStr;
                }
                if (count($addedDates) >= 14) {
                    break;
                }
            }
        }

        return [
            'id' => $id,
            'habitId' => $habitId,
            'habitName' => mb_substr(trim((string) ($raw['habitName'] ?? $habitId)), 0, 160),
            'preset' => $preset,
            'summary' => mb_substr(trim((string) ($raw['summary'] ?? '')), 0, 240),
            'startedOn' => $startedOn,
            'weekStartDay' => $weekStartDay,
            'baseline' => $baseline,
            'before' => $cleanSnapshot($raw['before'] ?? null),
            'after' => $cleanSnapshot($raw['after'] ?? null),
            'addedSkippedDates' => $addedDates,
        ];
    }

    /**
     * @return array<int, array<string, string>>
     */
    private function sanitizeExperimentHistory(mixed $raw): array
    {
        if (!is_array($raw) || !array_is_list($raw)) {
            return [];
        }
        $allowedPresets = ['shift_time', 'weekly_frequency', 'trim_or_floor', 'raise_slightly', 'pause_week'];
        $allowedOutcomes = ['kept', 'reverted', 'deleted'];
        $history = [];
        foreach ($raw as $entry) {
            if (!is_array($entry)) {
                continue;
            }
            $id = mb_substr(trim((string) ($entry['id'] ?? '')), 0, 80);
            $habitId = mb_substr(trim((string) ($entry['habitId'] ?? '')), 0, 120);
            $preset = trim((string) ($entry['preset'] ?? ''));
            $outcome = trim((string) ($entry['outcome'] ?? ''));
            $startedOn = trim((string) ($entry['startedOn'] ?? ''));
            $closedOn = trim((string) ($entry['closedOn'] ?? ''));
            if (
                $id === ''
                || $habitId === ''
                || !in_array($preset, $allowedPresets, true)
                || !in_array($outcome, $allowedOutcomes, true)
                || preg_match('/^\d{4}-\d{2}-\d{2}$/', $startedOn) !== 1
                || preg_match('/^\d{4}-\d{2}-\d{2}$/', $closedOn) !== 1
            ) {
                continue;
            }
            $history[] = [
                'id' => $id,
                'habitId' => $habitId,
                'habitName' => mb_substr(trim((string) ($entry['habitName'] ?? $habitId)), 0, 160),
                'preset' => $preset,
                'summary' => mb_substr(trim((string) ($entry['summary'] ?? '')), 0, 240),
                'startedOn' => $startedOn,
                'closedOn' => $closedOn,
                'outcome' => $outcome,
            ];
            if (count($history) >= 10) {
                break;
            }
        }

        return $history;
    }

    /**
     * @return array<int, array{id: string, text: string, bucket: string, status: string, repeatCount: int}>
     */
    private function sanitizeWeeklyCommitments(mixed $raw): array
    {
        if (!is_array($raw) || !array_is_list($raw)) {
            return [];
        }
        $allowedBuckets = ['tweak', 'friction'];
        $allowedStatuses = ['open', 'kept', 'partial', 'missed'];
        $items = [];
        $seen = [];
        foreach ($raw as $index => $entry) {
            if (!is_array($entry)) {
                continue;
            }
            $text = mb_substr(trim((string) ($entry['text'] ?? '')), 0, 120);
            if ($text === '') {
                continue;
            }
            $rawId = mb_substr(trim((string) ($entry['id'] ?? '')), 0, 80);
            $id = $rawId !== '' ? $rawId : 'wc-'.($index + 1);
            if (isset($seen[$id])) {
                continue;
            }
            $seen[$id] = true;
            $bucket = trim((string) ($entry['bucket'] ?? 'tweak'));
            $status = trim((string) ($entry['status'] ?? 'open'));
            $repeatCount = max(1, min(10, (int) ($entry['repeatCount'] ?? 1)));
            $items[] = [
                'id' => $id,
                'text' => $text,
                'bucket' => in_array($bucket, $allowedBuckets, true) ? $bucket : 'tweak',
                'status' => in_array($status, $allowedStatuses, true) ? $status : 'open',
                'repeatCount' => $repeatCount,
            ];
            if (count($items) >= 2) {
                break;
            }
        }

        return $items;
    }

    /**
     * @return array{startedOn: string, endOn: string, includeToday: bool, coreHabitIds: array<int, string>, pausedDatesByHabit: array<string, array<int, string>>}|null
     */
    private function sanitizeQuietWeek(mixed $raw): ?array
    {
        if (!is_array($raw) || array_is_list($raw)) {
            return null;
        }
        $startedOn = trim((string) ($raw['startedOn'] ?? ''));
        $endOn = trim((string) ($raw['endOn'] ?? ''));
        if (
            preg_match('/^\d{4}-\d{2}-\d{2}$/', $startedOn) !== 1
            || preg_match('/^\d{4}-\d{2}-\d{2}$/', $endOn) !== 1
        ) {
            return null;
        }
        $coreHabitIds = [];
        if (is_array($raw['coreHabitIds'] ?? null)) {
            foreach ($raw['coreHabitIds'] as $id) {
                $cleanId = mb_substr(trim((string) $id), 0, 120);
                if ($cleanId !== '' && !in_array($cleanId, $coreHabitIds, true)) {
                    $coreHabitIds[] = $cleanId;
                }
                if (count($coreHabitIds) >= 3) {
                    break;
                }
            }
        }
        $pausedDatesByHabit = [];
        if (is_array($raw['pausedDatesByHabit'] ?? null) && !array_is_list($raw['pausedDatesByHabit'])) {
            foreach ($raw['pausedDatesByHabit'] as $habitId => $dates) {
                $cleanHabitId = mb_substr(trim((string) $habitId), 0, 120);
                if ($cleanHabitId === '' || !is_array($dates)) {
                    continue;
                }
                $cleanDates = [];
                foreach ($dates as $date) {
                    $d = trim((string) $date);
                    if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $d) === 1 && !in_array($d, $cleanDates, true)) {
                        $cleanDates[] = $d;
                    }
                    if (count($cleanDates) >= 14) {
                        break;
                    }
                }
                if ($cleanDates !== []) {
                    sort($cleanDates);
                    $pausedDatesByHabit[$cleanHabitId] = $cleanDates;
                }
                if (count($pausedDatesByHabit) >= 100) {
                    break;
                }
            }
        }

        return [
            'startedOn' => $startedOn,
            'endOn' => $endOn,
            'includeToday' => ($raw['includeToday'] ?? false) === true,
            'coreHabitIds' => $coreHabitIds,
            'pausedDatesByHabit' => $pausedDatesByHabit,
        ];
    }

    /**
     * @param array<string, mixed>|null $review
     */
    private function reviewIsUnmarkedBlank(?array $review): bool
    {
        if ($review === null || ($review['listSaved'] ?? false) === true) {
            return $review === null;
        }
        $date = trim((string) ($review['reviewDate'] ?? ''));
        $checks = $review['checks'] ?? [];
        $hasCheck = is_array($checks) && $checks !== [];
        $hasExperiment = ($review['activeExperiment'] ?? null) !== null
            || (is_array($review['experimentHistory'] ?? null) && $review['experimentHistory'] !== []);
        $hasR2a = trim((string) ($review['currentSeason'] ?? '')) !== ''
            || trim((string) ($review['reviewedOn'] ?? '')) !== ''
            || trim((string) ($review['lastTweakOutcome'] ?? '')) !== ''
            || (is_array($review['weeklyCommitments'] ?? null) && $review['weeklyCommitments'] !== [])
            || ($review['quietWeek'] ?? null) !== null;
        $hasReflection = false;
        $reflections = $review['reflections'] ?? [];
        if (is_array($reflections)) {
            foreach ($reflections as $value) {
                if (is_string($value) && trim($value) !== '') {
                    $hasReflection = true;
                    break;
                }
            }
        }

        return $date === '' && !$hasCheck && !$hasReflection && !$hasExperiment && !$hasR2a;
    }

    private function nextSettingsVersion(?string $previous): string
    {
        $version = now()->utc()->startOfSecond();
        if ($previous !== null) {
            $last = Carbon::parse($previous)->utc();
            // The API compares versions at second precision, even when the database stores fractions.
            if ($version->lessThanOrEqualTo($last)) {
                $version = $last->addSecond()->startOfSecond();
            }
        }

        return $version->toDateTimeString();
    }

    private function updatedAtMatches(mixed $stored, mixed $expected): bool
    {
        if ($this->rawUpdatedAt($stored) === $this->rawUpdatedAt($expected)) {
            return true;
        }
        $left = $this->updatedAtToken($stored);
        $right = $this->updatedAtToken($expected);

        return $left !== '' && $left === $right;
    }

    private function rawUpdatedAt(mixed $value): string
    {
        if ($value === null) {
            return '';
        }

        return trim((string) $value);
    }

    private function updatedAtToken(mixed $value): string
    {
        $raw = $this->rawUpdatedAt($value);
        if ($raw === '') {
            return '';
        }
        try {
            return Carbon::parse($raw)->utc()->format('Y-m-d H:i:s');
        } catch (\Throwable) {
            return '';
        }
    }

    private function settingsConflict(?object $row): JsonResponse
    {
        $habits = [];
        $reviews = new \stdClass();
        if ($row !== null) {
            $decodedHabits = $this->decodeJsonColumn($row->custom_habits ?? null, []);
            $habits = is_array($decodedHabits) ? $decodedHabits : [];
            $decodedReviews = $this->decodeJsonColumn($row->weekly_reviews ?? null, new \stdClass());
            if (is_array($decodedReviews) && $decodedReviews !== [] && !array_is_list($decodedReviews)) {
                $reviews = $decodedReviews;
            } elseif ($decodedReviews instanceof \stdClass) {
                $reviews = $decodedReviews;
            }
        }

        return response()->json([
            'success' => false,
            'conflict' => true,
            'updated_at' => $row->updated_at ?? null,
            'custom_habits' => $habits,
            'weekly_reviews' => $reviews,
            'habit_schedule_history' => HabitScheduleHistory::read($row),
        ], 409);
    }

    private function decodeJsonColumn(mixed $value, mixed $fallback): mixed
    {
        if (is_array($value) || $value instanceof \stdClass) {
            return $value;
        }
        if (!is_string($value) || $value === '') {
            return $fallback;
        }
        $decoded = json_decode($value, true);

        return is_array($decoded) ? $decoded : $fallback;
    }

    private function actor(Request $request): string|JsonResponse
    {
        $userId = trim((string) $request->attributes->get('auth_user_id', ''));
        if ($userId === '' || CurrentUserResolver::isGuestSubject($userId)) {
            return response()->json(['error' => 'Unauthenticated'], 401);
        }

        return $userId;
    }
}
