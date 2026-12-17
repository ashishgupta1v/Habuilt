<?php

declare(strict_types=1);

namespace App\Jobs;

use App\Services\Push\WebPushService;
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
    ) {
    }

    public function handle(WebPushService $push): void
    {
        if (
            !($this->payload['isGrouped'] ?? false)
            && isset($this->payload['habitId'], $this->payload['completedOn'])
            && Schema::hasTable('habit_check_ins')
        ) {
            $habitId = strtolower(trim((string) $this->payload['habitId']));
            $completedOn = trim((string) $this->payload['completedOn']);
            if ($habitId !== '' && preg_match('/^\d{4}-\d{2}-\d{2}$/', $completedOn) === 1) {
                $alreadyKept = DB::table('habit_check_ins')
                    ->where('user_id', $this->userId)
                    ->whereRaw('LOWER(habit_id) = ?', [$habitId])
                    ->whereDate('completed_on', $completedOn)
                    ->exists();
                if ($alreadyKept) {
                    return;
                }
            }
        }

        $push->sendToUser($this->userId, $this->payload);
    }
}
