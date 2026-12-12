<?php

$raw = trim((string) env('TRUSTED_PROXIES', ''));

if ($raw === '') {
    $proxies = null;
} elseif ($raw === '*' || $raw === '**') {
    $proxies = $raw;
} else {
    $proxies = array_values(array_filter(array_map('trim', explode(',', $raw))));
    if (empty($proxies)) {
        $proxies = null;
    }
}

return [
    /*
    |--------------------------------------------------------------------------
    | Trusted Proxies
    |--------------------------------------------------------------------------
    |
    | Daftar IP/CIDR reverse proxy (Nginx, Cloudflare, Load Balancer) yang
    | dipercaya untuk membaca header X-Forwarded-For / X-Forwarded-Proto.
    | Default kosong (null) agar header X-Forwarded-For tidak dapat dipalsukan.
    |
    */
    'proxies' => $proxies,
];
