<?php

declare(strict_types=1);

namespace Tests\Feature;

use Illuminate\Support\Facades\DB;
use Tests\TestCase;

final class ApplicationReadinessTest extends TestCase
{
    public function test_readiness_distinguishes_a_database_failure_from_app_liveness_and_recovers(): void
    {
        config([
            'database.default' => 'sqlite',
            'database.connections.sqlite.url' => null,
            'database.connections.sqlite.database' => base_path('tests/fixtures/missing-readiness-database.sqlite'),
        ]);
        DB::purge('sqlite');

        $this->getJson('/api/health')->assertOk()->assertJsonPath('status', 'healthy');
        $this->getJson('/api/ready')
            ->assertStatus(503)
            ->assertExactJson(['status' => 'unavailable'])
            ->assertHeaderContains('Cache-Control', 'no-store');

        config(['database.connections.sqlite.database' => ':memory:']);
        DB::purge('sqlite');

        $this->getJson('/api/ready')
            ->assertOk()
            ->assertExactJson(['status' => 'ready'])
            ->assertHeaderContains('Cache-Control', 'no-store');
    }
}
