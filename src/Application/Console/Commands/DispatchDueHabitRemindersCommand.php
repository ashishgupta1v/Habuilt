<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Jobs\SendWebPushNotification;
use App\Services\Push\PushActionTokenService;
use App\Services\Push\ReminderPreferences;
use App\Services\Push\WebPushService;
use Carbon\CarbonImmutable;
use DateInterval;
use DateTimeImmutable;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

final class DispatchDueHabitRemindersCommand extends Command
{
    protected $signature = 'habuilt:dispatch-reminders';

    protected $description = 'Queue due Web Push habit reminders across user time zones without duplicates';

    public function handle(WebPushService $push, PushActionTokenService $signer): int
    {
        if (
            !$push->isConfigured()
            || !Schema::hasTable('push_subscriptions')
            || !Schema::hasTable('push_dispatches')
            || !Schema::hasTable('user_settings')
        ) {
            return self::SUCCESS;
        }

        $nowUtc = CarbonImmutable::now('UTC')->toDateTimeImmutable();
        $nowEpochMs = $nowUtc->getTimestamp() * 1000;
        $userIds = DB::table('push_subscriptions')->distinct()->pluck('user_id')->all();

        foreach ($userIds as $rawUserId) {
            $userId = trim((string) $rawUserId);
            if ($userId === '') {
                continue;
            }
            $this->processUser($userId, $nowUtc, $nowEpochMs, $signer);
        }

        DB::table('push_dispatches')
            ->where('sent_at', '<', now()->subDays(7))
            ->delete();

        return self::SUCCESS;
    }

    private function processUser(
        string $userId,
        DateTimeImmutable $nowUtc,
        int $nowEpochMs,
        PushActionTokenService $signer,
    ): void {
        $settings = DB::table('user_settings')->where('user_id', $userId)->first();
        if ($settings === null) {
            return;
        }

        $habits = is_string($settings->custom_habits ?? null)
            ? json_decode($settings->custom_habits, true)
            : ($settings->custom_habits ?? []);
        if (!is_array($habits) || $habits === []) {
            return;
        }

        $tz = ReminderPreferences::resolveTimeZone($settings->time_zone ?? null);
        $localNow = $nowUtc->setTimezone($tz);
        $prefs = ReminderPreferences::normalize($settings->reminder_preferences ?? null);
        $completedByDate = $this->completedByDate($userId, $localNow);

        $due = ReminderPreferences::dueItemsForMinute($habits, $prefs, $completedByDate, $localNow, $nowEpochMs);
        if ($due === []) {
            $this->pruneExpiredSnoozes($userId, $prefs, $nowEpochMs);

            return;
        }

        $dispatchKey = $localNow->format('Y-m-d|H:i');
        $claimed = DB::table('push_dispatches')->insertOrIgnore([
            'id' => (string) Str::uuid(),
            'user_id' => $userId,
            'dispatch_key' => $dispatchKey,
            'sent_at' => now(),
        ]);
        if ($claimed !== 1) {
            return;
        }

        $payload = ReminderPreferences::buildPushPayload($due, $prefs, $userId, $signer, $localNow);
        SendWebPushNotification::dispatch($userId, $payload);
        $this->pruneFiredOrExpiredSnoozes($userId, $due, $prefs, $nowEpochMs);
    }

    /**
     * @return array<string, array<string, true>>
     */
    private function completedByDate(string $userId, DateTimeImmutable $localNow): array
    {
        if (!Schema::hasTable('habit_check_ins')) {
            return [];
        }
        $from = $localNow->sub(new DateInterval('P1D'))->format('Y-m-d');
        $to = $localNow->add(new DateInterval('P1D'))->format('Y-m-d');
        $rows = DB::table('habit_check_ins')
            ->where('user_id', $userId)
            ->whereDate('completed_on', '>=', $from)
            ->whereDate('completed_on', '<=', $to)
            ->get(['habit_id', 'completed_on']);

        $byDate = [];
        foreach ($rows as $row) {
            $date = substr((string) ($row->completed_on ?? ''), 0, 10);
            $hid = strtolower(trim((string) ($row->habit_id ?? '')));
            if ($date !== '' && $hid !== '') {
                $byDate[$date][$hid] = true;
            }
        }

        return $byDate;
    }

    /**
     * @param array<int, array{habitId: string, snoozed: bool}> $due
     * @param array<string, mixed> $prefs
     */
    private function pruneFiredOrExpiredSnoozes(string $userId, array $due, array $prefs, int $nowEpochMs): void
    {
        $firedIds = array_column(array_filter($due, static fn (array $item): bool => $item['snoozed']), 'habitId');
        $this->updateSnoozes($userId, $prefs, $nowEpochMs, $firedIds);
    }

    /**
     * @param array<string, mixed> $prefs
     */
    private function pruneExpiredSnoozes(string $userId, array $prefs, int $nowEpochMs): void
    {
        $this->updateSnoozes($userId, $prefs, $nowEpochMs, []);
    }

    /**
     * @param array<string, mixed> $prefs
     * @param array<int, string> $removeIds
     */
    private function updateSnoozes(string $userId, array $prefs, int $nowEpochMs, array $removeIds): void
    {
        $snoozes = $prefs['snoozedUntil'] ?? [];
        if ($snoozes === []) {
            return;
        }
        $cutoffMinute = intdiv($nowEpochMs, 60000);
        $changed = false;
        foreach ($snoozes as $habitId => $entry) {
            $entryMinute = intdiv((int) ($entry['epochMs'] ?? 0), 60000);
            if (in_array((string) $habitId, $removeIds, true) || $entryMinute < $cutoffMinute - 1) {
                unset($snoozes[$habitId]);
                $changed = true;
            }
        }
        if (!$changed) {
            return;
        }
        $prefs['snoozedUntil'] = $snoozes;
        DB::table('user_settings')->where('user_id', $userId)->update([
            'reminder_preferences' => json_encode($prefs, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
        ]);
    }
}
