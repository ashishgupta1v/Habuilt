<?php

declare(strict_types=1);

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

final class PruneAuthTokensCommand extends Command
{
    protected $signature = 'auth:prune-tokens {--days=7 : Retain expired or consumed tokens for this many days}';

    protected $description = 'Prune expired or revoked refresh and action tokens.';

    public function handle(): int
    {
        $days = max(1, (int) $this->option('days'));
        $cutoff = now()->subDays($days);

        $deletedRefresh = 0;
        if (Schema::hasTable('auth_refresh_tokens')) {
            $deletedRefresh = DB::table('auth_refresh_tokens')
                ->where('expires_at', '<', $cutoff)
                ->orWhere(static function ($query) use ($cutoff): void {
                    $query->whereNotNull('revoked_at')->where('revoked_at', '<', $cutoff);
                })
                ->delete();
        }

        $deletedAction = 0;
        if (Schema::hasTable('auth_action_tokens')) {
            $deletedAction = DB::table('auth_action_tokens')
                ->where('expires_at', '<', $cutoff)
                ->orWhere(static function ($query) use ($cutoff): void {
                    $query->whereNotNull('consumed_at')->where('consumed_at', '<', $cutoff);
                })
                ->delete();
        }

        $this->info(sprintf('Pruned refresh=%d action=%d tokens.', $deletedRefresh, $deletedAction));

        return self::SUCCESS;
    }
}
