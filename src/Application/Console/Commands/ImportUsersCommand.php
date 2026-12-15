<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Services\Auth\SupabaseUserImporter;
use Illuminate\Console\Command;

final class ImportUsersCommand extends Command
{
    protected $signature = 'habuilt:import-users {file : Path to JSON export from auth.users}';

    protected $description = 'Import exported users (UUID, email, bcrypt password hash, verified timestamp, Google identity) into Habuilt.';

    public function handle(SupabaseUserImporter $importer): int
    {
        return $importer->run((string) $this->argument('file'), $this);
    }
}
