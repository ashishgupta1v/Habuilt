<?php

declare(strict_types=1);

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

final class AppearancePreferencesTest extends TestCase
{
    use RefreshDatabase;

    private function seedUserAndToken(
        string $id = '11111111-7777-4777-8777-111111111111',
        string $email = 'appearance@example.com'
    ): string {
        $now = now()->utc();
        DB::table('users')->insert([
            'id' => $id,
            'email' => $email,
            'email_verified_at' => $now,
            'password' => Hash::make('secret123'),
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        return (string) $this->postJson('/api/auth/login', [
            'email' => $email,
            'password' => 'secret123',
        ])->assertOk()->json('access_token');
    }

    public function test_migration_adds_appearance_preferences_column(): void
    {
        $this->assertTrue(Schema::hasColumn('user_settings', 'appearance_preferences'));
    }

    public function test_appearance_endpoints_require_auth_validate_and_preserve_updated_at(): void
    {
        $this->getJson('/api/user-settings/appearance')->assertStatus(401);
        $this->postJson('/api/user-settings/appearance', ['themeMode' => 'dark'])->assertStatus(401);

        $userId = '11111111-7777-4777-8777-111111111111';
        $token = $this->seedUserAndToken($userId);

        // Default unconfigured response
        $this->withHeader('Authorization', 'Bearer '.$token)
            ->getJson('/api/user-settings/appearance')
            ->assertOk()
            ->assertJson([
                'configured' => false,
                'preferences' => [
                    'themeMode' => 'light',
                    'highContrast' => false,
                    'textSize' => 'md',
                ],
            ]);

        // Seed habit list first so we can verify updated_at is not touched by appearance updates.
        $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/user-settings', [
                'user_id' => $userId,
                'custom_habits' => [['id' => 'walk', 'name' => 'Walk', 'points' => 1, 'scheduleType' => 'daily']],
                'weekly_reviews' => ['listSaved' => true],
            ])->assertOk();
        $beforeUpdatedAt = DB::table('user_settings')->where('user_id', $userId)->value('updated_at');

        // Reject invalid enum values
        $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/user-settings/appearance', ['themeMode' => 'oled'])
            ->assertStatus(422);
        $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/user-settings/appearance', ['textSize' => 'xxl'])
            ->assertStatus(422);

        // Save valid preferences
        $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/user-settings/appearance', [
                'themeMode' => 'dark',
                'highContrast' => true,
                'textSize' => 'xl',
            ])
            ->assertOk()
            ->assertJson([
                'success' => true,
                'preferences' => [
                    'themeMode' => 'dark',
                    'highContrast' => true,
                    'textSize' => 'xl',
                ],
            ]);

        // Partial update merges with existing saved values
        $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/user-settings/appearance', [
                'textSize' => 'lg',
            ])
            ->assertOk()
            ->assertJson([
                'success' => true,
                'preferences' => [
                    'themeMode' => 'dark',
                    'highContrast' => true,
                    'textSize' => 'lg',
                ],
            ]);

        // Concurrency token updated_at stays intact!
        $afterUpdatedAt = DB::table('user_settings')->where('user_id', $userId)->value('updated_at');
        $this->assertSame($beforeUpdatedAt, $afterUpdatedAt);

        // Exposed via GET /api/user-settings/appearance, GET /api/user-settings, and /api/account-export
        $this->withHeader('Authorization', 'Bearer '.$token)
            ->getJson('/api/user-settings/appearance')
            ->assertOk()
            ->assertJson([
                'configured' => true,
                'preferences' => ['themeMode' => 'dark', 'highContrast' => true, 'textSize' => 'lg'],
            ]);

        $settings = $this->withHeader('Authorization', 'Bearer '.$token)
            ->getJson('/api/user-settings')
            ->assertOk()
            ->json();
        $this->assertSame(['themeMode' => 'dark', 'highContrast' => true, 'textSize' => 'lg'], $settings['appearance_preferences']);

        $export = $this->withHeader('Authorization', 'Bearer '.$token)
            ->getJson('/api/account-export')
            ->assertOk()
            ->json();
        $this->assertStringContainsString('"themeMode":"dark"', (string) ($export['app']['user_settings']['appearance_preferences'] ?? ''));
    }
}
