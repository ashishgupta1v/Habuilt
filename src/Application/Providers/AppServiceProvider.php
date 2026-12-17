<?php

declare(strict_types=1);

namespace App\Providers;

use App\Services\Push\MinishlinkWebPushTransport;
use App\Services\Push\WebPushTransportInterface;
use Illuminate\Support\ServiceProvider;

final class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(WebPushTransportInterface::class, MinishlinkWebPushTransport::class);
    }

    public function boot(): void
    {
    }
}
