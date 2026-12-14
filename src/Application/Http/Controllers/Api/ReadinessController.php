<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use Illuminate\Database\Connection;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use PDO;
use Throwable;

final class ReadinessController
{
    public function __invoke(): JsonResponse
    {
        $name = 'habuilt_readiness';
        $ready = false;

        try {
            $config = DB::connection()->getConfig();
            $config['name'] = $name;
            $config['options'] = array_replace($config['options'] ?? [], [
                PDO::ATTR_TIMEOUT => 2,
                PDO::ATTR_PERSISTENT => false,
            ]);
            $probe = DB::build($config);

            $probe->transaction(static function (Connection $connection): void {
                if ($connection->getDriverName() === 'pgsql') {
                    $connection->statement("SET LOCAL statement_timeout = '1500ms'");
                }
                $connection->selectOne('SELECT 1', [], false);
            });
            $ready = true;
        } catch (Throwable) {
            // Readiness responses must not expose connection settings or errors.
        } finally {
            DB::purge($name);
        }

        return response()->json(
            ['status' => $ready ? 'ready' : 'unavailable'],
            $ready ? 200 : 503,
            ['Cache-Control' => 'no-store'],
        );
    }
}
