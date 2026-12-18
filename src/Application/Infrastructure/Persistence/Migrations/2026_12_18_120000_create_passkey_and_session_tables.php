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
        if (Schema::hasTable('auth_refresh_tokens')) {
            Schema::table('auth_refresh_tokens', function (Blueprint $table): void {
                if (!Schema::hasColumn('auth_refresh_tokens', 'family_id')) {
                    $table->string('family_id', 64)->nullable()->index();
                }
                if (!Schema::hasColumn('auth_refresh_tokens', 'client_type')) {
                    $table->string('client_type', 24)->default('web');
                }
                if (!Schema::hasColumn('auth_refresh_tokens', 'device_label')) {
                    $table->string('device_label', 120)->nullable();
                }
                if (!Schema::hasColumn('auth_refresh_tokens', 'auth_method')) {
                    $table->string('auth_method', 24)->default('password');
                }
                if (!Schema::hasColumn('auth_refresh_tokens', 'session_started_at')) {
                    $table->timestamp('session_started_at')->nullable();
                }
            });

            DB::table('auth_refresh_tokens')
                ->whereNull('family_id')
                ->update([
                    'family_id' => DB::raw('id'),
                    'session_started_at' => DB::raw('created_at'),
                ]);
        }

        if (Schema::hasTable('users') && !Schema::hasColumn('users', 'passkey_step_up')) {
            Schema::table('users', function (Blueprint $table): void {
                $table->boolean('passkey_step_up')->default(false);
            });
        }

        if (!Schema::hasTable('user_passkeys')) {
            Schema::create('user_passkeys', function (Blueprint $table): void {
                $table->string('id', 64)->primary();
                $table->string('user_id', 64)->index();
                $table->string('credential_id', 512)->unique();
                $table->text('public_key_credential_source');
                $table->string('label', 120);
                $table->string('aaguid', 64)->nullable();
                $table->json('transports')->nullable();
                $table->boolean('backup_eligible')->default(false);
                $table->boolean('backup_state')->default(false);
                $table->unsignedBigInteger('sign_count')->default(0);
                $table->timestamp('last_used_at')->nullable();
                $table->timestamps();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('user_passkeys');

        if (Schema::hasTable('users') && Schema::hasColumn('users', 'passkey_step_up')) {
            Schema::table('users', function (Blueprint $table): void {
                $table->dropColumn('passkey_step_up');
            });
        }

        if (Schema::hasTable('auth_refresh_tokens')) {
            $dropCols = array_values(array_filter(
                ['family_id', 'client_type', 'device_label', 'auth_method', 'session_started_at'],
                static fn (string $col): bool => Schema::hasColumn('auth_refresh_tokens', $col),
            ));
            if ($dropCols !== []) {
                Schema::table('auth_refresh_tokens', function (Blueprint $table) use ($dropCols): void {
                    $table->dropColumn($dropCols);
                });
            }
        }
    }
};
