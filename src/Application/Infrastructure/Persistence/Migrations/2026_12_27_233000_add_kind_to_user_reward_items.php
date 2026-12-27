<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('user_reward_items') && !Schema::hasColumn('user_reward_items', 'kind')) {
            Schema::table('user_reward_items', function (Blueprint $table): void {
                $table->string('kind', 16)->nullable();
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('user_reward_items') && Schema::hasColumn('user_reward_items', 'kind')) {
            Schema::table('user_reward_items', function (Blueprint $table): void {
                $table->dropColumn('kind');
            });
        }
    }
};
