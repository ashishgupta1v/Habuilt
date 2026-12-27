<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Support\CurrentUserResolver;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/**
 * Single Main Focus (4DX D1-D3) and optional metadata-only focus sessions.
 * Strictly isolated to the JWT subject; never exposed to Partner endpoints.
 */
final class FocusGoalController
{
    private function actor(Request $request): string|JsonResponse
    {
        $userId = trim((string) $request->attributes->get('auth_user_id', ''));
        if ($userId === '' || CurrentUserResolver::isGuestSubject($userId)) {
            return response()->json(['error' => 'Unauthenticated'], 401);
        }

        return $userId;
    }

    /**
     * @return array<int, string>
     */
    private function activeOwnedHabitIds(string $userId): array
    {
        if (!Schema::hasTable('user_settings')) {
            return [];
        }
        $settings = DB::table('user_settings')->where('user_id', $userId)->first();
        if ($settings === null) {
            return [];
        }
        $raw = $settings->custom_habits ?? '[]';
        $list = is_string($raw) ? json_decode($raw, true) : $raw;
        if (!is_array($list)) {
            return [];
        }
        $ids = [];
        foreach ($list as $habit) {
            if (!is_array($habit) || ($habit['archived'] ?? false) === true) {
                continue;
            }
            $id = trim((string) ($habit['id'] ?? ''));
            if ($id !== '') {
                $ids[] = $id;
            }
        }

        return array_values(array_unique($ids));
    }

