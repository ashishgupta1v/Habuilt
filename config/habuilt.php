<?php

return [
    'demo_user_id' => env('HABUILT_DEMO_USER_ID', '01JQ7M2X4V8K3P6R9T1W5Y7ZAB'),

    'web_push' => [
        'subject' => env('VAPID_SUBJECT', 'mailto:support@habuilt.com'),
        'public_key' => env('VAPID_PUBLIC_KEY', ''),
        'private_key' => env('VAPID_PRIVATE_KEY', ''),
        'action_secret' => env('WEB_PUSH_ACTION_SECRET', ''),
    ],

    'webauthn' => [
        'rp_name' => env('WEBAUTHN_RP_NAME', 'Habuilt'),
        'rp_id' => env('WEBAUTHN_RP_ID', ''),
        'allowed_origins' => array_values(array_filter(array_map(
            'trim',
            explode(',', (string) env('WEBAUTHN_ALLOWED_ORIGINS', '')),
        ))),
    ],

    'default_habits' => [
        ['name' => '4:00 AM Wake Up & Hydrate', 'points' => 3],
        ['name' => 'Exercise (HIIT)', 'points' => 2],
        ['name' => 'Deep Work Marathon', 'points' => 3],
        ['name' => 'Care Protocol + Juice/Tea', 'points' => 1],
        ['name' => 'Office Work', 'points' => 1],
        ['name' => '20-20-20 Eye Breaks (Health)', 'points' => 1],
        ['name' => 'Exercise & DHT Rinse (Stress/Hair)', 'points' => 3],
        ['name' => 'Dinner Stop by 7:00 PM (Cure)', 'points' => 2],
        ['name' => 'Limit Phone usage', 'points' => 2],
        ['name' => 'Read 1 page of any book', 'points' => 1],
        ['name' => 'Left-Side Sleep Rule (9:00 PM)', 'points' => 1],
    ],
];
