<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasTable('jobs')) {
            Schema::create('jobs', function (Blueprint $table): void {
                $table->id();
                $table->string('queue')->index();
                $table->longText('payload');
                $table->unsignedTinyInteger('attempts');
                $table->unsignedInteger('reserved_at')->nullable();
                $table->unsignedInteger('available_at');
                $table->unsignedInteger('created_at');
            });
        }

        if (!Schema::hasTable('failed_jobs')) {
            Schema::create('failed_jobs', function (Blueprint $table): void {
                $table->id();
                $table->string('uuid')->unique();
                $table->text('connection');
                $table->text('queue');
                $table->longText('payload');
                $table->longText('exception');
                $table->timestamp('failed_at')->useCurrent();
            });
        }

        if (!Schema::hasTable('push_subscriptions')) {
            Schema::create('push_subscriptions', function (Blueprint $table): void {
                $table->string('id', 64)->primary();
                $table->string('user_id', 64)->index();
                $table->string('endpoint_hash', 64)->unique();
                $table->text('endpoint');
                $table->string('public_key', 255);
                $table->string('auth_token', 255);
                $table->string('content_encoding', 32)->default('aes128gcm');
                $table->string('device_label', 120)->nullable();
                $table->timestamp('last_seen_at')->nullable();
                $table->timestamps();
            });
        }

        if (!Schema::hasTable('push_dispatches')) {
            Schema::create('push_dispatches', function (Blueprint $table): void {
                $table->string('id', 64)->primary();
                $table->string('user_id', 64)->index();
                $table->string('dispatch_key', 120);
                $table->timestamp('sent_at')->index();
                $table->unique(['user_id', 'dispatch_key'], 'push_dispatches_user_key_uniq');
            });
        }

        if (Schema::hasTable('user_settings') && !Schema::hasColumn('user_settings', 'reminder_preferences')) {
            Schema::table('user_settings', function (Blueprint $table): void {
                $table->json('reminder_preferences')->nullable();
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('user_settings') && Schema::hasColumn('user_settings', 'reminder_preferences')) {
            Schema::table('user_settings', function (Blueprint $table): void {
                $table->dropColumn('reminder_preferences');
            });
        }

        Schema::dropIfExists('push_dispatches');
        Schema::dropIfExists('push_subscriptions');
        Schema::dropIfExists('failed_jobs');
        Schema::dropIfExists('jobs');
    }
};