    /**
     * @return array<string, mixed>|null
     */
    private function formatGoal(?object $row, ?array $activeHabitIds = null): ?array
    {
        if ($row === null) {
            return null;
        }
        $linked = json_decode((string) ($row->linked_habit_ids ?? '[]'), true);
        if (!is_array($linked)) {
            $linked = [];
        }
        $linked = array_values(array_filter(
            array_map(static fn (mixed $v): string => trim((string) $v), $linked),
            static fn (string $v): bool => $v !== '',
        ));
        if ($activeHabitIds !== null) {
            $linked = array_values(array_intersect($linked, $activeHabitIds));
        }
        $milestones = json_decode((string) ($row->milestones_json ?? '[]'), true);
        if (!is_array($milestones)) {
            $milestones = [];
        }

        return [
            'id' => (string) $row->id,
            'status' => (string) $row->status,
            'kind' => (string) $row->kind,
            'title' => (string) $row->title,
            'from_value' => $row->from_value === null ? null : (float) $row->from_value,
            'to_value' => $row->to_value === null ? null : (float) $row->to_value,
            'current_value' => $row->current_value === null ? null : (float) $row->current_value,
            'unit' => $row->unit === null ? null : (string) $row->unit,
            'started_on' => substr((string) $row->started_on, 0, 10),
            'target_date' => substr((string) $row->target_date, 0, 10),
            'ramp_up' => (bool) ($row->ramp_up ?? false),
            'linked_habit_ids' => array_slice($linked, 0, 2),
            'milestones' => array_values($milestones),
            'completed_on' => $row->completed_on === null ? null : substr((string) $row->completed_on, 0, 10),
            'updated_at' => $row->updated_at === null ? null : Carbon::parse($row->updated_at, 'UTC')->toIso8601ZuluString(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function payloadFor(string $userId): array
    {
        if (!Schema::hasTable('user_focus_goals')) {
            return ['active' => null, 'readings' => [], 'history' => []];
        }
        $activeIds = $this->activeOwnedHabitIds($userId);
        $activeRow = DB::table('user_focus_goals')
            ->where('user_id', $userId)
            ->where('status', 'active')
            ->orderByDesc('created_at')
            ->first();

        $readings = [];
        if ($activeRow !== null && Schema::hasTable('user_focus_readings')) {
            $readings = DB::table('user_focus_readings')
                ->where('focus_goal_id', $activeRow->id)
                ->where('user_id', $userId)
                ->orderBy('recorded_on')
                ->orderBy('created_at')
                ->get()
                ->map(static fn (object $r): array => [
                    'id' => (string) $r->id,
                    'focus_goal_id' => (string) $r->focus_goal_id,
                    'recorded_on' => substr((string) $r->recorded_on, 0, 10),
                    'value' => (float) $r->value,
                    'created_at' => $r->created_at === null ? null : Carbon::parse($r->created_at, 'UTC')->toIso8601ZuluString(),
                ])
                ->all();
        }

        $history = DB::table('user_focus_goals')
            ->where('user_id', $userId)
            ->where('status', '!=', 'active')
            ->orderByDesc('updated_at')
            ->limit(10)
            ->get()
            ->map(fn (object $r): ?array => $this->formatGoal($r, null))
            ->filter()
            ->values()
            ->all();

        return [
            'active' => $this->formatGoal($activeRow, $activeIds),
            'readings' => $readings,
            'history' => $history,
        ];
    }

    public function show(Request $request): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        return response()->json($this->payloadFor($userId))
            ->header('Cache-Control', 'private, no-store');
    }

    public function store(Request $request): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        $title = mb_substr(trim((string) $request->input('title', '')), 0, 120);
        $kind = strtolower(trim((string) $request->input('kind', 'numeric')));
        if ($title === '' || !in_array($kind, ['numeric', 'milestone'], true)) {
            return response()->json(['error' => 'Title and valid kind (numeric or milestone) are required.'], 422);
        }

        $startedOn = trim((string) $request->input('started_on', now()->toDateString()));
        $targetDate = trim((string) $request->input('target_date', ''));
        if (
            preg_match('/^\d{4}-\d{2}-\d{2}$/', $startedOn) !== 1
            || preg_match('/^\d{4}-\d{2}-\d{2}$/', $targetDate) !== 1
            || $targetDate < $startedOn
        ) {
            return response()->json(['error' => 'Provide valid start and target dates (target on or after start).'], 422);
        }

        $rawLinked = $request->input('linked_habit_ids', []);
        if (!is_array($rawLinked)) {
            return response()->json(['error' => 'linked_habit_ids must be a list.'], 422);
        }
        $linkedIds = array_values(array_unique(array_filter(
            array_map(static fn (mixed $v): string => trim((string) $v), $rawLinked),
            static fn (string $v): bool => $v !== '',
        )));
        if (count($linkedIds) > 2) {
            return response()->json(['error' => 'Link at most 2 habits to your Main focus.'], 422);
        }
        if ($linkedIds !== []) {
            $ownedIds = $this->activeOwnedHabitIds($userId);
            foreach ($linkedIds as $hid) {
                if (!in_array($hid, $ownedIds, true)) {
                    return response()->json(['error' => 'One or more linked habits were not found in your active list.'], 422);
                }
            }
        }

        $fromValue = null;
        $toValue = null;
        $currentValue = null;
        $unit = null;
        $milestones = [];

        if ($kind === 'numeric') {
            $rawFrom = $request->input('from_value');
            $rawTo = $request->input('to_value');
            if (!is_numeric($rawFrom) || !is_numeric($rawTo) || (float) $rawFrom === (float) $rawTo) {
                return response()->json(['error' => 'Numeric focus needs distinct From and To values.'], 422);
            }
            $fromValue = round((float) $rawFrom, 2);
            $toValue = round((float) $rawTo, 2);
            $rawCurrent = $request->input('current_value');
            $currentValue = is_numeric($rawCurrent) ? round((float) $rawCurrent, 2) : $fromValue;
            $cleanUnit = mb_substr(trim((string) $request->input('unit', '')), 0, 32);
            $unit = $cleanUnit !== '' ? $cleanUnit : null;
        } else {
            $rawMilestones = $request->input('milestones', []);
            if (!is_array($rawMilestones) || count($rawMilestones) === 0) {
                return response()->json(['error' => 'Add at least 1 milestone.'], 422);
            }
            foreach ($rawMilestones as $index => $m) {
                if (!is_array($m)) {
                    continue;
                }
                $label = mb_substr(trim((string) ($m['label'] ?? $m['title'] ?? '')), 0, 120);
                if ($label === '') {
                    continue;
                }
                $due = trim((string) ($m['due_date'] ?? ''));
                if ($due !== '' && preg_match('/^\d{4}-\d{2}-\d{2}$/', $due) !== 1) {
                    return response()->json(['error' => 'Milestone due date must be YYYY-MM-DD.'], 422);
                }
                $mid = mb_substr(trim((string) ($m['id'] ?? '')), 0, 64);
                $milestones[] = [
                    'id' => $mid !== '' ? $mid : 'ms-'.($index + 1).'-'.Str::lower(Str::random(4)),
                    'label' => $label,
                    'due_date' => $due !== '' ? $due : null,
                    'done' => ($m['done'] ?? false) === true,
                ];
                if (count($milestones) >= 6) {
                    break;
                }
            }
            if ($milestones === []) {
                return response()->json(['error' => 'Add at least 1 milestone with a label.'], 422);
            }
        }

        $rampUp = filter_var($request->input('ramp_up', false), FILTER_VALIDATE_BOOLEAN);
        $goalId = (string) Str::uuid();
        $now = now()->utc();

        try {
            $created = DB::transaction(function () use (
                $userId, $goalId, $kind, $title, $fromValue, $toValue, $currentValue, $unit,
                $startedOn, $targetDate, $rampUp, $linkedIds, $milestones, $now
            ): bool {
                $existingActive = DB::table('user_focus_goals')
                    ->where('user_id', $userId)
                    ->where('status', 'active')
                    ->lockForUpdate()
                    ->exists();
                if ($existingActive) {
                    return false;
                }

                DB::table('user_focus_goals')->insert([
                    'id' => $goalId,
                    'user_id' => $userId,
                    'status' => 'active',
                    'kind' => $kind,
                    'title' => $title,
                    'from_value' => $fromValue,
                    'to_value' => $toValue,
                    'current_value' => $currentValue,
                    'unit' => $unit,
                    'started_on' => $startedOn,
                    'target_date' => $targetDate,
                    'ramp_up' => $rampUp,
                    'linked_habit_ids' => json_encode($linkedIds, JSON_UNESCAPED_UNICODE),
                    'milestones_json' => json_encode($milestones, JSON_UNESCAPED_UNICODE),
                    'completed_on' => null,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);

                if ($kind === 'numeric' && $fromValue !== null) {
                    DB::table('user_focus_readings')->insert([
                        'id' => (string) Str::uuid(),
                        'focus_goal_id' => $goalId,
                        'user_id' => $userId,
                        'recorded_on' => $startedOn,
                        'value' => $currentValue ?? $fromValue,
                        'created_at' => $now,
                    ]);
                }

                return true;
            });
        } catch (QueryException $e) {
            return response()->json(['error' => 'Archive or complete your current Main focus before creating a new one.'], 409);
        }

        if (!$created) {
            return response()->json(['error' => 'Archive or complete your current Main focus before creating a new one.'], 409);
        }

        return response()->json($this->payloadFor($userId), 201);
    }

    public function addReading(Request $request): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        $rawValue = $request->input('value');
        if (!is_numeric($rawValue)) {
            return response()->json(['error' => 'Provide a valid numeric value.'], 422);
        }
        $value = round((float) $rawValue, 2);
        $recordedOn = trim((string) $request->input('recorded_on', now()->toDateString()));
        if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $recordedOn) !== 1) {
            return response()->json(['error' => 'recorded_on must be YYYY-MM-DD.'], 422);
        }

