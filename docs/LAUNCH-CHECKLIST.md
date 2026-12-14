# Checklist Peluncuran Produksi (Launch Checklist) — POSSAS

Dokumen ini adalah panduan operasional peluncuran produksi POSSAS pada **database kosong** (fresh install), sekaligus mencakup prosedur pasca-transaksi nyata, penanganan over-refund, serta rujukan khusus bila di kemudian hari menangani database lama.

> Seluruh nama perintah Artisan dan opsi pada dokumen ini telah diverifikasi langsung terhadap kode `pos-backend/app/Console/Commands/` dan `pos-backend/routes/console.php`.

---

## (a) Prasyarat Environment (`.env` Produksi)

Salin `pos-backend/.env.example` menjadi `pos-backend/.env` dan pastikan seluruh variabel berikut terisi benar sebelum menjalankan `php artisan app:preflight`:

| Variabel | Nilai Produksi yang Disarankan | Catatan & Validasi `app:preflight` |
|---|---|---|
| `APP_ENV` | `production` | Wajib bukan `local` (`app:preflight` gagal jika `local`). |
| `APP_DEBUG` | `false` | Wajib `false` di lingkungan non-local. |
| `APP_KEY` | `base64:...` | Generate dengan `php artisan key:generate --force`. |
| `APP_URL` | `https://api.domain-anda.com` | URL publik HTTPS backend. |
| `APP_TIMEZONE` | `Asia/Jakarta` | Seluruh timestamp & tanggal jurnal memakai WIB. |
| `DB_CONNECTION` | `mysql` atau `mariadb` | **Wajib MySQL >= 8.0 atau MariaDB >= 10.6** (diperiksa lewat `SELECT VERSION()` oleh `app:preflight`). Jangan gunakan `PREFLIGHT_ALLOW_OLD_DB=true` di produksi (khusus lingkungan dev). |
| `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD` | Kredensial DB produksi | Gunakan user DB khusus aplikasi dengan hak akses terbatas ke database aplikasi. |
| `TRUSTED_PROXIES` | IP/CIDR proxy eksplisit (mis. `127.0.0.1` atau subnet Nginx/Cloudflare) | **WAJIB** diisi jika di belakang reverse proxy agar `$request->ip()` dan rate limiter akurat. **Dilarang** memakai wildcard `*` atau `**` (`app:preflight` gagal). |
| `LOG_CHANNEL` / `LOG_STACK` / `LOG_LEVEL` | `stack` / `daily` / `warning` (atau `info`) | Level `warning` sudah cukup menangkap `Log::warning` (termasuk log hardening migrasi) dan `Log::critical` (konflik rekonsiliasi/over-refund). |
| `MIDTRANS_IS_PRODUCTION` | `true` | Aktifkan mode produksi Midtrans. |
| `MIDTRANS_SERVER_KEY`, `MIDTRANS_CLIENT_KEY`, `MIDTRANS_MERCHANT_ID` | Kunci produksi Midtrans Snap | Wajib terisi dan bukan key Sandbox (`SB-Mid-server-*`), `TEST`, atau `DEMO`. |
| `MIDTRANS_IRIS_API_KEY` | API key produksi Midtrans IRIS | Wajib terisi dan non-`TEST`/`DEMO` pada mode produksi untuk pencairan saldo toko otomatis. |
| `MAIL_MAILER`, `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_FROM_ADDRESS`, `MAIL_FROM_NAME` | Driver SMTP / provider nyata (mis. `smtp`, `postmark`, `ses`) | **Dilarang** `log` atau `array` (`app:preflight` gagal dan OTP email ditolak). |
| `WHATSAPP_GATEWAY_URL`, `WHATSAPP_API_TOKEN` | `https://api.fonnte.com/send` & token gateway WA | Opsional bila OTP WhatsApp diaktifkan; bila kosong, OTP WhatsApp tidak terkirim di non-local. |
| `CACHE_STORE` | `database` (pastikan tabel `cache` & `cache_locks` termigrasi) **atau** `redis` (`REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`) | Wajib persisten untuk `Cache::lock` (OTP, registrasi, payout) dan rate limiter. **Dilarang** `null`/`array`; hindari `file` pada multi-worker/container. |
| `SANCTUM_TOKEN_EXPIRATION` | `1440` (24 jam) | Wajib angka `1..43200` menit (tidak boleh kosong/tak terbatas). |
| `CORS_ALLOWED_ORIGINS` | `https://app.domain-anda.com` | Wajib domain produksi persis (dipisah koma bila lebih dari satu); **dilarang** `*`, `localhost`, `127.0.0.1`, `::1`, `0.0.0.0`. |
| `BROADCAST_CONNECTION` & `REVERB_*` | `reverb` (dengan `REVERB_APP_SECRET` acak kuat) atau `log` (mode fallback polling) | Jika memakai `reverb`, `REVERB_APP_SECRET` wajib non-default dan kuat (`app:preflight` gagal bila kosong/lemah di production). |
| `GEMINI_API_KEY` | API key Gemini (opsional) | Diperlukan hanya jika fitur Asisten AI Chatbot diaktifkan. |

