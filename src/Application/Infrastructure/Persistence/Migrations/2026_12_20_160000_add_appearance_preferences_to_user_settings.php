<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('user_settings') && !Schema::hasColumn('user_settings', 'appearance_preferences')) {
            Schema::table('user_settings', function (Blueprint $table): void {
                $table->json('appearance_preferences')->nullable();
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('user_settings') && Schema::hasColumn('user_settings', 'appearance_preferences')) {
            Schema::table('user_settings', function (Blueprint $table): void {
                $table->dropColumn('appearance_preferences');
            });
        }
    }
};
