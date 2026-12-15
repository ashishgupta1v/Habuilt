<?php

declare(strict_types=1);

use Illuminate\Support\Facades\Schedule;

Schedule::command('auth:prune-tokens')->daily()->withoutOverlapping();
