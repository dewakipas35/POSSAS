<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Cross-Origin Resource Sharing (CORS) Configuration
    |--------------------------------------------------------------------------
    |
    | Mendukung API v1 (Bearer Sanctum), otorisasi Private Channel WebSocket
    | Reverb (/broadcasting/auth), dan HTTP ETag conditional caching
    | (If-None-Match / If-Modified-Since / exposed ETag header).
    |
    */

    'paths' => [
        'api/*',
        'sanctum/csrf-cookie',
        'broadcasting/auth',
    ],

    'allowed_methods' => ['*'],

    'allowed_origins' => array_values(array_filter(array_map('trim', explode(',', env('CORS_ALLOWED_ORIGINS', 'http://localhost:5173,http://localhost:3000'))))),

    'allowed_origins_patterns' => [],

    'allowed_headers' => [
        'Authorization',
        'Content-Type',
        'Accept',
        'If-None-Match',
        'If-Modified-Since',
        'X-Requested-With',
        'X-Socket-Id',
        'X-CSRF-TOKEN',
        'X-XSRF-TOKEN',
        'Origin',
        'Cache-Control',
        'Pragma',
    ],

    'exposed_headers' => [
        'ETag',
    ],

    'max_age' => 3600,

    'supports_credentials' => false,

];
