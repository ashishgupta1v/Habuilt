<?php

declare(strict_types=1);

use App\Services\Review\HabitScheduleHistory;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('user_settings', function (Blueprint $table): void {
            $table->json('habit_schedule_history')->nullable();
        });
        DB::table('user_settings')->whereNotNull('custom_habits')->chunkById(200, function ($settings): void {
            foreach ($settings as $row) {
                $definitions = json_decode((string) $row->custom_habits, true);
                if (!is_array($definitions)) {
                    continue;
                }
                DB::table('user_settings')->where('user_id', $row->user_id)->whereNull('habit_schedule_history')
                    ->update(['habit_schedule_history' => json_encode(HabitScheduleHistory::record($row, $definitions), JSON_THROW_ON_ERROR)]);
            }
        }, 'user_id');
    }

    public function down(): void
    {
        Schema::table('user_settings', function (Blueprint $table): void {
            $table->dropColumn('habit_schedule_history');
        });
    }
};
