<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasTable('user_focus_readings')) {
            Schema::create('user_focus_readings', function (Blueprint $table): void {
                $table->string('id')->primary();
                $table->string('focus_goal_id')->index();
                $table->string('user_id')->index();
                $table->date('recorded_on');
                $table->decimal('value', 14, 2);
                $table->timestamp('created_at')->nullable();

                $table->foreign('focus_goal_id')
                    ->references('id')
                    ->on('user_focus_goals')
                    ->onDelete('cascade');
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('user_focus_readings');
    }
};
