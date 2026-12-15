<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasTable('users')) {
            Schema::create('users', function (Blueprint $table): void {
                $table->string('id', 64)->primary();
                $table->string('email', 255)->unique();
                $table->timestamp('email_verified_at')->nullable();
                $table->string('password', 255)->nullable();
                $table->string('google_sub', 255)->nullable()->unique();
                $table->json('user_metadata')->nullable();
                $table->timestamps();
            });
        }

        if (!Schema::hasTable('auth_refresh_tokens')) {
            Schema::create('auth_refresh_tokens', function (Blueprint $table): void {
                $table->string('id', 64)->primary();
                $table->string('user_id', 64)->index();
                $table->string('token_hash', 64)->unique();
                $table->timestamp('expires_at')->index();
                $table->timestamp('revoked_at')->nullable();
                $table->timestamp('last_used_at')->nullable();
                $table->timestamp('created_at')->nullable();
            });
        }

        if (!Schema::hasTable('auth_action_tokens')) {
            Schema::create('auth_action_tokens', function (Blueprint $table): void {
                $table->string('id', 64)->primary();
                $table->string('purpose', 32)->index();
                $table->string('user_id', 64)->nullable()->index();
                $table->string('email', 255)->nullable()->index();
                $table->string('token_hash', 64)->unique();
                $table->json('payload')->nullable();
                $table->timestamp('expires_at')->index();
                $table->timestamp('consumed_at')->nullable();
                $table->timestamp('created_at')->nullable();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('auth_action_tokens');
        Schema::dropIfExists('auth_refresh_tokens');
        Schema::dropIfExists('users');
    }
};
