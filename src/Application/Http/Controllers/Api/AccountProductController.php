<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Services\Review\HabitScheduleHistory;

use App\Services\Product\ProductTables;
use App\Services\Product\AppearancePreferences;
use App\Services\Product\PartnerDay;
use App\Services\Push\ReminderPreferences;
use App\Services\Push\WebPushService;
use App\Services\Review\SundayWeekSummary;
use App\Support\CurrentUserResolver;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/**
 * Household day, Sunday review, and the reward shop.
 * Every read and write uses the JWT subject. Pending pairings are not updated.
 */
final class AccountProductController
{
    public function __construct(
        private readonly SundayWeekSummary $sunday,
    ) {
    }

    public function showHouseholdDay(Request $request): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        $date = $this->dayKey($request);
        $partnerId = $this->acceptedPartnerId($userId, trim((string) $request->query('partner_user_id', '')));
        if ($partnerId === null) {
            return response()->json(['error' => 'Forbidden'], 403);
        }

        return response()->json($this->householdPayload($userId, $partnerId, $date))
            ->header('Cache-Control', 'private, no-store');
    }

    public function saveHouseholdDay(Request $request): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        $partnerId = $this->acceptedPartnerId($userId, trim((string) $request->input('partner_user_id', '')));
        if ($partnerId === null) {
            return response()->json(['error' => 'Forbidden'], 403);
        }

        $dayType = strtolower(trim((string) $request->input('day_type', '')));
        if (!in_array($dayType, ProductTables::DAY_TYPES, true)) {
            return response()->json(['error' => 'Invalid day type'], 422);
        }

        $date = $this->dayKey($request);
        $anchors = $this->cleanAnchors($request->input('anchors', []));
        $existing = DB::table('household_days')
            ->where('user_id', $userId)
            ->where('day_key', $date)
            ->first();

        $fields = [
            'day_type' => $dayType,
            'anchors' => json_encode(array_values($anchors)),
            'updated_at' => now(),
        ];

        if ($existing === null) {
            DB::table('household_days')->insert([
                'id' => (string) Str::uuid(),
                'user_id' => $userId,
                'day_key' => $date,
                'created_at' => now(),
                ...$fields,
            ]);
        } else {
            DB::table('household_days')->where('id', $existing->id)->update($fields);
        }

        return response()->json($this->householdPayload($userId, $partnerId, $date))
            ->header('Cache-Control', 'private, no-store');
    }

    public function sundayReview(Request $request): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        $today = $this->dayKey($request);
        $settings = Schema::hasTable('user_settings')
            ? DB::table('user_settings')->where('user_id', $userId)->first()
            : null;
        $weekStartDay = AppearancePreferences::readWeekStart($settings->appearance_preferences ?? null);
        $weekStart = AppearancePreferences::startOfWeek(new \DateTimeImmutable($today), $weekStartDay)->format('Y-m-d');

        $checkIns = [];
        if (Schema::hasTable('habit_check_ins')) {
            $rowsQuery = DB::table('habit_check_ins')
                ->where('user_id', $userId)
                ->where('completed_on', '<=', $today);
            if (Schema::hasColumn('habit_check_ins', 'completion_tier')) {
                $rowsQuery->whereRaw("COALESCE(completion_tier, 'full') <> 'partial'");
            }
            $rows = $rowsQuery->get(['habit_id', 'completed_on']);
            foreach ($rows as $row) {
                $checkIns[] = [
                    'habit_id' => (string) $row->habit_id,
                    'completed_on' => substr((string) $row->completed_on, 0, 10),
                ];
            }
        }

        $summary = $this->sunday->summarize(
            $checkIns,
            $this->savedHabitDefinitions($settings),
            $today,
            HabitScheduleHistory::read($settings),
            HabitScheduleHistory::localDate($settings),
            $weekStartDay,
        );
        $summary['week_start'] = $summary['week_start'] ?: $weekStart;
        $summary['week_start_day'] = $weekStartDay;

        return response()->json($summary);
    }

    public function rewards(Request $request): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        return response()->json($this->rewardPayload($userId));
    }

    public function saveRewards(Request $request): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        $incoming = $request->input('rewards', []);
        if (!is_array($incoming)) {
            return response()->json(['error' => 'Invalid reward catalog'], 422);
        }

        $hasFavoriteCol = Schema::hasColumn('user_reward_items', 'is_favorite');
        $hasKindCol = Schema::hasColumn('user_reward_items', 'kind');
        $existingFavorites = $hasFavoriteCol
            ? DB::table('user_reward_items')
                ->where('user_id', $userId)
                ->pluck('is_favorite', 'id')
                ->map(static fn (mixed $v): bool => (bool) $v)
                ->all()
            : [];
        $existingKinds = $hasKindCol
            ? DB::table('user_reward_items')
                ->where('user_id', $userId)
                ->pluck('kind', 'id')
                ->map(static fn (mixed $v): ?string => in_array($v, ['rest', 'active'], true) ? (string) $v : null)
                ->all()
            : [];

        $clean = [];
        $seenIds = [];
        foreach ($incoming as $reward) {
            if (!is_array($reward)) {
                continue;
            }
            $name = trim((string) ($reward['name'] ?? $reward['item'] ?? ''));
            $cost = (int) ($reward['cost_points'] ?? $reward['cost'] ?? 0);
            if ($name === '' || $cost < 1 || $cost > 100000) {
                continue;
            }
            $rawId = trim((string) ($reward['id'] ?? ''));
            $id = $rawId;
            if ($id === '' || isset($seenIds[$id]) || $this->rewardOwnedBySomeoneElse($id, $userId)) {
                $id = (string) Str::uuid();
            }
            $seenIds[$id] = true;
            $isFavorite = array_key_exists('is_favorite', $reward)
                ? (filter_var($reward['is_favorite'], FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE) ?? false)
                : ($existingFavorites[$id] ?? false);
            $kind = $existingKinds[$id] ?? null;
            if (array_key_exists('kind', $reward)) {
                $rawKind = is_string($reward['kind']) ? strtolower(trim($reward['kind'])) : '';
                $kind = in_array($rawKind, ['rest', 'active'], true) ? $rawKind : null;
            }
            $clean[] = [
                'id' => $id,
                'name' => mb_substr($name, 0, 80),
                'cost_points' => $cost,
                'is_favorite' => $isFavorite,
                'kind' => $kind,
            ];
        }

        DB::transaction(function () use ($userId, $clean, $hasFavoriteCol, $hasKindCol): void {
            DB::table('user_reward_items')->where('user_id', $userId)->delete();
            foreach ($clean as $reward) {
                $row = [
                    'id' => $reward['id'],
                    'user_id' => $userId,
                    'name' => $reward['name'],
                    'cost_points' => $reward['cost_points'],
                    'created_at' => now(),
                    'updated_at' => now(),
                ];
                if ($hasFavoriteCol) {
                    $row['is_favorite'] = $reward['is_favorite'];
                }
                if ($hasKindCol) {
                    $row['kind'] = $reward['kind'];
                }
                DB::table('user_reward_items')->insert($row);
            }
        });

        return response()->json($this->rewardPayload($userId));
    }

    public function toggleRewardFavorite(Request $request, string $id): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        $reward = DB::table('user_reward_items')->where('id', $id)->first();
        if ($reward === null) {
            return response()->json(['error' => 'Reward not found'], 404);
        }
        if ((string) $reward->user_id !== $userId) {
            return response()->json(['error' => 'Forbidden'], 403);
        }

        if (!$request->exists('is_favorite')) {
            return response()->json(['error' => 'is_favorite is required'], 422);
        }
        $rawFavorite = $request->input('is_favorite');
        $parsedFavorite = is_bool($rawFavorite)
            ? $rawFavorite
            : filter_var($rawFavorite, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
        if ($parsedFavorite === null || is_array($rawFavorite) || is_object($rawFavorite)) {
            return response()->json(['error' => 'is_favorite must be a boolean'], 422);
        }

        if (Schema::hasColumn('user_reward_items', 'is_favorite')) {
            DB::table('user_reward_items')
                ->where('id', $id)
                ->where('user_id', $userId)
                ->update([
                    'is_favorite' => $parsedFavorite,
                    'updated_at' => now(),
                ]);
        }

        return response()->json($this->rewardPayload($userId));
    }

    public function redeemReward(Request $request, string $id): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        $reward = DB::table('user_reward_items')->where('id', $id)->first();
        if ($reward === null) {
            return response()->json(['error' => 'Reward not found'], 404);
        }
        if ((string) $reward->user_id !== $userId) {
            return response()->json(['error' => 'Forbidden'], 403);
        }

        $created = false;
        DB::transaction(function () use ($userId, $id, &$created): void {
            $driver = DB::connection()->getDriverName();
            if ($driver === 'pgsql') {
                DB::statement(
                    'SELECT pg_advisory_xact_lock(hashtext(?), hashtext(?))',
                    ['habuilt-redeem', $userId],
                );
            }

            $this->lockCallerRows('habit_check_ins', $userId, 'points', $driver);
            $this->lockCallerRows('user_reward_redemptions', $userId, 'cost_points', $driver);

            $rewardQuery = DB::table('user_reward_items')->where('id', $id);
            if ($driver !== 'sqlite') {
                $rewardQuery->lockForUpdate();
            }
            $locked = $rewardQuery->first();
            if ($locked === null || (string) $locked->user_id !== $userId) {
                return;
            }

            $cost = (int) $locked->cost_points;
            if ($cost > $this->balanceFor($userId)) {
                return;
            }

            DB::table('user_reward_redemptions')->insert([
                'id' => (string) Str::uuid(),
                'user_id' => $userId,
                'reward_id' => (string) $locked->id,
                'reward_name' => (string) $locked->name,
                'cost_points' => $cost,
                'redeemed_at' => now(),
                'created_at' => now(),
                'updated_at' => now(),
            ]);
            $created = true;
        });

        if (!$created) {
            return response()->json([
                'error' => 'Not enough points',
                'balance' => $this->balanceFor($userId),
            ], 422);
        }

        return response()->json($this->rewardPayload($userId));
    }

    /**
     * Only the caller's household preferences are included in the response.
     */
    private function householdPayload(string $userId, string $partnerId, string $date): array
    {
        $mine = $this->dayRow($userId, $date);

        return [
            'date' => $date,
            'you' => [
                'status' => $this->dayStatus($userId, $date),
                'day_type' => $mine['day_type'],
            ],
            'partner' => [...PartnerDay::current($partnerId), 'day_type' => null],
            'your_anchors' => $this->anchorLabels($mine['anchors']),
            'shared_anchors' => [],
        ];
    }

    /**
     * @return array{day_type: string|null, anchors: array<int, string>}
     */
    private function dayRow(string $userId, string $date): array
    {
        $row = DB::table('household_days')
            ->where('user_id', $userId)
            ->where('day_key', $date)
            ->first();
        if ($row === null) {
            return ['day_type' => null, 'anchors' => []];
        }

        $decoded = json_decode((string) ($row->anchors ?? '[]'), true);

        return [
            'day_type' => (string) $row->day_type,
            'anchors' => is_array($decoded) ? $this->cleanAnchors($decoded) : [],
        ];
    }

    private function dayStatus(string $userId, string $date): string
    {
        if (!Schema::hasTable('habit_check_ins')) {
            return 'not_yet';
        }

        $query = DB::table('habit_check_ins')
            ->where('user_id', $userId)
            ->whereRaw('substr(cast(completed_on as text), 1, 10) = ?', [$date]);
        if (Schema::hasColumn('habit_check_ins', 'completion_tier')) {
            $query->whereRaw("COALESCE(completion_tier, 'full') <> 'partial'");
        }
        $kept = $query->exists();

        return $kept ? 'kept' : 'not_yet';
    }

    /**
     * @param array<int, string> $keys
     * @return array<int, array{key: string, label: string}>
     */
    private function anchorLabels(array $keys): array
    {
        $labels = [];
        foreach (ProductTables::ANCHORS as $key => $label) {
            if (in_array($key, $keys, true)) {
                $labels[] = ['key' => $key, 'label' => $label];
            }
        }

        return $labels;
    }

    /**
     * @param mixed $value
     * @return array<int, string>
     */
    private function cleanAnchors(mixed $value): array
    {
        if (!is_array($value)) {
            return [];
        }
        $allowed = array_keys(ProductTables::ANCHORS);
        $clean = [];
        foreach ($value as $anchor) {
            $key = strtolower(trim((string) $anchor));
            if (in_array($key, $allowed, true)) {
                $clean[$key] = $key;
            }
        }

        return array_values($clean);
    }

    private function acceptedPartnerId(string $userId, string $requestedPartnerId): ?string
    {
        if (!Schema::hasTable('partner_connections')) {
            return null;
        }
        if (CurrentUserResolver::isGuestSubject($userId)) {
            return null;
        }

        $query = DB::table('partner_connections')
            ->where(function ($parties) use ($userId): void {
                $parties->where('user_id', $userId)
                    ->orWhere('partner_user_id', $userId);
            })
            ->whereRaw('lower(status) in (?, ?)', ['connected', 'accepted'])
            ->orderByDesc('updated_at');

        if ($requestedPartnerId !== '') {
            if ($requestedPartnerId === $userId || CurrentUserResolver::isGuestSubject($requestedPartnerId)) {
                return null;
            }
            $query->where(function ($match) use ($userId, $requestedPartnerId): void {
                $match->where(function ($forward) use ($userId, $requestedPartnerId): void {
                    $forward->where('user_id', $userId)->where('partner_user_id', $requestedPartnerId);
                })->orWhere(function ($reverse) use ($userId, $requestedPartnerId): void {
                    $reverse->where('user_id', $requestedPartnerId)->where('partner_user_id', $userId);
                });
            });
        }

        $row = $query->first();
        if ($row === null) {
            return null;
        }

        $owner = (string) $row->user_id;
        $partner = trim((string) ($row->partner_user_id ?? ''));
        $other = $owner === $userId ? $partner : $owner;
        if ($other === '' || $other === $userId || CurrentUserResolver::isGuestSubject($other)) {
            return null;
        }

        return $other;
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    private function savedHabitDefinitions(?object $settings): array
    {
        $decoded = is_string($settings->custom_habits ?? null)
            ? json_decode((string) $settings->custom_habits, true)
            : ($settings->custom_habits ?? []);
        if (!is_array($decoded)) {
            return [];
        }
        $habits = [];
        foreach ($decoded as $item) {
            if (is_string($item) && trim($item) !== '') {
                $habits[] = ['id' => trim($item)];
                continue;
            }
            if (is_array($item)) {
                $habits[] = $item;
            }
        }

        return $habits;
    }

    /**
     * @return array<int, string>
     */
    private function idsFromJson(mixed $value): array
    {
        $decoded = is_string($value) ? json_decode($value, true) : $value;
        if (!is_array($decoded)) {
            return [];
        }
        $ids = [];
        foreach ($decoded as $item) {
            if (is_string($item) && trim($item) !== '') {
                $ids[] = trim($item);
                continue;
            }
            if (is_array($item)) {
                $id = trim((string) ($item['id'] ?? $item['habit_id'] ?? ''));
                if ($id !== '') {
                    $ids[] = $id;
                }
            }
        }

        return $ids;
    }

    /**
     * @return array{balance: int, earned: int, spent: int, rewards: array<int, array{id: string, name: string, cost_points: int}>, redemptions: array<int, array{id: string, reward_id: string, reward_name: string|null, cost_points: int, redeemed_at: string|null}>}
     */
    private function rewardPayload(string $userId): array
    {
        $earned = $this->earnedFor($userId);
        $spent = $this->spentFor($userId);
        $hasFavoriteCol = Schema::hasColumn('user_reward_items', 'is_favorite');
        $rewardsQuery = DB::table('user_reward_items')->where('user_id', $userId);
        if ($hasFavoriteCol) {
            $rewardsQuery->orderByDesc('is_favorite');
        }
        $rewards = $rewardsQuery
            ->orderBy('name')
            ->get()
            ->map(static fn (object $row): array => [
                'id' => (string) $row->id,
                'name' => (string) $row->name,
                'cost_points' => (int) $row->cost_points,
                'is_favorite' => (bool) ($row->is_favorite ?? false),
                'kind' => in_array($row->kind ?? null, ['rest', 'active'], true) ? (string) $row->kind : null,
            ])
            ->all();
        $catalogNames = array_column($rewards, 'name', 'id');
        $redemptions = DB::table('user_reward_redemptions')
            ->where('user_id', $userId)
            ->orderByDesc('redeemed_at')
            ->get()
            ->map(static fn (object $row): array => [
                'id' => (string) $row->id,
                'reward_id' => (string) $row->reward_id,
                'reward_name' => $row->reward_name ?? $catalogNames[$row->reward_id] ?? null,
                'cost_points' => (int) $row->cost_points,
                'redeemed_at' => $row->redeemed_at === null ? null : Carbon::parse($row->redeemed_at, 'UTC')->toIso8601ZuluString(),
            ])
            ->all();

        return [
            'balance' => max(0, $earned - $spent),
            'earned' => $earned,
            'spent' => $spent,
            'rewards' => $rewards,
            'redemptions' => $redemptions,
        ];
    }

    private const PARTNER_SIGNAL_LABELS = [
        'check_in' => 'Checking in — no rush today.',
        'nice_work' => 'Nice work',
        'cheering' => 'Cheering you on',
        'with_you' => 'Right there with you',
        'weekly_check_in' => 'Checked in for the week',
    ];

    public function getPartnerPreferences(Request $request): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        return response()->json([
            'partner_nudges_enabled' => $this->partnerNudgesEnabled($userId),
        ]);
    }

    public function updatePartnerPreferences(Request $request): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        if (!$request->exists('partner_nudges_enabled')) {
            return response()->json(['error' => 'partner_nudges_enabled is required'], 422);
        }
        $raw = $request->input('partner_nudges_enabled');
        $parsed = is_bool($raw)
            ? $raw
            : (is_array($raw) || is_object($raw) ? null : filter_var($raw, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE));
        if ($parsed === null) {
            return response()->json(['error' => 'partner_nudges_enabled must be a boolean'], 422);
        }

        if (Schema::hasTable('user_settings') && Schema::hasColumn('user_settings', 'partner_nudges_enabled')) {
            $exists = DB::table('user_settings')->where('user_id', $userId)->exists();
            if ($exists) {
                DB::table('user_settings')
                    ->where('user_id', $userId)
                    ->update(['partner_nudges_enabled' => $parsed]);
            } else {
                DB::table('user_settings')->insert([
                    'user_id' => $userId,
                    'partner_nudges_enabled' => $parsed,
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            }
        }

        return response()->json(['partner_nudges_enabled' => $parsed]);
    }

    public function showPartnerSignals(Request $request): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        $partnerId = $this->acceptedPartnerId($userId, '');
        $prefs = $this->partnerNudgesEnabled($userId);
        if ($partnerId === null) {
            return response()->json([
                'connected' => false,
                'partner_nudges_enabled' => $prefs,
                'partner_status' => null,
                'incoming' => [],
                'sent' => [],
            ]);
        }

        $myDay = PartnerDay::current($userId);
        $partnerDay = PartnerDay::current($partnerId);
        $incoming = [];
        $sent = [];
        if (Schema::hasTable('partner_signals')) {
            $incoming = DB::table('partner_signals')
                ->where('recipient_id', $userId)
                ->where('sender_id', $partnerId)
                ->where('day_key', $myDay['date'])
                ->whereNull('dismissed_at')
                ->orderByDesc('updated_at')
                ->get()
                ->map(static fn (object $row): array => [
                    'id' => (string) $row->id,
                    'kind' => (string) $row->kind,
                    'code' => (string) $row->code,
                    'label' => self::PARTNER_SIGNAL_LABELS[(string) $row->code] ?? 'Partner note',
                    'day_key' => (string) $row->day_key,
                ])
                ->all();

            $sent = DB::table('partner_signals')
                ->where('sender_id', $userId)
                ->where('recipient_id', $partnerId)
                ->where('day_key', $partnerDay['date'])
                ->get()
                ->map(static fn (object $row): array => [
                    'id' => (string) $row->id,
                    'kind' => (string) $row->kind,
                    'code' => (string) $row->code,
                    'label' => self::PARTNER_SIGNAL_LABELS[(string) $row->code] ?? 'Partner note',
                    'day_key' => (string) $row->day_key,
                ])
                ->all();
        }

        return response()->json([
            'connected' => true,
            'partner_nudges_enabled' => $prefs,
            'date' => $myDay['date'],
            'partner_date' => $partnerDay['date'],
            'partner_status' => $partnerDay['status'],
            'incoming' => $incoming,
            'sent' => $sent,
        ])->header('Cache-Control', 'private, no-store');
    }

    public function sendPartnerSignal(Request $request): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }

        $kind = strtolower(trim((string) $request->input('kind', '')));
        $code = strtolower(trim((string) $request->input('code', '')));
        $validReactionCodes = ['nice_work', 'cheering', 'with_you'];
        if (
            !($kind === 'nudge' && $code === 'check_in')
            && !($kind === 'weekly' && $code === 'weekly_check_in')
            && !($kind === 'reaction' && in_array($code, $validReactionCodes, true))
        ) {
            return response()->json(['error' => 'Invalid signal kind or code'], 422);
        }

        $partnerId = $this->acceptedPartnerId($userId, '');
        if ($partnerId === null) {
            return response()->json(['error' => 'Forbidden'], 403);
        }

        $partnerDay = PartnerDay::current($partnerId);
        if ($kind === 'reaction' && $partnerDay['status'] !== 'kept') {
            return response()->json(['error' => 'Encouragement reactions are available once your partner marks Kept today.'], 422);
        }
        if ($kind === 'nudge' && $partnerDay['status'] !== 'not_yet') {
            return response()->json(['error' => 'Your partner has already checked in today.'], 422);
        }

        if (!Schema::hasTable('partner_signals')) {
            return response()->json(['error' => 'Signals are unavailable right now.'], 503);
        }

        $existing = DB::table('partner_signals')
            ->where('sender_id', $userId)
            ->where('recipient_id', $partnerId)
            ->where('day_key', $partnerDay['date'])
            ->where('kind', $kind)
            ->first();

        if (($kind === 'nudge' || $kind === 'weekly') && $existing !== null) {
            $message = $kind === 'weekly'
                ? 'You already sent a weekly check-in today.'
                : 'You already sent a nudge today.';

            return response()->json(['error' => $message], 429);
        }

        $signalId = $existing !== null ? (string) $existing->id : (string) Str::uuid();
        $codeChanged = $existing === null || (string) $existing->code !== $code;
        if ($existing === null) {
            $connectionId = DB::table('partner_connections')
                ->where(function ($match) use ($userId, $partnerId): void {
                    $match->where(function ($parties) use ($userId, $partnerId): void {
                        $parties->where('user_id', $userId)->where('partner_user_id', $partnerId);
                    })->orWhere(function ($parties) use ($userId, $partnerId): void {
                        $parties->where('user_id', $partnerId)->where('partner_user_id', $userId);
                    });
                })
                ->whereRaw('lower(status) in (?, ?)', ['connected', 'accepted'])
                ->value('id');
            DB::table('partner_signals')->insert([
                'id' => $signalId,
                'connection_id' => $connectionId ? (string) $connectionId : null,
                'sender_id' => $userId,
                'recipient_id' => $partnerId,
                'day_key' => $partnerDay['date'],
                'kind' => $kind,
                'code' => $code,
                'dismissed_at' => null,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        } else {
            DB::table('partner_signals')
                ->where('id', $signalId)
                ->update([
                    'code' => $code,
                    'dismissed_at' => $codeChanged ? null : $existing->dismissed_at,
                    'updated_at' => now(),
                ]);
        }

        if ($codeChanged) {
            $this->maybeSendPartnerPush($partnerId, $kind);
        }

        return response()->json([
            'success' => true,
            'signal' => [
                'id' => $signalId,
                'kind' => $kind,
                'code' => $code,
                'label' => self::PARTNER_SIGNAL_LABELS[$code],
                'day_key' => $partnerDay['date'],
            ],
        ]);
    }

    public function dismissPartnerSignal(Request $request, string $id): JsonResponse
    {
        $userId = $this->actor($request);
        if ($userId instanceof JsonResponse) {
            return $userId;
        }
        if (!Schema::hasTable('partner_signals')) {
            return response()->json(['error' => 'Signal not found'], 404);
        }

        $signal = DB::table('partner_signals')->where('id', $id)->first();
        if ($signal === null) {
            return response()->json(['error' => 'Signal not found'], 404);
        }
        if ((string) $signal->recipient_id !== $userId) {
            return response()->json(['error' => 'Forbidden'], 403);
        }

        DB::table('partner_signals')
            ->where('id', $id)
            ->update(['dismissed_at' => now(), 'updated_at' => now()]);

        return response()->json(['success' => true]);
    }

    private function partnerNudgesEnabled(string $userId): bool
    {
        if (!Schema::hasTable('user_settings') || !Schema::hasColumn('user_settings', 'partner_nudges_enabled')) {
            return false;
        }

        return (bool) DB::table('user_settings')
            ->where('user_id', $userId)
            ->value('partner_nudges_enabled');
    }

    private function maybeSendPartnerPush(string $recipientId, string $kind): void
    {
        if (!$this->partnerNudgesEnabled($recipientId)) {
            return;
        }
        try {
            $settings = DB::table('user_settings')->where('user_id', $recipientId)->first();
            $prefs = ReminderPreferences::normalize($settings->reminder_preferences ?? null);
            $zone = ReminderPreferences::resolveTimeZone($settings->time_zone ?? null);
            $localNow = Carbon::now('UTC')->setTimezone($zone);
            $minute = (int) $localNow->format('G') * 60 + (int) $localNow->format('i');
            if (ReminderPreferences::isMinuteInQuietHours($minute, $prefs['quietEnabled'], $prefs['quietStart'], $prefs['quietEnd'])) {
                return;
            }
            $push = app(WebPushService::class);
            if (!$push->isConfigured()) {
                return;
            }
            $body = $kind === 'weekly'
                ? 'Your partner checked in for the week.'
                : ($kind === 'nudge'
                    ? 'Your partner sent a gentle check-in.'
                    : 'Your partner sent encouragement.');
            $push->sendToUser($recipientId, [
                'title' => 'Habuilt',
                'body' => $body,
                'url' => '/',
                'tag' => 'habuilt-partner-signal',
            ]);
        } catch (\Throwable) {
            // Optional push delivery must never fail the API request.
        }
    }

    private function lockCallerRows(string $table, string $userId, string $column, string $driver): void
    {
        if (!Schema::hasTable($table)) {
            return;
        }

        $query = DB::table($table)->where('user_id', $userId)->select($column);
        if ($driver !== 'sqlite') {
            $query->lockForUpdate();
        }
        $query->get();
    }

    private function balanceFor(string $userId): int
    {
        return max(0, $this->earnedFor($userId) - $this->spentFor($userId));
    }

    private function earnedFor(string $userId): int
    {
        if (!Schema::hasTable('habit_check_ins')) {
            return 0;
        }

        return (int) DB::table('habit_check_ins')->where('user_id', $userId)->sum('points');
    }

    private function spentFor(string $userId): int
    {
        if (!Schema::hasTable('user_reward_redemptions')) {
            return 0;
        }

        return (int) DB::table('user_reward_redemptions')->where('user_id', $userId)->sum('cost_points');
    }

    private function rewardOwnedBySomeoneElse(string $id, string $userId): bool
    {
        $row = DB::table('user_reward_items')->where('id', $id)->first();

        return $row !== null && (string) $row->user_id !== $userId;
    }

    private function dayKey(Request $request): string
    {
        $candidate = trim((string) ($request->input('date') ?: $request->query('date', '')));
        if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $candidate) === 1) {
            $parsed = \DateTimeImmutable::createFromFormat('Y-m-d', $candidate);
            if ($parsed instanceof \DateTimeImmutable && $parsed->format('Y-m-d') === $candidate) {
                return $candidate;
            }
        }

        return now()->toDateString();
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
