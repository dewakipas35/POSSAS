<p align="center"><a href="https://laravel.com" target="_blank"><img src="https://raw.githubusercontent.com/laravel/art/master/logo-lockup/5%20SVG/2%20CMYK/1%20Full%20Color/laravel-logolockup-cmyk-red.svg" width="400" alt="Laravel Logo"></a></p>

<p align="center">
<a href="https://github.com/laravel/framework/actions"><img src="https://github.com/laravel/framework/workflows/tests/badge.svg" alt="Build Status"></a>
<a href="https://packagist.org/packages/laravel/framework"><img src="https://img.shields.io/packagist/dt/laravel/framework" alt="Total Downloads"></a>
<a href="https://packagist.org/packages/laravel/framework"><img src="https://img.shields.io/packagist/v/laravel/framework" alt="Latest Stable Version"></a>
<a href="https://packagist.org/packages/laravel/framework"><img src="https://img.shields.io/packagist/l/laravel/framework" alt="License"></a>
</p>

## About Laravel

Laravel is a web application framework with expressive, elegant syntax. We believe development must be an enjoyable and creative experience to be truly fulfilling. Laravel takes the pain out of development by easing common tasks used in many web projects, such as:

- [Simple, fast routing engine](https://laravel.com/docs/routing).
- [Powerful dependency injection container](https://laravel.com/docs/container).
- Multiple back-ends for [session](https://laravel.com/docs/session) and [cache](https://laravel.com/docs/cache) storage.
- Expressive, intuitive [database ORM](https://laravel.com/docs/eloquent).
- Database agnostic [schema migrations](https://laravel.com/docs/migrations).
- [Robust background job processing](https://laravel.com/docs/queues).
- [Real-time event broadcasting](https://laravel.com/docs/broadcasting).

Laravel is accessible, powerful, and provides tools required for large, robust applications.

## Learning Laravel

Laravel has the most extensive and thorough [documentation](https://laravel.com/docs) and video tutorial library of all modern web application frameworks, making it a breeze to get started with the framework.

You may also try the [Laravel Bootcamp](https://bootcamp.laravel.com), where you will be guided through building a modern Laravel application from scratch.

If you don't feel like reading, [Laracasts](https://laracasts.com) can help. Laracasts contains thousands of video tutorials on a range of topics including Laravel, modern PHP, unit testing, and JavaScript. Boost your skills by digging into our comprehensive video library.

## Laravel Sponsors

We would like to extend our thanks to the following sponsors for funding Laravel development. If you are interested in becoming a sponsor, please visit the [Laravel Partners program](https://partners.laravel.com).

### Premium Partners

- **[Vehikl](https://vehikl.com)**
- **[Tighten Co.](https://tighten.co)**
- **[Kirschbaum Development Group](https://kirschbaumdevelopment.com)**
- **[64 Robots](https://64robots.com)**
- **[Curotec](https://www.curotec.com/services/technologies/laravel)**
- **[DevSquad](https://devsquad.com/hire-laravel-developers)**
- **[Redberry](https://redberry.international/laravel-development)**
- **[Active Logic](https://activelogic.com)**

## Contributing

Thank you for considering contributing to the Laravel framework! The contribution guide can be found in the [Laravel documentation](https://laravel.com/docs/contributions).

## Code of Conduct

In order to ensure that the Laravel community is welcoming to all, please review and abide by the [Code of Conduct](https://laravel.com/docs/contributions#code-of-conduct).

## Security Vulnerabilities

If you discover a security vulnerability within Laravel, please send an e-mail to Taylor Otwell via [taylor@laravel.com](mailto:taylor@laravel.com). All security vulnerabilities will be promptly addressed.

## Deployment & Data Migration Guide (POSSAS)

> **Peluncuran baru (database kosong)?** Ikuti panduan lengkap pada **[docs/LAUNCH-CHECKLIST.md](../docs/LAUNCH-CHECKLIST.md)** (prasyarat `.env`, urutan deploy, pembuatan akun Developer via `php artisan app:create-developer`, `app:preflight`, smoke test 15 menit pertama, dan prosedur pasca-transaksi).

Urutan wajib saat deploy ke server staging/production yang sudah memiliki data lama (sebelum `APP_TIMEZONE=Asia/Jakarta` dan snapshot biaya platform):

1. **Backup penuh database** sebelum melakukan perubahan apa pun.
2. **Aktifkan maintenance mode**:
   ```bash
   php artisan down
   ```
3. **Jalankan migrasi skema**:
   ```bash
   php artisan migrate --force
   ```
4. **Migrasi zona waktu data lama (HANYA untuk DB lama yang sebelumnya menyimpan UTC — sekali jalan)**:
   - **Cara menentukan nilai cutover `--before="Y-m-d H:i:s"` (UTC)**:
     - Ambil waktu UTC tepat saat aplikasi mulai memakai `APP_TIMEZONE=Asia/Jakarta` (misalnya waktu deploy rilis timezone WIB, atau `UTC_TIMESTAMP()` saat maintenance mode baru saja diaktifkan bila sebelumnya produksi masih 100% UTC).
     - Pastikan tidak ada baris pasca-WIB yang memiliki timestamp `< cutover` dengan mengecek baris terbaru pada `sales` dan `journal_entries`.
   - Simulasi terlebih dahulu (perhatikan kolom `recomputed` vs `skipped` pada `journal_entries.date`, serta pastikan `vouchers.valid_from` & `vouchers.valid_to` tidak ikut bergeser):
     ```bash
     php artisan app:shift-datetimes-to-app-timezone --before="2026-12-12 08:00:00" --dry-run
     ```
   - Eksekusi setelah hasil dry-run terverifikasi (wajib dalam maintenance mode `php artisan down`, atau gunakan `--allow-live` khusus staging terkontrol):
     ```bash
     php artisan app:shift-datetimes-to-app-timezone --before="2026-12-12 08:00:00" --confirm
     ```
   - Command ini menulis marker permanen (berisi nilai `--before`) sehingga tidak dapat dijalankan dua kali. **Jangan dijalankan pada database baru yang sejak awal sudah memakai `Asia/Jakarta`.**
   - **Rollback**: Jika hasil tidak sesuai, **restore penuh dari backup database** yang diambil pada langkah 1 (jangan jalankan ulang command).
5. **Backfill snapshot biaya MDR & Platform untuk transaksi gateway lama**:
   - Simulasi terlebih dahulu:
     ```bash
     php artisan sales:backfill-fees --dry-run
     ```
   - Eksekusi:
     ```bash
     php artisan sales:backfill-fees
     ```
6. **Jalankan preflight & cache config**:
   ```bash
   php artisan app:preflight
   php artisan config:cache
   php artisan route:cache
   php artisan up
   ```
7. **Pastikan cron scheduler Laravel aktif** (`* * * * * php artisan schedule:run`) agar pembersihan token Sanctum kedaluwarsa (`sanctum:prune-expired --hours=24`), pembatalan penjualan gateway yatim (`sales:cancel-orphan-gateway-sales`, tiap 5 menit), dan sinkronisasi status pencairan IRIS (`payouts:sync-iris`, tiap 5 menit) berjalan otomatis.
8. **Konfigurasi `TRUSTED_PROXIES` di `.env` (WAJIB bila di belakang Nginx / Cloudflare / Load Balancer)**:
   - Default `TRUSTED_PROXIES` kosong (`null`) agar klien langsung tidak bisa memalsukan `X-Forwarded-For`.
   - Jika server berjalan di belakang reverse proxy (mis. Nginx lokal `127.0.0.1` atau subnet proxy/Cloudflare), WAJIB isi `TRUSTED_PROXIES=127.0.0.1` (atau daftar IP/CIDR proxy dipisah koma) agar `$request->ip()` membaca IP asli klien dan rate limiter per-IP tidak mengunci semua pengguna secara bersamaan. Setelah mengubah `.env`, jalankan ulang `php artisan config:cache`.
9. **Checklist Audit `payment_methods` (`is_gateway = 1` per toko) pasca-migrasi**:
   - Setelah `php artisan migrate --force`, jalankan query pemeriksaan berikut di MySQL/MariaDB untuk memastikan setiap toko hanya menandai metode Midtrans/QRIS dinamis yang benar sebagai `is_gateway = 1` (bukan QRIS Statis/Manual/Offline atau metode kas):
     ```sql
     -- 1) Ringkasan jumlah metode is_gateway = 1 per toko (waspadai toko dengan 0 atau > 1 metode gateway)
     SELECT
         s.id AS store_id,
         s.code AS store_code,
         s.name AS store_name,
         COUNT(pm.id) AS gateway_method_count,
         GROUP_CONCAT(CONCAT(pm.id, ':', pm.name, ' [type=', pm.type, ', sys=', pm.is_system, ', code=', COALESCE(pm.system_code, 'NULL'), ']') SEPARATOR ' | ') AS gateway_methods
     FROM stores s
     LEFT JOIN payment_methods pm
         ON pm.store_id = s.id
         AND pm.is_gateway = 1
     GROUP BY s.id, s.code, s.name
     ORDER BY gateway_method_count DESC, s.id ASC;

     -- 2) Deteksi anomali: metode bertanda is_gateway = 1 yang namanya mengindikasikan statis/manual/offline atau bertipe cash
     SELECT id, store_id, name, type, is_gateway, is_system, system_code, is_active
     FROM payment_methods
     WHERE is_gateway = 1
       AND (
           LOWER(type) = 'cash'
           OR LOWER(name) LIKE '%statis%'
           OR LOWER(name) LIKE '%static%'
           OR LOWER(name) LIKE '%manual%'
           OR LOWER(name) LIKE '%offline%'
       )
     ORDER BY store_id, id;
     ```
   - **Cara memperbaiki anomali data (JANGAN pernah mengedit migrasi lama yang sudah pernah berjalan di produksi):**
     - Karena tabel `migrations` mencatat file migrasi lama sudah tereksekusi, mengedit migrasi lama **tidak akan pernah dijalankan ulang** pada database produksi yang sudah berjalan dan berisiko merusak konsistensi antar-environment.
     - Lakukan koreksi melalui **migrasi data baru yang idempoten** (contoh: `php artisan make:migration fix_store_gateway_payment_methods_flags`) **atau** melalui **Artisan command sekali-jalan terpisah** (dengan opsi `--dry-run`, `--store-id=...`, transaksi `DB::transaction`, dan pencatatan `Log::info`). Contoh pola perbaikan aman di migrasi data / Artisan command terpisah:
       ```php
       DB::transaction(function () use ($targetIds) {
           DB::table('payment_methods')
               ->whereIn('id', $targetIds)
               ->where('is_gateway', true)
               ->update([
                   'is_gateway' => false,
                   'is_system' => false,
                   'system_code' => null,
                   'updated_at' => now(),
               ]);
       });
       ```
     - Setelah koreksi selesai, jalankan ulang query pemeriksaan #1 dan #2 di atas untuk memastikan `gateway_method_count` setiap toko sudah sesuai dan anomali bernilai `0` baris.
10. **Checklist Audit Akun Aset 11xx (`is_cash_account`) pasca-migrasi**:
    - Setelah migrate, periksa log 'akun Aset 11xx ... perlu ditinjau' dan aktifkan is_cash_account manual untuk akun kas/e-wallet kustom.

---

## License

The Laravel framework is open-sourced software licensed under the [MIT license](https://opensource.org/licenses/MIT).