        $updated = DB::transaction(function () use ($userId, $value, $recordedOn): bool {
            $active = DB::table('user_focus_goals')
                ->where('user_id', $userId)
                ->where('status', 'active')
                ->where('kind', 'numeric')
                ->lockForUpdate()
                ->first();
            if ($active === null) {
                return false;
            }
            $now = now()->utc();
            DB::table('user_focus_readings')->insert([
                'id' => (string) Str::uuid(),
                'focus_goal_id' => $active->id,
                'user_id' => $userId,
                'recorded_on' => $recordedOn,
                'value' => $value,
                'created_at' => $now,
            ]);
            DB::table('user_focus_goals')
                ->where('id', $active->id)
                ->update(['current_value' => $value, 'updated_at' => $now]);

            return true;
        });

        if (!$updated) {
            return response()->json(['error' => 'No active numeric Main focus found.'], 404);
        }

        return response()->json($this->payloadFor($userId));
    }

    public function toggleMilestone(Request $request, string $milestoneId): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        $found = DB::transaction(function () use ($userId, $milestoneId): bool {
            $active = DB::table('user_focus_goals')
                ->where('user_id', $userId)
                ->where('status', 'active')
                ->lockForUpdate()
                ->first();
            if ($active === null) {
                return false;
            }
            $milestones = json_decode((string) ($active->milestones_json ?? '[]'), true);
            if (!is_array($milestones)) {
                return false;
            }
            $matched = false;
            foreach ($milestones as &$m) {
                if ((string) ($m['id'] ?? '') === $milestoneId) {
                    $m['done'] = !((bool) ($m['done'] ?? false));
                    $matched = true;
                    break;
                }
            }
            unset($m);
            if (!$matched) {
                return false;
            }
            DB::table('user_focus_goals')
                ->where('id', $active->id)
                ->update([
                    'milestones_json' => json_encode(array_values($milestones), JSON_UNESCAPED_UNICODE),
                    'updated_at' => now()->utc(),
                ]);

            return true;
        });

        if (!$found) {
            return response()->json(['error' => 'Milestone not found on active Main focus.'], 404);
        }

        return response()->json($this->payloadFor($userId));
    }

    public function archive(Request $request): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        $status = strtolower(trim((string) $request->input('status', 'archived')));
        if (!in_array($status, ['achieved', 'paused', 'archived'], true)) {
            return response()->json(['error' => 'Status must be achieved, paused, or archived.'], 422);
        }

        $active = DB::table('user_focus_goals')
            ->where('user_id', $userId)
            ->where('status', 'active')
            ->first();
        if ($active === null) {
            return response()->json(['error' => 'No active Main focus to close.'], 404);
        }

        $now = now()->utc();
        DB::table('user_focus_goals')
            ->where('id', $active->id)
            ->update([
                'status' => $status,
                'completed_on' => $status === 'achieved' ? $now->toDateString() : null,
                'updated_at' => $now,
            ]);

        return response()->json($this->payloadFor($userId));
    }

    public function listSessions(Request $request): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }
        if (!Schema::hasTable('focus_sessions')) {
            return response()->json(['sessions' => []]);
        }

        $sessions = DB::table('focus_sessions')
            ->where('user_id', $userId)
            ->orderByDesc('started_at')
            ->limit(120)
            ->get()
            ->map(static fn (object $s): array => [
                'id' => (string) $s->id,
                'started_at' => Carbon::parse($s->started_at, 'UTC')->toIso8601ZuluString(),
                'ended_at' => $s->ended_at === null ? null : Carbon::parse($s->ended_at, 'UTC')->toIso8601ZuluString(),
                'planned_min' => (int) $s->planned_min,
                'actual_min' => (float) $s->actual_min,
                'completed' => (bool) $s->completed,
                'habit_id' => $s->habit_id === null ? null : (string) $s->habit_id,
                'goal_text' => $s->goal_text === null ? null : (string) $s->goal_text,
                'challenge_tag' => $s->challenge_tag === null ? null : (string) $s->challenge_tag,
                'attention_tag' => $s->attention_tag === null ? null : (string) $s->attention_tag,
            ])
            ->all();

        return response()->json(['sessions' => $sessions])
            ->header('Cache-Control', 'private, no-store');
    }

    public function storeSession(Request $request): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        // Explicitly reject audio/blob uploads on this metadata-only endpoint.
        foreach (['audio', 'blob', 'recording', 'voice_clip', 'file'] as $forbidden) {
            if ($request->exists($forbidden) || $request->hasFile($forbidden)) {
                return response()->json(['error' => 'Audio recordings stay strictly on device and cannot be uploaded.'], 422);
            }
        }

        $rawId = mb_substr(trim((string) $request->input('id', '')), 0, 80);
        $id = $rawId !== '' ? $rawId : (string) Str::uuid();
        $startedRaw = $request->input('started_at');
        $endedRaw = $request->input('ended_at');
        try {
            $startedAt = is_string($startedRaw) && $startedRaw !== '' ? Carbon::parse($startedRaw)->utc() : now()->utc();
            $endedAt = is_string($endedRaw) && $endedRaw !== '' ? Carbon::parse($endedRaw)->utc() : null;
        } catch (\Throwable) {
            return response()->json(['error' => 'Invalid session timestamp.'], 422);
        }

        $plannedMin = max(1, min(300, (int) $request->input('planned_min', 25)));
        $actualMin = max(0.0, min(300.0, round((float) $request->input('actual_min', 0), 1)));
        $completed = filter_var($request->input('completed', false), FILTER_VALIDATE_BOOLEAN);
        $habitId = mb_substr(trim((string) $request->input('habit_id', '')), 0, 120);
        $goalText = mb_substr(trim((string) $request->input('goal_text', '')), 0, 120);
        $challenge = strtolower(trim((string) $request->input('challenge_tag', '')));
        $attention = strtolower(trim((string) $request->input('attention_tag', '')));

        $challengeTag = in_array($challenge, ['light', 'stretch', 'heavy'], true) ? $challenge : null;
        $attentionTag = in_array($attention, ['scattered', 'steady', 'absorbed'], true) ? $attention : null;
        $now = now()->utc();

        $existing = DB::table('focus_sessions')->where('id', $id)->first();
        if ($existing !== null && (string) $existing->user_id !== $userId) {
            $id = (string) Str::uuid();
            $existing = null;
        }

        $row = [
            'user_id' => $userId,
            'started_at' => $startedAt,
            'ended_at' => $endedAt,
            'planned_min' => $plannedMin,
            'actual_min' => $actualMin,
            'completed' => $completed,
            'habit_id' => $habitId !== '' ? $habitId : null,
            'goal_text' => $goalText !== '' ? $goalText : null,
            'challenge_tag' => $challengeTag,
            'attention_tag' => $attentionTag,
            'updated_at' => $now,
        ];

        if ($existing !== null) {
            DB::table('focus_sessions')->where('id', $id)->update($row);
        } else {
            DB::table('focus_sessions')->insert(['id' => $id, 'created_at' => $now] + $row);
        }

        return response()->json(['id' => $id, 'saved' => true], $existing !== null ? 200 : 201);
    }
}
