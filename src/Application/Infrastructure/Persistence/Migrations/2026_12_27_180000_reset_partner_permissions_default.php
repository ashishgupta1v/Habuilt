<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (
            DB::connection()->getDriverName() === 'pgsql'
            && Schema::hasTable('partner_connections')
            && Schema::hasColumn('partner_connections', 'permissions')
        ) {
            DB::statement("ALTER TABLE partner_connections ALTER COLUMN permissions SET DEFAULT '{}'::jsonb");
        }
    }

    public function down(): void
    {
        // Leave the safe empty JSON default in place on rollback; server code ignores legacy flags.
    }
};