Untuk frontend (`pos-frontend/.env.production` atau build env):
- `VITE_POS_BACKEND_URL=https://api.domain-anda.com/api/v1` (atau kosongkan jika frontend & backend berada di domain sama via reverse proxy `/api/v1`).
- `VITE_REVERB_APP_KEY`, `VITE_REVERB_HOST`, `VITE_REVERB_PORT`, `VITE_REVERB_SCHEME=https` (jika Reverb diaktifkan).

---

## (b) Urutan Perintah Peluncuran Database Kosong

Jalankan langkah berikut secara berurutan pada server produksi baru dengan **database kosong**:

1. **Install dependensi backend (tanpa dev dependencies, autoload teroptimasi):**
   ```bash
   cd pos-backend
   composer install --no-dev -o
   ```
2. **Generate `APP_KEY` (jika belum ada di `.env`) dan buat symlink storage:**
   ```bash
   php artisan key:generate --force
   php artisan storage:link
   ```
3. **Build bundle produksi frontend:**
   ```bash
   cd ../pos-frontend
   npm ci
   npm run build
   ```
   *(Sajikan isi direktori `pos-frontend/dist/` melalui Nginx/web server produksi.)*
4. **Jalankan migrasi skema database kosong dan seed role bawaan:**
   ```bash
   cd ../pos-backend
   php artisan migrate --force
   php artisan db:seed --class=RoleSeeder --force
   ```
   > **Penting:** Untuk produksi, jalankan **hanya `RoleSeeder`** (membuat role `Superadmin`, `Kasir`, `Developer`). **Jangan** menjalankan `DatabaseSeeder` / `UserSeeder` di produksi karena `UserSeeder` membuat akun contoh dengan kredensial bawaan (`SuperAdmin@gmail.com` / `Super1234` dan `kasir@gmail.com` / `password123`) tanpa `store_id`.
5. **Buat akun Developer awal secara interaktif (password tidak tampil di layar maupun riwayat shell):**
   ```bash
   php artisan app:create-developer developer@domain-anda.com "Nama Platform Owner"
   ```
   *(Command meminta password & konfirmasi secara interaktif, menegakkan minimal 8 karakter sesuai `PasswordPolicy`, menyetel `store_id = null` dan `email_verified_at`, serta menetapkan role `Developer`.)*
6. **Jalankan pemeriksaan preflight keamanan & versi database:**
   ```bash
   php artisan app:preflight
   ```
   *(Pastikan keluar status `Preflight LULUS!` dengan exit code `0`. Perbaiki seluruh temuan gagal sebelum membuka trafik publik.)*
7. **Cache konfigurasi dan route Laravel:**
   ```bash
   php artisan config:cache
   php artisan route:cache
   ```
8. **Aktifkan cron scheduler Laravel (WAJIB):**
   Tambahkan baris berikut pada crontab user aplikasi (`crontab -e`):
   ```cron
   * * * * * cd /path/to/pos-backend && php artisan schedule:run >> /dev/null 2>&1
   ```
   Scheduler ini menjalankan 3 tugas terjadwal di `routes/console.php`:
   - `sanctum:prune-expired --hours=24` (harian) — membersihkan token Sanctum kedaluwarsa.
   - `sales:cancel-orphan-gateway-sales` (tiap 5 menit, `withoutOverlapping`) — membatalkan transaksi QRIS/gateway `pending` yatim tanpa Snap token > 10 menit dan membebaskan kuota voucher.
   - `payouts:sync-iris` (tiap 5 menit, `withoutOverlapping`) — menyinkronkan status payout `processing` ke Midtrans IRIS.
9. **Konfigurasikan URL Webhook Midtrans** di Dashboard Midtrans Produksi ke:
   `https://api.domain-anda.com/api/v1/midtrans/callback`

