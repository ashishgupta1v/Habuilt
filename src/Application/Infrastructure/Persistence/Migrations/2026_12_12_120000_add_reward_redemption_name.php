<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasColumn('user_reward_redemptions', 'reward_name')) {
            Schema::table('user_reward_redemptions', function (Blueprint $table): void {
                $table->string('reward_name')->nullable();
            });
        }

        DB::table('user_reward_redemptions')->whereNull('reward_name')->update([
            'reward_name' => DB::raw('(
                SELECT name FROM user_reward_items
                WHERE user_reward_items.id = user_reward_redemptions.reward_id
                  AND user_reward_items.user_id = user_reward_redemptions.user_id
            )'),
        ]);
    }

    public function down(): void
    {
        Schema::table('user_reward_redemptions', function (Blueprint $table): void {
            $table->dropColumn('reward_name');
        });
    }
};
