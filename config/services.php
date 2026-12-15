<?php

return [
    'postmark' => [
        'token' => env('POSTMARK_TOKEN'),
    ],

    'resend' => [
        'key' => env('RESEND_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'auth' => [
        'jwt_secret' => env('AUTH_JWT_SECRET') ?: env('SUPABASE_JWT_SECRET', ''),
        'access_ttl' => (int) env('AUTH_ACCESS_TTL', 3600),
        'refresh_ttl_days' => (int) env('AUTH_REFRESH_TTL_DAYS', 30),
    ],

    'google' => [
        'client_id' => env('GOOGLE_CLIENT_ID', ''),
        'client_secret' => env('GOOGLE_CLIENT_SECRET', ''),
        'redirect_uri' => env('GOOGLE_REDIRECT_URI', ''),
    ],

    'zoeticoach' => [
        'api_url' => env('ZOETICOACH_API_URL', ''),
        'api_key' => env('ZOETICOACH_API_KEY', ''),
    ],

    'sentry' => [
        'dsn' => env('SENTRY_LARAVEL_DSN', env('SENTRY_DSN', '')),
        'environment' => env('APP_ENV', 'production'),
        'traces_sample_rate' => (float) env('SENTRY_TRACES_SAMPLE_RATE', 1.0),
    ],
];