---

## (c) Uji Asap 15 Menit Pertama (Post-Launch Smoke Test)

Lakukan verifikasi langsung pasca-peluncuran (gunakan toko uji terpisah yang bisa dinonaktifkan setelah selesai, atau toko pilot pertama):

1. **Login Developer:** Masuk di `/developer/login` menggunakan akun dari `app:create-developer`, pastikan halaman Portal Developer & pengaturan platform terbuka tanpa error `4xx`/`5xx`.
2. **Registrasi Toko & OTP:** Daftar toko uji lewat form registrasi; pastikan email/WA OTP benar-benar terkirim melalui provider nyata (bukan log), verifikasi OTP berhasil (`201`), dan toko langsung aktif.
3. **Alur Kasir Tunai End-to-End:** Login sebagai Superadmin toko uji → buka sesi kasir (`opening_balance` tercatat) → buat kategori & produk → lakukan penyesuaian stok awal (`is_initial_stock`) → lakukan 1 transaksi penjualan tunai → tutup sesi kasir (`closing_balance` cocok).
4. **Alur QRIS Midtrans (1 transaksi nominal kecil):** Lakukan 1 transaksi QRIS nyata (mis. Rp 1.000), bayar, pastikan webhook Midtrans mengubah status menjadi `paid` otomatis, stok terpotong sekali, dan saldo payout bertambah sesuai neto setelah MDR/fee.
5. **Verifikasi Buku Besar & Laporan:** Buka Laporan Penjualan, Laba Rugi, Neraca, dan Buku Besar — pastikan `SUM(debit) = SUM(credit)` (query di bagian `(d)`).
6. **Verifikasi Log & Scheduler:** Pastikan `storage/logs/laravel*.log` tidak berisi error `500`, dan cron `schedule:run` tereksekusi tanpa error.

---

## (d) Hal yang WAJIB Berubah Setelah Transaksi Sungguhan Masuk

Begitu transaksi nyata pertama tercatat di produksi:

1. **DILARANG keras menjalankan `php artisan migrate:fresh`, `migrate:reset`, atau `db:wipe`** pada database produksi. Gunakan hanya `php artisan migrate --force` untuk migrasi baru ke depan.
2. **Backup harian otomatis + uji restore berkala:**
   - Jadwalkan `mysqldump --single-transaction --routines --triggers` otomatis minimal harian (lebih baik per 6 jam + binary log untuk point-in-time recovery) ke penyimpanan off-site terenkripsi.
   - Uji proses **restore** ke database terpisah minimal sebulan sekali untuk membuktikan backup tidak rusak.
3. **Pemantauan berkala (harian / alerting otomatis):**
   - **Error `5xx` & `Log::critical`:** pantau log server dan aplikasi (terutama tag `[MIDTRANS_RECONCILIATION_OVER_REFUND_EXCESS]` atau error webhook/IRIS).
   - **Transaksi `needs_reconciliation`:**
     ```sql
     SELECT id, store_id, midtrans_order_id, final_amount, gateway_refunded_amount, gateway_refund_journaled_amount, created_at
     FROM sales
     WHERE payment_status = 'needs_reconciliation'
     ORDER BY created_at DESC;
     ```
   - **Payout `processing` atau `needs_reconciliation` yang menggantung > 15 menit:**
     ```sql
     SELECT id, store_id, amount, status, iris_reference_no, created_at, updated_at
     FROM payout_requests
     WHERE status IN ('processing', 'needs_reconciliation')
       AND archived_at IS NULL
     ORDER BY updated_at ASC;
     ```
4. **Query audit keseimbangan jurnal (jalankan berkala, wajib mengembalikan `0` baris):**
   ```sql
   SELECT
       store_id,
       ROUND(SUM(debit), 2) AS total_debit,
       ROUND(SUM(credit), 2) AS total_credit,
       ROUND(SUM(debit) - SUM(credit), 2) AS selisih
   FROM journal_entries
   GROUP BY store_id
   HAVING ABS(SUM(debit) - SUM(credit)) >= 0.01;
   ```

---

## (e) Penanganan Selisih Over-Refund (Keputusan Bisnis #2)

**Kebijakan:** Jika terjadi konflik over-refund (total `retur manual POS + refund gateway Midtrans > final_amount`), sistem **tidak** membukukan kelebihan refund secara otomatis ke Buku Besar dan **tidak** membuat akun COA baru. Transaksi otomatis ditandai `needs_reconciliation` dengan `origin = 'booked'`.

