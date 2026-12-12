# Suite Test Konkurensi MySQL (`mysql-concurrency`)

Suite ini menguji ketahanan `lockForUpdate()`, transaksi database, dan isolasi race condition pada **MySQL / MariaDB** nyata menggunakan beberapa proses PHP terpisah (`Symfony\Component\Process\Process`) yang disinkronkan pada *start barrier* yang sama.

> **Keamanan Wajib:** Suite ini **TIDAK PERNAH** berjalan pada database development (`pos_dbnemen`) atau produksi. Test secara otomatis **di-skip** jika `DB_CONNECTION` bukan `mysql`/`mariadb` atau nama `DB_DATABASE` tidak berakhiran `_test`.

---

## 1. Membuat Database Khusus Test (`*_test`)

Buat database terpisah di MySQL/MariaDB lokal (misalnya Laragon MySQL):

```sql
CREATE DATABASE IF NOT EXISTS possas_concurrency_test
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
```

## 2. Konfigurasi Environment

Default konfigurasi sudah tersedia di `phpunit.mysql.xml`:

- `APP_ENV=testing`
- `DB_CONNECTION=mysql`
- `DB_HOST=127.0.0.1`
- `DB_PORT=3306`
- `DB_DATABASE=possas_concurrency_test` (wajib berakhiran `_test`)
- `DB_USERNAME=root`
- `DB_PASSWORD=`
- `CACHE_STORE=database` (wajib shared store agar proses paralel berbagi cache & lock pada skenario S9–S12)

Jika kredensial MySQL Anda berbeda, override lewat environment variable sebelum menjalankan test:

```powershell
$env:DB_HOST="127.0.0.1"
$env:DB_PORT="3306"
$env:DB_DATABASE="possas_concurrency_test"
$env:DB_USERNAME="root"
$env:DB_PASSWORD=""
```

## 3. Cara Menjalankan

### Suite Konkurensi Penuh (S1–S12, masing-masing 5 putaran)

```powershell
cd pos-backend
.\php82\php.exe -d max_execution_time=0 vendor/bin/phpunit -c phpunit.mysql.xml --testsuite=Concurrency --testdox
```

Atau filter satu skenario tertentu (misalnya S9–S12):

```powershell
.\php82\php.exe -d max_execution_time=0 vendor/bin/phpunit -c phpunit.mysql.xml --testsuite=Concurrency --filter="s9_|s10_|s11_|s12_" --testdox
```

### Suite Biasa (SQLite `:memory:`, Tidak Berubah & Cepat)

```powershell
cd pos-backend
.\php82\php.exe artisan test
```

Suite biasa memakai `phpunit.xml` standar (`Unit` + `Feature` di SQLite `:memory:`) sehingga tetap cepat (~8–10 detik) dan tidak menjalankan `tests/Concurrency`.

## 4. Perkiraan Durasi

- Total 12 skenario × 5 putaran (60 gelombang proses paralel, termasuk 10 proses bersamaan di S9, S10, S12a): **± 5 – 6 menit** di Windows/Laragon (gunakan `-d max_execution_time=0` agar tidak terhenti batas 300 detik PHP CLI).
- Per skenario (5 putaran): **± 10 – 45 detik**.

## 5. Cara Membersihkan Setelah Selesai

```sql
DROP DATABASE IF EXISTS possas_concurrency_test;
```
