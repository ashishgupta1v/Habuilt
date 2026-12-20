<?php

declare(strict_types=1);

namespace App\Jobs;

use App\Services\Push\WebPushService;
use App\Services\Push\PushActionTokenService;
use App\Services\Push\ReminderPreferences;
use Carbon\CarbonImmutable;
use DateTimeImmutable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

final class SendWebPushNotification implements ShouldQueue
{
    use Queueable;

    public int $tries = 2;

    /**
     * @param array<string, mixed> $payload
     */
    public function __construct(
        public readonly string $userId,
        public readonly array $payload,
        public readonly ?int $scheduledAt = null,
    ) {
    }

    public function handle(WebPushService $push, PushActionTokenService $signer): void
    {
        $now = CarbonImmutable::now('UTC')->toDateTimeImmutable();
        // Previously queued payloads have no occurrence metadata. Expire them safely.
        $scheduledAt = $this->scheduledAt ?? null;
        if ($scheduledAt === null || $now->getTimestamp() - $scheduledAt > 300 || $scheduledAt > $now->getTimestamp()) {
            return;
        }

        $settings = DB::table('user_settings')->where('user_id', $this->userId)->first();
        if ($settings === null) {
            return;
        }
        $habits = is_string($settings->custom_habits ?? null)
            ? json_decode($settings->custom_habits, true)
            : ($settings->custom_habits ?? []);
        if (!is_array($habits)) {
            return;
        }

        $prefs = ReminderPreferences::normalize($settings->reminder_preferences ?? null);
        $zone = ReminderPreferences::resolveTimeZone($settings->time_zone ?? null);
        $localNow = $now->setTimezone($zone);
        $minute = (int) $localNow->format('G') * 60 + (int) $localNow->format('i');
        if (ReminderPreferences::isMinuteInQuietHours($minute, $prefs['quietEnabled'], $prefs['quietStart'], $prefs['quietEnd'])) {
            return;
        }
        $originalTime = (new DateTimeImmutable('@'.$scheduledAt))->setTimezone($zone);
        $completed = [];
        if (Schema::hasTable('habit_check_ins')) {
            $query = DB::table('habit_check_ins')->where('user_id', $this->userId)
                ->whereIn('completed_on', array_unique(array_column($this->payload, 'date')));
            if (Schema::hasColumn('habit_check_ins', 'completion_tier')) {
                $query->whereRaw("COALESCE(completion_tier, 'full') <> 'partial'");
            }
            $rows = $query->get(['habit_id', 'completed_on']);
            foreach ($rows as $row) {
                $completed[substr((string) $row->completed_on, 0, 10)][strtolower((string) $row->habit_id)] = true;
            }
        }
        $original = [];
        foreach ($this->payload as $item) {
            $key = $item['habitId'].'|'.$item['date'];
            $original[$key] = $item;
            // The dispatch command removes fired snoozes after queuing the occurrence.
            if ($item['snoozed'] && !isset($prefs['snoozedUntil'][$item['habitId']])) {
                $prefs['snoozedUntil'][$item['habitId']] = ['date' => $item['date'], 'epochMs' => $scheduledAt * 1000];
            }
        }
        $due = ReminderPreferences::dueItemsForMinute($habits, $prefs, $completed, $originalTime, $scheduledAt * 1000);
        $due = array_values(array_filter($due, static function (array $item) use ($original): bool {
            $prior = $original[$item['habitId'].'|'.$item['date']] ?? null;

            return $prior !== null && $prior['startTime'] === $item['startTime'] && $prior['snoozed'] === $item['snoozed'] && $prior['leadMinutes'] === $item['leadMinutes'];
        }));
        if ($due === []) {
            return;
        }
        $payload = ReminderPreferences::buildPushPayload($due, $prefs, $this->userId, $signer, $originalTime);
        if (count($due) === 1 && !$due[0]['snoozed']) {
            $elapsedMinutes = intdiv($now->getTimestamp(), 60) - intdiv($scheduledAt, 60);
            $remaining = $due[0]['leadMinutes'] - $elapsedMinutes;
            if ($elapsedMinutes > 0) {
                $payload['body'] = $remaining > 0 ? "Starts in {$remaining} min." : 'Scheduled habit reminder.';
            }
        }
        $push->sendToUser($this->userId, $payload);
    }
}
