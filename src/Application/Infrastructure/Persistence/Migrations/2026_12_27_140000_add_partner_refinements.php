<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('partner_connections') && !Schema::hasColumn('partner_connections', 'expires_at')) {
            Schema::table('partner_connections', function (Blueprint $table): void {
                $table->timestamp('expires_at')->nullable();
            });
        }

        if (Schema::hasTable('user_settings') && !Schema::hasColumn('user_settings', 'partner_nudges_enabled')) {
            Schema::table('user_settings', function (Blueprint $table): void {
                $table->boolean('partner_nudges_enabled')->default(false);
            });
        }

        if (!Schema::hasTable('partner_signals')) {
            Schema::create('partner_signals', function (Blueprint $table): void {
                $table->string('id')->primary();
                $table->string('connection_id')->nullable()->index();
                $table->string('sender_id')->index();
                $table->string('recipient_id')->index();
                $table->string('day_key', 10);
                $table->string('kind', 16);
                $table->string('code', 32);
                $table->timestamp('dismissed_at')->nullable();
                $table->timestamp('created_at')->nullable();
                $table->timestamp('updated_at')->nullable();
                $table->unique(['sender_id', 'recipient_id', 'day_key', 'kind'], 'partner_signals_daily_unique');
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('partner_signals');

        if (Schema::hasTable('user_settings') && Schema::hasColumn('user_settings', 'partner_nudges_enabled')) {
            Schema::table('user_settings', function (Blueprint $table): void {
                $table->dropColumn('partner_nudges_enabled');
            });
        }

        if (Schema::hasTable('partner_connections') && Schema::hasColumn('partner_connections', 'expires_at')) {
            Schema::table('partner_connections', function (Blueprint $table): void {
                $table->dropColumn('expires_at');
            });
        }
    }
};
