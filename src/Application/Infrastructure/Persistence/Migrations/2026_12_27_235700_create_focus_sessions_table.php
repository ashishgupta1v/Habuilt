<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasTable('focus_sessions')) {
            Schema::create('focus_sessions', function (Blueprint $table): void {
                $table->string('id')->primary();
                $table->string('user_id')->index();
                $table->timestamp('started_at');
                $table->timestamp('ended_at')->nullable();
                $table->unsignedInteger('planned_min')->default(25);
                $table->decimal('actual_min', 8, 1)->default(0);
                $table->boolean('completed')->default(false);
                $table->string('habit_id', 120)->nullable();
                $table->string('goal_text', 120)->nullable();
                $table->string('challenge_tag', 16)->nullable();
                $table->string('attention_tag', 16)->nullable();
                $table->timestamps();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('focus_sessions');
    }
};
