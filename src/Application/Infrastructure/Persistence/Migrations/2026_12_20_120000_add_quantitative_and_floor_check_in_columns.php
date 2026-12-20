<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasTable('habit_check_ins')) {
            return;
        }

        Schema::table('habit_check_ins', function (Blueprint $table): void {
            if (!Schema::hasColumn('habit_check_ins', 'progress_value')) {
                $table->decimal('progress_value', 10, 2)->nullable();
            }
            if (!Schema::hasColumn('habit_check_ins', 'target_value')) {
                $table->decimal('target_value', 10, 2)->nullable();
            }
            if (!Schema::hasColumn('habit_check_ins', 'unit')) {
                $table->string('unit', 32)->nullable();
            }
            if (!Schema::hasColumn('habit_check_ins', 'completion_tier')) {
                $table->string('completion_tier', 16)->default('full');
            }
        });
    }

    public function down(): void
    {
        if (!Schema::hasTable('habit_check_ins')) {
            return;
        }

        Schema::table('habit_check_ins', function (Blueprint $table): void {
            foreach (['progress_value', 'target_value', 'unit', 'completion_tier'] as $column) {
                if (Schema::hasColumn('habit_check_ins', $column)) {
                    $table->dropColumn($column);
                }
            }
        });
    }
};
