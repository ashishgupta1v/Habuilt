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
        if (!Schema::hasTable('user_settings')) {
            return;
        }

        if (!Schema::hasColumn('user_settings', 'created_at')) {
            Schema::table('user_settings', function (Blueprint $table): void {
                $table->timestampTz('created_at')->nullable();
            });
        }

        if (DB::getDriverName() === 'pgsql' && Schema::hasColumn('user_settings', 'updated_at')) {
            DB::statement('ALTER TABLE user_settings ALTER COLUMN updated_at DROP DEFAULT, ALTER COLUMN updated_at DROP NOT NULL');
        }
    }

    public function down(): void
    {
        // Preserves existing rows once timestamps match SpaLedgerGuard.
    }
};
