<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const INDEX_NAME = 'habit_check_ins_user_completed_on_idx';

    public function up(): void
    {
        if (!Schema::hasTable('habit_check_ins') || Schema::hasIndex('habit_check_ins', self::INDEX_NAME)) {
            return;
        }

        Schema::table('habit_check_ins', function (Blueprint $table): void {
            $table->index(['user_id', 'completed_on'], self::INDEX_NAME);
        });
    }

    public function down(): void
    {
        if (!Schema::hasTable('habit_check_ins') || !Schema::hasIndex('habit_check_ins', self::INDEX_NAME)) {
            return;
        }

        Schema::table('habit_check_ins', function (Blueprint $table): void {
            $table->dropIndex(self::INDEX_NAME);
        });
    }
};
