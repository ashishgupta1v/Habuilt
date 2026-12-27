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
        if (!Schema::hasTable('user_focus_goals')) {
            Schema::create('user_focus_goals', function (Blueprint $table): void {
                $table->string('id')->primary();
                $table->string('user_id')->index();
                $table->string('status', 16)->default('active');
                $table->string('kind', 16)->default('numeric');
                $table->string('title', 120);
                $table->decimal('from_value', 14, 2)->nullable();
                $table->decimal('to_value', 14, 2)->nullable();
                $table->decimal('current_value', 14, 2)->nullable();
                $table->string('unit', 32)->nullable();
                $table->date('started_on');
                $table->date('target_date');
                $table->boolean('ramp_up')->default(false);
                $table->json('linked_habit_ids')->nullable();
                $table->json('milestones_json')->nullable();
                $table->date('completed_on')->nullable();
                $table->timestamps();
            });
        }

        if (DB::getDriverName() === 'pgsql') {
            DB::statement("CREATE UNIQUE INDEX IF NOT EXISTS user_focus_goals_one_active ON user_focus_goals (user_id) WHERE status = 'active'");
        }
    }

    public function down(): void
    {
        if (DB::getDriverName() === 'pgsql') {
            DB::statement('DROP INDEX IF EXISTS user_focus_goals_one_active');
        }
        Schema::dropIfExists('user_focus_goals');
    }
};