**Langkah penanganan operator (Superadmin / Developer):**

1. Buka halaman **Laporan Penjualan (`SalesHistory`)**, temukan transaksi berstatus **`Perlu Rekonsiliasi`**, lalu klik tombol **Rekonsiliasi**.
2. Di modal rekonsiliasi, periksa ringkasan yang ditampilkan sistem:
   - **Asal:** `BOOKED (Sudah Dijurnal & Potong Stok)`
   - **Refund Gateway Belum Dijurnal** (`unbooked_gateway_refund`)
   - **Sisa Nilai Dapat Dibalik** (`remaining_reversible`)
   - Perhatikan banner peringatan bahwa opsi `accept_payment` dinonaktifkan (`"refund melebihi sisa nilai transaksi; gunakan mark_refunded"`).
3. Verifikasi bukti mutasi di **Dashboard Midtrans** dan riwayat **Retur Penjualan** di POS untuk menghitung nominal kelebihan bayar balik (`excess = unbooked_gateway_refund - remaining_reversible`).
4. Pilih tindakan **`Tandai Direfund (Balik Sisa Jurnal & Kembalikan Sisa Stok)`** (`mark_refunded`), isi **Catatan Rekonsiliasi** secara rinci (cantumkan nomor order Midtrans, nominal retur manual, nominal refund Midtrans, dan besaran selisih lebih yang akan ditindaklanjuti manual), lalu klik **Simpan**.
   - Sistem akan membalik sisa pendapatan/PPN/diskon/HPP sebesar `remaining_reversible`, mengembalikan sisa stok yang belum diretur (idempoten, sekali saja), dan menutup status transaksi menjadi `refunded` dengan Buku Besar tetap seimbang.
5. **Tindak lanjut manual atas selisih lebih (`excess`):** Selesaikan pengembalian/penagihan selisih lebih secara manual di luar sistem (atau catat penyelesaian keuangan secara manual sesuai kebijakan pembukuan toko), dan simpan dokumentasi auditnya bersama catatan rekonsiliasi.

---

## (f) Jika Ada Data Lama (Legacy Database Upgrade)

> **Catatan:** Langkah di bagian ini **TIDAK diperlukan** untuk peluncuran baru pada database kosong yang sejak awal memakai `APP_TIMEZONE=Asia/Jakarta`. Jangan jalankan pada database baru!

Apabila di kemudian hari aplikasi dipasang pada database lama yang sebelumnya menyimpan timestamp UTC dan/atau belum memiliki snapshot biaya platform:

1. **Backup penuh database** sebelum memulai dan aktifkan maintenance mode (`php artisan down`).
2. **Jalankan migrasi skema:** `php artisan migrate --force`.
   - Setelah migrate, periksa log `'akun Aset 11xx ... perlu ditinjau'` (`Log::warning`) dan aktifkan `is_cash_account` manual untuk akun kas/e-wallet kustom yang belum memiliki `account_number`.
   - Periksa juga `Log::warning` perubahan flag `payment_methods` dan jalankan query audit `is_gateway = 1` di [pos-backend/README.md](../pos-backend/README.md).
3. **Geser zona waktu data lama UTC → WIB (sekali jalan, wajib `--before` UTC):**
   - Simulasi terlebih dahulu:
     ```bash
     php artisan app:shift-datetimes-to-app-timezone --before="YYYY-MM-DD HH:MM:SS" --dry-run
     ```
   - Eksekusi dalam maintenance mode (atau `--allow-live` khusus staging terkontrol):
     ```bash
     php artisan app:shift-datetimes-to-app-timezone --before="YYYY-MM-DD HH:MM:SS" --confirm
     ```
   - **Peringatan:** Nilai `--before` adalah cutover **UTC**; command menyimpan marker permanen sehingga eksekusi kedua ditolak; `vouchers.valid_from`/`valid_to` dan entri `journal_entries` dengan `is_manual_date = true` otomatis dipertahankan. **Rollback hanya melalui restore backup database.**
4. **Backfill snapshot biaya MDR & Platform untuk transaksi gateway lama:**
   ```bash
   php artisan sales:backfill-fees --dry-run
   php artisan sales:backfill-fees
   ```
5. Jalankan `php artisan app:preflight`, `php artisan config:cache`, `php artisan route:cache`, lalu buka aplikasi kembali (`php artisan up`).
