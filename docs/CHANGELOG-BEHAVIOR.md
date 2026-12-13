# Changelog Perubahan Perilaku Sistem (Behavior Changelog)

Dokumen ini mendaftar seluruh **perubahan perilaku yang dapat diamati (observable behavior changes — bukan refactor murni)** yang berasal dari empat commit hardening awal dan diperbarui hingga keadaan akhir branch `fix/pre-deploy-polish-2` (mencakup pemolesan `fix/pre-deploy-polish` & R7–R16):

- `ee8305c` — `fix(payout): bebankan biaya MDR & platform refund/chargeback settled ke toko agar sinkron dengan Buku Besar`
- `39c81ba` — `fix(security): Wave 1 hardening auth, OTP, multi-tenant isolation & stock scope`
- `f8c88de` — `fix(accounting): Wave 2 hardening Midtrans/IRIS, returns, reports, chatbot & infra`
- `64c1e31` — `fix(frontend): Wave 3 hardening Midtrans modal, API cache/errors, settings, cashier, auth & forms`
- `fix/pre-deploy-polish` (`40a22b1`, `ae788b5`, `06fc60e`) & `fix/pre-deploy-polish-2` (R13–R16)

Seluruh butir di bawah diturunkan langsung dari diff `git show` / implementasi aktual dan dikelompokkan berdasarkan peran (**Kasir**, **Superadmin**, **Developer**, dan **Publik / API & Sistem**).

---

## 1. Kasir

### 1.1. Akses `GET /api/v1/accounts` dibuka terbatas khusus akun Kas/Bank likuid (`39c81ba`)
- **Dulu (sebelum commit):** Rute `GET /api/v1/accounts` hanya berada di grup `role:Superadmin|Developer`, sehingga Kasir ditolak `403 Forbidden` saat `ExpenseModal` memuat daftar akun sumber dana.
- **Sekarang (setelah commit):** Rute `GET /api/v1/accounts` dipindahkan ke grup `role:Superadmin|Kasir|Developer`. Ketika dipanggil oleh Kasir (tanpa role Superadmin/Developer), endpoint **hanya** mengembalikan akun kas/bank likuid tokonya (`Account::liquidCashOrBank()`), bukan seluruh COA/ekuitas/pendapatan.
- **File terkait:** `pos-backend/routes/api.php`, `pos-backend/app/Http/Controllers/Api/AccountController.php`
- **Test yang mengunci:** `pos-backend/tests/Feature/AuditRound5Wave1SecurityTest.php` → `contact_otp_has_cooldown_and_store_registration_hashes_password_and_sets_verified_and_expiry`

### 1.2. Pencabutan akses Kasir ke endpoint OTP perubahan kontak (`39c81ba`)
- **Dulu (sebelum commit):** Rute `POST /api/v1/users/request-contact-otp` berada di grup `auth:sanctum` umum sehingga akun Kasir dapat memanggilnya.
- **Sekarang (setelah commit):** Rute dipindahkan ke grup `role:Superadmin|Developer`; Kasir yang memanggil `POST /api/v1/users/request-contact-otp` langsung ditolak `403 Forbidden`.
- **File terkait:** `pos-backend/routes/api.php`
- **Test yang mengunci:** `pos-backend/tests/Feature/ComprehensiveAuditHardeningTest.php` → `user_email_can_be_cleared_to_null_developer_edits_superadmin_without_otp_and_user_resource_returns_store`

### 1.3. Login Kasir via `store_code`: hapus pencocokan nama toko, blokir toko non-aktif & akun soft-deleted, pesan error generik (`39c81ba`)
- **Dulu (sebelum commit):** Login mode kasir (`POST /api/v1/login` dengan `store_code`) mencocokkan toko berdasarkan `code`, `slug`, **atau `name`**; tidak mengecek `$store->status !== 'active'`; mencari user dengan `User::withoutGlobalScopes()` sehingga kasir yang sudah dihapus (soft-deleted) tetap bisa login; serta membocorkan nama toko pada pesan error (`"Username atau PIN / Password kasir salah untuk toko {$store->name}."`).
- **Sekarang (setelah commit):** Toko hanya dicocokkan berdasarkan `code` atau `slug` (bukan `name`). Jika toko berstatus selain `active`, login ditolak `403 Forbidden`. Pencarian memakai `User::query()` (menghormati soft-delete) sehingga akun soft-deleted ditolak `401 Unauthorized`. Pesan gagal login diseragamkan menjadi generik `'Username atau PIN / Password kasir salah.'`.
- **File terkait:** `pos-backend/app/Http/Controllers/Api/AuthController.php`
- **Test yang mengunci:** `pos-backend/tests/Feature/AuditRound5Wave1SecurityTest.php` → `soft_deleted_user_cannot_login_or_reset_password_and_destroy_revokes_tokens`, `suspended_store_users_are_blocked_from_login` *(penghapusan pencocokan `store.name` dan pesan error generik belum memiliki assertion khusus)*

### 1.4. Penguncian baris sesi kasir & urutan lock produk deterministik saat mencatat penjualan, pengeluaran, dan retur (`39c81ba`, `f8c88de`, `06fc60e`)
- **Dulu (sebelum commit):** Pengecekan sesi kasir aktif (`status = 'open'`) pada `ExpenseController::store()` (`39c81ba`), `SaleController::store()` (`f8c88de`), dan `SaleReturnController::store()` (`f8c88de`) dilakukan tanpa `lockForUpdate()` (dan di luar `DB::transaction` pada expense & return), sehingga rawan race condition ketika kasir menutup shift secara paralel. Selain itu, penguncian `Product` di `SaleController` dan `SaleReturnController` belum mengurutkan ID produk sehingga rawan deadlock AB-BA.
- **Sekarang (setelah commit):** Pengecekan sesi kasir aktif pada ketiga endpoint tersebut dilakukan di dalam `DB::transaction` menggunakan `lockForUpdate()` (pada `ExpenseController` juga ditambahkan `where('store_id', $storeId)`). Pada `SaleController::store()`, query `Product::whereIn(...)->orderBy('id')->lockForUpdate()` memastikan urutan penguncian deterministik. Pada `SaleReturnController::store()`, detail retur diurutkan berdasarkan `product_id` sebelum loop, transaksi dibungkus retry deadlock (`DB::transaction(..., 3)`), dan pembuatan `SaleReturn` menyertakan `'store_id' => $storeId` secara eksplisit.
- **File terkait:** `pos-backend/app/Http/Controllers/Api/ExpenseController.php`, `pos-backend/app/Http/Controllers/Api/SaleController.php`, `pos-backend/app/Http/Controllers/Api/SaleReturnController.php`
- **Test yang mengunci:** `pos-backend/tests/Feature/AuditRound7R7ToR10Test.php` → `r9_sale_return_sorts_product_locks_and_persists_explicit_store_id`; `pos-backend/tests/Feature/AuditRound5Wave2AccountingAndInfraTest.php` → `hundred_percent_voucher_on_qris_settles_immediately_without_calling_snap`, `sale_return_prorated_voucher_rounding_zero_cost_and_cumulative_ppn_cap_keep_journal_balanced` *(race condition tutup-shift vs checkout/expense paralel belum memiliki concurrency test MySQL khusus)*

### 1.5. Checkout metode QRIS/Gateway dengan diskon/voucher 100% (`final_amount == 0`) langsung lunas tanpa Midtrans Snap (`f8c88de`)
- **Dulu (sebelum commit):** Jika kasir memilih metode `is_gateway = true` (QRIS/Midtrans) pada transaksi berdiskon 100% (`final_amount == 0`), sistem tetap menetapkan status `pending` dan memanggil API Midtrans Snap dengan `gross_amount = 0` (gagal di Midtrans). Selain itu, baris jurnal bernilai `0` tetap ditulis ke Buku Besar.
- **Sekarang (setelah commit):** `$isMidtrans` hanya bernilai `true` jika `$paymentMethod->isGateway() && $finalAmount > 0`. Transaksi Rp 0 langsung berstatus `paid`, memotong stok, tidak memanggil Midtrans Snap, dan tidak membuat baris jurnal bernilai `0`.
- **File terkait:** `pos-backend/app/Http/Controllers/Api/SaleController.php`
- **Test yang mengunci:** `pos-backend/tests/Feature/AuditRound5Wave2AccountingAndInfraTest.php` → `hundred_percent_voucher_on_qris_settles_immediately_without_calling_snap`

### 1.6. Total penjualan sesi kasir mengurangi refund gateway parsial (`f8c88de`)
- **Dulu (sebelum commit):** Ringkasan shift aktif (`GET /api/v1/cashier-sessions/current`), penutupan shift (`POST /api/v1/cashier-sessions/close`), dan daftar shift (`GET /api/v1/cashier-sessions`) menjumlahkan `final_amount` mentah tanpa mengurangi `gateway_refunded_amount`.
- **Sekarang (setelah commit):** Seluruh perhitungan `total_sales`, `total_cash_sales`, dan `total_non_cash_sales` menghitung `max(0, final_amount - gateway_refunded_amount)` per transaksi `paid`/`completed`, dan `index()` memuat atribut lengkap `paymentMethod` (`is_system`, `system_code`, `is_gateway`).
- **File terkait:** `pos-backend/app/Http/Controllers/Api/CashierSessionController.php`
- **Test yang mengunci:** Belum ada automated test khusus pengurangan `gateway_refunded_amount` di `CashierSessionController` *(perilaku dasar open/close diuji di `ComprehensiveAuditHardeningTest::cashier_session_open_and_close_enforces_cash_type_consistency_and_rounding_tolerance`)*

### 1.7. Validasi kesesuaian `gross_amount` pada polling `GET /api/v1/sales/{sale}/status` (`f8c88de`)
- **Dulu (sebelum commit):** Endpoint `checkStatus()` langsung menandai transaksi sebagai `paid` atau memproses refund/chargeback dari respons Midtrans Status API tanpa memeriksa apakah `gross_amount` cocok dengan `$sale->final_amount`.
- **Sekarang (setelah commit):** `checkStatus()` memverifikasi kesesuaian `gross_amount` terhadap `$sale->final_amount`. Jika tidak ada atau tidak cocok, transaksi **tidak** diubah statusnya dan endpoint membalas `422 Unprocessable Entity` dengan `status: 'amount_mismatch'`.
- **File terkait:** `pos-backend/app/Http/Controllers/Api/MidtransController.php`
- **Test yang mengunci:** `pos-backend/tests/Feature/AuditRound5Wave2AccountingAndInfraTest.php` → `midtrans_webhook_404_returns_422_check_status_rejects_amount_mismatch_and_iris_has_no_key_fallback`

### 1.8. Modal pembayaran Midtrans/QRIS anti double-charge saat batal/timeout & tampilan error (`64c1e31`)
- **Dulu (sebelum commit):** Saat timer 5 menit habis, `POST /sales/{id}/cancel` dipanggil dari dalam state updater `setTimeLeft(...)` dan mengabaikan respons `422 { already_paid: true }` — jika pelanggan ternyata baru saja membayar saat kasir klik Batal atau waktu habis, modal tetap tertutup/expired sehingga rawan **double-charge**. Polling `/sales/{id}/status` tidak memakai `skipDedup: true`, tidak menangani error `422` (`amount_mismatch`), tombol Batal tidak di-disable selama proses cancel, dan state `status === 'error'` tidak memiliki tampilan UI (layar modal kosong).
- **Sekarang (setelah commit):** Pembatalan dijalankan lewat `cancelPendingSaleSafely()` di luar state updater dengan guard `isCancellingRef` dan tombol disabled (`"Memeriksa & Membatalkan..."`). Jika backend membalas `already_paid: true` atau `status === 'paid'` (baik 200 maupun 422), modal otomatis menyelesaikan transaksi sebagai **Lunas (`handlePaid`)**. Polling memakai `{ skipDedup: true }`, menghentikan polling pada error `422`/`401`, dan menampilkan layar UI khusus `"Verifikasi Pembayaran Terhenti"` beserta `errorMessage` dan tombol `Tutup`.
- **File terkait:** `pos-frontend/src/components/MidtransPayModal.jsx`
- **Test yang mengunci:** Belum ada automated test (hanya verifikasi build/manual)

### 1.9. Hardening layar Kasir POS: metode aktif, deteksi Tunai ketat, rekonsiliasi keranjang, struk otoritatif, dan bersihkan keranjang (`64c1e31`)
- **Dulu (sebelum commit):** Metode bayar tidak aktif (`is_active: false`) tetap tampil; deteksi Tunai (`isTunaiSelected`) & ikon memakai substring `name.includes('cas')` sehingga metode non-tunai bernama `"Cashless"` keliru dianggap Tunai; keranjang dari `sessionStorage` tidak disinkronkan saat harga/stok berubah atau produk dihapus; diskon voucher persen tidak dibulatkan ke rupiah penuh; struk memakai `finalTotal`/`cart` lokal frontend; dan logout/tutup shift tidak menghapus keranjang di `sessionStorage`.
- **Sekarang (setelah commit):** Hanya metode bayar aktif (`is_active !== false && is_active !== 0`) yang ditampilkan; deteksi Tunai ketat memeriksa `selectedPMObj.type === 'cash'` dan ikon memprioritaskan `pm.is_gateway`/`pm.type`; keranjang direkonsiliasi otomatis terhadap katalog produk terbaru (menghapus item habis/hilang dengan toast peringatan dan menyinkronkan harga/qty dengan toast info); diskon voucher dibulatkan `Math.round(...)` selaras backend; struk menggunakan nilai otoritatif dari respons server (`sale.final_amount`, `sale.details`); serta keranjang dibersihkan otomatis saat logout atau tutup shift.
- **File terkait:** `pos-frontend/src/pages/cashier/CashierDashboard.jsx`
- **Test yang mengunci:** Belum ada automated test (hanya verifikasi build/manual)

### 1.10. Modal Pengeluaran Kasir: filter akun via `is_cash_account` & notifikasi error (`64c1e31`)
- **Dulu (sebelum commit):** Dropdown sumber dana memfilter `a.type === 'Aset' && a.code !== '1103'` (akun aset non-kas seperti Peralatan/Piutang ikut tampil lalu gagal `422` saat submit), dan kegagalan fetch data hanya dicatat di `console.error`.
- **Sekarang (setelah commit):** Dropdown memfilter ketat dengan `Boolean(a.is_cash_account)` dan menampilkan `toast.error` bila gagal memuat akun/kategori biaya.
- **File terkait:** `pos-frontend/src/pages/cashier/ExpenseModal.jsx`
- **Test yang mengunci:** Belum ada automated test (hanya verifikasi build/manual)

### 1.11. Halaman Retur Penjualan: syarat status `'paid'` ketat, badge status baru, & normalisasi pencarian `#TRX-`/`#INV-` (`64c1e31`)
- **Dulu (sebelum commit):** `isSalePaid()` mengembalikan `true` jika `payment_status` kosong atau `'completed'`; status `needs_reconciliation`, `refunded`, `partial_refund`, `chargeback`, dan refund parsial gateway pada transaksi `paid` tidak memiliki badge penanda; pencarian dengan awalan `#TRX-`/`TRX-`/`#INV-`/`INV-` gagal menemukan transaksi by ID di server.
- **Sekarang (setelah commit):** `isSalePaid()` fail-closed (`false` jika kosong) dan hanya mengizinkan status `'paid'`; badge lengkap ditampilkan untuk seluruh status refund/chargeback/rekonsiliasi (termasuk badge `Refund Parsial` saat `gateway_refunded_amount > 0`); serta awalan `#TRX-`/`TRX-`/`#INV-`/`INV-` otomatis dibersihkan sebelum dikirim ke API.
- **File terkait:** `pos-frontend/src/pages/cashier/SaleReturns.jsx`
- **Test yang mengunci:** Belum ada automated test (hanya verifikasi build/manual)

---

## 2. Superadmin

### 2.1. Biaya MDR & Platform Fee transaksi `refunded`/`chargeback` settled dibebankan ke saldo payout toko (`ee8305c`)
- **Dulu (sebelum commit):** `GET /api/v1/payouts/summary` dan `POST /api/v1/payouts/request` hanya menghitung MDR & Platform Fee dari transaksi aktif (`paid`/`completed`). Akibatnya, saat transaksi QRIS yang sempat settled mengalami full refund/chargeback, biaya MDR + platform fee tetap tercatat di Buku Besar Bank `1102`/Biaya `5102`, tetapi tidak dikurangkan dari `available_balance` payout (saldo payout lebih tinggi daripada Buku Besar). Selain itu, pengurangan `SaleReturn` tidak memfilter `payment_status IN ('completed','paid')` pada `sale`.
- **Sekarang (setelah commit):** `buildPlatformFeeSalesQuery()` menyertakan transaksi aktif (`completed`, `paid`) **ditambah** transaksi `refunded`/`chargeback` yang pernah benar-benar settled (memiliki `journalEntries` atau `mdr_fee_amount > 0` atau `platform_fee_amount > 0`), sementara transaksi `refunded` unbooked (tanpa jurnal & tanpa snapshot fee) tidak membebani toko. Saldo payout kini 100% sinkron dengan saldo Bank `1102` di Buku Besar, dan pengajuan penarikan melebihi saldo setelah fee refund ditolak `422`. Query `SaleReturn` (platform & `store_custom`) hanya menghitung retur pada transaksi `completed`/`paid`.
- **File terkait:** `pos-backend/app/Http/Controllers/Api/PayoutController.php`
- **Test yang mengunci:** `pos-backend/tests/Feature/AuditRound4MerchantBearsRefundFeeTest.php` → `merchant_bears_mdr_and_platform_fee_on_full_refund_matching_bank_ledger_exactly`

### 2.2. Anti peer-takeover antar-Superadmin & penutupan oracle `422` vs `403` lintas toko pada edit/hapus user (`39c81ba`)
- **Dulu (sebelum commit):** `UpdateUserRequest::authorize()` tidak memeriksa kepemilikan toko target user sebelum `rules()` berjalan, sehingga Superadmin Toko A yang menembak `PUT /api/v1/users/{idTokoB}` dengan password 6 karakter menerima `422` (oracle validasi lintas toko) alih-alih `403`. Selain itu, Superadmin A masih bisa mengedit (`PUT/PATCH`) maupun menghapus (`DELETE`) akun Superadmin lain di toko yang sama.
- **Sekarang (setelah commit):** `UpdateUserRequest::authorize()` dan `UserController::authorizeTargetUser($user, true)` langsung menolak `403 Forbidden` sebelum validasi field berjalan apabila Superadmin mencoba mengakses/mengubah user toko lain, akun Developer, atau akun Superadmin lain di toko yang sama (hanya Developer atau pemilik akun sendiri yang dapat mengubah akun Superadmin).
- **File terkait:** `pos-backend/app/Http/Requests/UpdateUserRequest.php`, `pos-backend/app/Http/Controllers/Api/UserController.php`
- **Test yang mengunci:** `pos-backend/tests/Feature/AuditRound5Wave1SecurityTest.php` → `update_user_request_blocks_cross_tenant_oracle_and_peer_superadmin_takeover`

### 2.3. Cooldown 60 detik atomik pada OTP ubah kontak & binding kontak pertama kali tanpa deadlock (`39c81ba`)
- **Dulu (sebelum commit):** `POST /api/v1/users/request-contact-otp` tidak memiliki cooldown maupun `Cache::lock`, sehingga rentan spam pengiriman OTP. Selain itu, akun Superadmin/Developer yang sama sekali belum memiliki email maupun nomor HP mengalami deadlock saat hendak menambahkan kontak pertama kali karena OTP tidak bisa dikirim ke kontak lama.
- **Sekarang (setelah commit):** `requestContactOtp()` dilindungi `Cache::lock` (TTL 25s) dan cooldown atomik 60 detik (permintaan kedua dalam 60 detik ditolak `429 Too Many Requests`; jika pengiriman gagal, cooldown dibatalkan dan balas `503`), serta menyertakan `resend_cooldown_seconds: 60`. Pada `update()`, jika akun belum punya email maupun nomor HP, penambahan kontak pertama kali diizinkan dengan verifikasi `current_password` (tanpa OTP).
- **File terkait:** `pos-backend/app/Http/Controllers/Api/UserController.php`
- **Test yang mengunci:** `pos-backend/tests/Feature/AuditRound5Wave1SecurityTest.php` → `contact_otp_has_cooldown_and_store_registration_hashes_password_and_sets_verified_and_expiry` *(binding kontak pertama via `current_password` belum memiliki automated test khusus)*

### 2.4. Pencabutan token Sanctum menyeluruh saat ubah role/toko/kontak/password atau hapus user (`39c81ba`)
- **Dulu (sebelum commit):** `UserController::update()` hanya mencabut token Sanctum saat `password` berubah (tidak saat `roles`, `store_id`, `email`, atau `phone` berubah). `UserController::destroy()` hanya melakukan soft-delete tanpa mencabut bearer token aktif, sehingga karyawan yang telah dihapus tetap bisa memakai token lamanya.
- **Sekarang (setelah commit):** Pada `update()`, perubahan `roles` atau `store_id` langsung mencabut **seluruh** token user; perubahan `password`, `email`, atau `phone` mencabut seluruh token (kecuali token aktif saat ini bila mengedit diri sendiri, dicek aman dengan `instanceof PersonalAccessToken`). Pada `destroy()`, seluruh token user dicabut atomik di dalam `DB::transaction` bersama soft-delete.
- **File terkait:** `pos-backend/app/Http/Controllers/Api/UserController.php`
- **Test yang mengunci:** `pos-backend/tests/Feature/AuditRound5Wave1SecurityTest.php` → `soft_deleted_user_cannot_login_or_reset_password_and_destroy_revokes_tokens` *(pencabutan token saat `roles`/`store_id`/`contact` berubah di `update()` belum memiliki assertion khusus)*

### 2.5. Validasi panjang digit (8–15) & keunikan nomor HP ternormalisasi (`08`/`628`) pada manajemen user (`39c81ba`)
- **Dulu (sebelum commit):** `StoreUserRequest` dan `UpdateUserRequest` hanya mengecek `Rule::unique('users', 'phone')` secara literal (format `0812...` dan `62812...` lolos sebagai nomor berbeda pada dua akun, dan panjang digit tidak divalidasi).
- **Sekarang (setelah commit):** `phone` wajib terdiri dari 8–15 digit angka dan dicek keunikannya terhadap seluruh varian format (`raw`, digit bersih, `62...`, `0...`) pada user aktif (`422` jika duplikat).
- **File terkait:** `pos-backend/app/Http/Requests/StoreUserRequest.php`, `pos-backend/app/Http/Requests/UpdateUserRequest.php`
- **Test yang mengunci:** Belum ada automated test khusus duplikasi nomor HP lintas format di `StoreUserRequest`/`UpdateUserRequest`

### 2.6. Penutupan celah IDOR lintas toko pada `GET /api/v1/reports/stock-history` (`39c81ba`)
- **Dulu (sebelum commit):** `ReportController::stockHistory()` langsung meng-query `StockMovement` berdasarkan `item_type` & `item_id` tanpa memverifikasi kepemilikan item lewat `StoreScope`, sehingga Superadmin Toko B dapat membaca riwayat pergerakan stok produk/bahan milik Toko A.
- **Sekarang (setelah commit):** `stockHistory()` wajib memuat `$modelClass::findOrFail($validated['item_id'])` (terlindung `StoreScope`) dan memfilter `StockMovement::where('store_id', $item->store_id)` — permintaan lintas toko langsung ditolak `404 Not Found`.
- **File terkait:** `pos-backend/app/Http/Controllers/Api/ReportController.php`, `pos-backend/app/Models/StockMovement.php`, `pos-backend/app/Models/StockAdjustment.php`
- **Test yang mengunci:** `pos-backend/tests/Feature/AuditRound5Wave1SecurityTest.php` → `stock_history_blocks_cross_tenant_idor_and_enforces_store_scope`

### 2.7. Pengetatan stok awal produk/bahan baku & penghapusan jurnal bernilai Rp 0 pada `adjustStock` (`39c81ba`)
- **Dulu (sebelum commit):** Flag `is_initial_stock` hanya menolak jika `$previousStock > 0 || $hasMovements` (masih meloloskan `new_stock <= 0` atau `previousStock < 0`); lookup akun `1103`/`5102`/`3101`/`4102` memiliki fallback `Account::where('code', ...)` tanpa `store_id`; dan tetap mencatat baris jurnal bernilai `0` ketika `cost = 0`.
- **Sekarang (setelah commit):** Stok awal ditolak `422` bila `$previousStock !== 0.0 || $newStock <= 0.0 || $hasMovements`; seluruh lookup akun strict per `store_id`; nominal selisih dibulatkan `round(..., 2)` dan baris jurnal **dilewati** bila nilainya `0`.
- **File terkait:** `pos-backend/app/Http/Controllers/Api/ProductController.php`, `pos-backend/app/Http/Controllers/Api/MaterialController.php`
- **Test yang mengunci:** `pos-backend/tests/Feature/AuditRound3T12AndExtrasTest.php` → `t12b_initial_stock_is_allowed_only_once_when_stock_is_zero_and_no_movements_exist` *(cabang `new_stock <= 0` dan skip jurnal 0 belum memiliki test terpisah)*

### 2.8. Reset Data Toko mengarsipkan payout lama (`archived_at`), `Store::lockForUpdate()` atomik, hapus `activity_log` transaksi, proteksi saldo `3102`, & broadcast payout pasca-commit (`f8c88de`, `06fc60e`)
- **Dulu (sebelum commit):** `POST /api/v1/settings/reset-store` menghapus seluruh `sales` tetapi `payout_requests` lama tetap dihitung sebagai pengurang saldo QRIS — sehingga pendapatan QRIS pasca-reset terpotong oleh total payout pra-reset (`available_balance` terjebak di Rp 0). Pengecekan `hasActivePayouts` dilakukan di luar `DB::transaction` tanpa `Store::lockForUpdate()`, dan penghapusan `activity_log` memakai literal `'App\\\\Models\\\\Sale'` (double-escaped) sehingga log `Sale` tidak ikut terhapus. Selain itu, `recordPayoutJournals()` tidak mengurangi `fee_amount` (biaya admin transfer yang mendebit Biaya `5102`) sebelum mendebit Laba Ditahan `3102`, serta `requestPayout()`/`directCustomPayout()` memanggil `StoreBroadcaster::dispatch` di dalam transaksi tanpa `DB::afterCommit`.
- **Sekarang (setelah commit):** Reset Data Toko menjalankan `Store::lockForUpdate()` dan pengecekan `hasActivePayouts` di **dalam** `DB::transaction` (menolak reset bila ada payout aktif/pending bersamaan), menghapus `activity_log` transaksi menggunakan binding `Sale::class`, dan memberi timestamp `archived_at` pada seluruh `payout_requests` terminal (`completed`, `rejected`) tanpa menghapus rekam jejak auditnya; `getSummary()`, `requestPayout()`, dan `directCustomPayout()` mengabaikan payout ber-`archived_at` (`whereNull('archived_at')`) sehingga saldo QRIS pasca-reset akurat. `directCustomPayout()` juga memfilter `SaleReturn` hanya pada transaksi `paid`/`completed`, dan `requestPayout()`/`directCustomPayout()` membungkus `StoreBroadcaster::dispatch` dalam `DB::afterCommit()`. `recordPayoutJournals()` kini menghitung `$availableRetainedAfterFee = max(0, round($retainedEarnings - $feeAmount, 2))` sebelum membagi debit `3102` dan `3101`.
- **File terkait:** `pos-backend/app/Http/Controllers/Api/SettingController.php`, `pos-backend/app/Http/Controllers/Api/PayoutController.php`, `pos-backend/app/Models/PayoutRequest.php`, `pos-backend/database/migrations/2026_12_13_000002_add_archived_at_to_payout_requests_table.php`
- **Test yang mengunci:** `pos-backend/tests/Feature/AuditRound5Wave2AccountingAndInfraTest.php` → `reset_store_archives_terminal_payouts_so_post_reset_qris_balance_is_not_trapped`; `pos-backend/tests/Feature/AuditRound7R7ToR10Test.php` → `r8_reset_store_deletes_sale_activity_logs_and_r10_payout_broadcasts_after_commit`; `pos-backend/tests/Feature/Concurrency/MySqlR7R8Test.php` → `r8_reset_store_blocks_when_concurrent_pending_payout_is_inserted_under_store_lock` *(pencegahan saldo `3102` negatif sebesar `fee_amount` di `recordPayoutJournals` belum memiliki assertion khusus)*

### 2.9. Pengelolaan kredensial Midtrans mandiri toko tanpa kebocoran secret & tanpa terhapus diam-diam (`f8c88de`)
- **Dulu (sebelum commit):** `GET /api/v1/settings` tidak menyertakan indikator apakah toko sedang memakai kunci Midtrans mandiri; menyimpan pengaturan umum (`POST /api/v1/settings`) dengan field `midtrans_server_key: ""` / `midtrans_client_key: ""` langsung menimpa/menghapus kunci Midtrans yang sudah tersimpan; dan belum ada mekanisme eksplisit untuk menghapus kunci mandiri. Nilai boolean disimpan sebagai `"1"`/`""`.
- **Sekarang (setelah commit):** `GET /api/v1/settings` mengembalikan metadata non-rahasia (`has_custom_midtrans_key`, `has_custom_midtrans_client_key`, `midtrans_is_production`, `midtrans_merchant_id`) tanpa pernah mengirim nilai key rahasia. Field `midtrans_server_key`/`midtrans_client_key` kosong saat `POST /api/v1/settings` diabaikan sehingga key tersimpan aman. Penambahan flag `settings.clear_custom_midtrans_keys: true` menghapus keempat setting Midtrans mandiri secara eksplisit. Boolean disimpan konsisten sebagai `'true'`/`'false'`.
- **File terkait:** `pos-backend/app/Http/Controllers/Api/SettingController.php`, `pos-backend/app/Http/Requests/UpdateSettingRequest.php`
- **Test yang mengunci:** `pos-backend/tests/Feature/AuditRound5Wave2AccountingAndInfraTest.php` → `settings_metadata_exposes_flags_without_secrets_and_blank_save_preserves_custom_keys`

### 2.10. Akurasi akuntansi Retur Penjualan: pembulatan diskon prorata, clamp selisih `<= Rp 1`, hormati HPP `0`, batas kumulatif PPN `2102`, & skip jurnal Rp 0 (`f8c88de`)
- **Dulu (sebelum commit):** Diskon prorata per item tidak dibulatkan 2 desimal (menyebabkan ketidakseimbangan Debit vs Kredit di Buku Besar); retur penuh transaksi dengan pembulatan desimal bisa gagal `422` karena selisih `<= Rp 1`; produk dengan `cost_per_unit === 0` keliru jatuh ke `$product->cost` saat ini; pembalikan PPN (`2102`) pada beberapa retur parsial bisa melebihi `sale->tax_amount` asli; jurnal bernilai `0` tetap ditulis; serta query produk/akun tidak strict `store_id`.
- **Sekarang (setelah commit):** Prorata diskon, gross, dan net dibulatkan `round(..., 2)` agar `Debit === Kredit` hingga sen terakhir; selisih pembulatan `<= Rp 1` ketika seluruh item sudah diretur habis di-clamp aman ke `maxRefundable`; HPP historis dicek dengan `!== null` (menghormati `0` yang sah); kumulatif pembalikan PPN (`2102`, termasuk refund gateway) dibatasi maksimal sebesar `sale->tax_amount`; jurnal bernilai `0` tidak dibuat; dan semua query/jurnal strict ke `$storeId`.
- **File terkait:** `pos-backend/app/Http/Controllers/Api/SaleReturnController.php`
- **Test yang mengunci:** `pos-backend/tests/Feature/AuditRound5Wave2AccountingAndInfraTest.php` → `sale_return_prorated_voucher_rounding_zero_cost_and_cumulative_ppn_cap_keep_journal_balanced`

### 2.11. Rekonsiliasi transaksi Midtrans (`resolve-reconciliation`): pemisahan `UNBOOKED` vs `BOOKED`, pelacakan `gateway_refund_journaled_amount`, metadata API, & proteksi UI (`f8c88de`, `06fc60e`, `fix/pre-deploy-polish-2`)
- **Dulu (sebelum commit):** `POST /api/v1/sales/{sale}/resolve-reconciliation` dengan `action = 'accept_payment'` tetap menerima transaksi `needs_reconciliation` menjadi `paid` meskipun sudah menerima refund penuh di Midtrans (`gateway_refunded_amount >= final_amount`), tidak membedakan asal `UNBOOKED` (late settlement tanpa jurnal) vs `BOOKED` (sudah terjurnal & potong stok lalu konflik dengan retur manual), tidak melacak nominal refund gateway yang sudah dijurnal sehingga rawan pembalikan ganda/over-refund, serta API/UI selalu menawarkan opsi `accept_payment` tanpa konteks asal rekonsiliasi.
- **Sekarang (setelah commit):**
  - Ditambahkan kolom `sales.gateway_refund_journaled_amount` (beserta backfill untuk transaksi lama); selisih refund belum dijurnal dihitung sebagai `max(0, gateway_refunded_amount - gateway_refund_journaled_amount)`.
  - Refund penuh di Midtrans (`gateway_refunded_amount >= final_amount - 0.01`) selalu menolak `accept_payment` (`422 Unprocessable Entity`, wajib `mark_refunded`).
  - **Asal `UNBOOKED` (tanpa jurnal asli):** `accept_payment` memotong stok + membukukan jurnal penjualan + membukukan selisih refund gateway yang belum dijurnal; `mark_refunded` menandai `refunded` tanpa jurnal & tanpa potong stok.
  - **Asal `BOOKED` (sudah punya jurnal asli & stok sudah terpotong):** `accept_payment` membatasi pembalikan maksimal sebesar sisa nilai transaksi (`final_amount - retur manual - sudah dijurnal`), dan jika selisih refund gateway melebihi sisa tersebut maka ditolak `422` + `Log::critical` + activity log (tidak dibukukan diam-diam). `mark_refunded` membalik sisa pendapatan/PPN/diskon/HPP secara proporsional atas bagian yang belum dibalik, merestorasi sisa stok yang belum diretur secara idempoten (sekali saja), lalu menandai `refunded`.
  - Respons data penjualan (`GET /api/v1/reports/sales`, `GET /api/v1/sales`, `GET /api/v1/sales/{id}`, dan respons `resolve-reconciliation`) kini menyertakan field `origin` (`'booked'`|`'unbooked'`), `unbooked_gateway_refund`, dan `remaining_reversible` (pre-agregasi 2 batch query bebas N+1 di `Sale::attachReconciliationMetadata()`).
  - Di frontend `SalesHistory.jsx`, modal rekonsiliasi menampilkan `origin`, `unbooked_gateway_refund`, dan `remaining_reversible`, serta untuk `origin === 'booked'` (maupun refund penuh Midtrans) otomatis memilih `mark_refunded` dan menyembunyikan/menonaktifkan opsi `accept_payment` dengan penjelasan `"refund melebihi sisa nilai transaksi; gunakan mark_refunded"`.
- **File terkait:** `pos-backend/app/Http/Controllers/Api/MidtransController.php`, `pos-backend/app/Models/Sale.php`, `pos-backend/app/Http/Controllers/Api/ReportController.php`, `pos-backend/app/Http/Controllers/Api/SaleController.php`, `pos-backend/app/Http/Resources/SaleResource.php`, `pos-backend/database/migrations/2026_12_14_000003_add_gateway_refund_journaled_amount_to_sales_table.php`, `pos-frontend/src/pages/superadmin/reports/SalesHistory.jsx`
- **Test yang mengunci:** `pos-backend/tests/Feature/AuditRound5Wave2AccountingAndInfraTest.php` → `midtrans_reconciliation_blocks_accept_when_refunded_flags_manual_conflict_reverses_discount_and_excludes_from_tax_payments`; `pos-backend/tests/Feature/AuditRound6PolishTest.php` → `resolve_sale_reconciliation_accepts_unbooked_partial_refund_and_rejects_full_refund`; `pos-backend/tests/Feature/AuditRound7R7ToR10Test.php` (skenario 1–5 & invarian); `pos-backend/tests/Feature/Concurrency/MySqlR7R8Test.php` (invarian MySQL); `pos-backend/tests/Feature/AuditRound8R13ToR15Test.php` → `test_r15_sales_report_and_sale_detail_expose_reconciliation_origin_and_amounts`; `pos-backend/tests/Feature/AuditRound9R17ToR19Test.php`

### 2.12. Pembalikan Diskon (`5103`) & batas kumulatif PPN (`2102`) pada refund Midtrans + pengecualian dari riwayat Setoran Pajak (`f8c88de`)
- **Dulu (sebelum commit):** Refund/chargeback Midtrans tidak membalik akun Diskon (`5103`) pada transaksi ber-voucher dan tidak membatasi akumulasi pembalikan PPN (`2102`) terhadap pajak asli. Di `GET /api/v1/tax-payments`, jurnal debit PPN (`2102`) dari refund Midtrans (`Sale::class`, deskripsi `Pembalikan PPN ...`) keliru dihitung sebagai "Setoran Pajak Resmi ke Negara" (`total_tax_paid` & `history`). Selain itu, `createAccountingJournals` & `postGatewayRefundCogsJournals` mengecek `cost_per_unit > 0` (mengabaikan HPP `0` sah) dan menulis baris jurnal Rp 0.
- **Sekarang (setelah commit):** `postGatewayRefundMoneyJournals()` membalik Diskon (`Kredit 5103`) dan membatasi total pembalikan Diskon & PPN agar seimbang (`Debit === Kredit`) dan saldo bersih `4101`/`5103`/`2102` tepat `0` pada full refund. `TaxPaymentController::index()` mengecualikan `Sale::class` dan deskripsi `Pembalikan PPN%` dari total & riwayat setoran pajak resmi. HPP historis memakai `!== null` dan jurnal Rp 0 dilewati.
- **File terkait:** `pos-backend/app/Http/Controllers/Api/MidtransController.php`, `pos-backend/app/Http/Controllers/Api/TaxPaymentController.php`
- **Test yang mengunci:** `pos-backend/tests/Feature/AuditRound5Wave2AccountingAndInfraTest.php` → `midtrans_reconciliation_blocks_accept_when_refunded_flags_manual_conflict_reverses_discount_and_excludes_from_tax_payments`

### 2.13. Akurasi Laporan Penjualan, Dashboard Kasir Aktif, dan Laporan Arus Kas (`f8c88de`)
- **Dulu (sebelum commit):**
  - `GET /api/v1/reports/sales`: `summary.total_revenue` & `total_sales` belum mengurangi retur manual (`SaleReturn`).
  - `GET /api/v1/dashboard` (`active_cashiers`): deteksi transaksi tunai memakai pencocokan nama (`cash`/`tunai`) sehingga metode non-tunai bernama `"Cashless Pay"` keliru masuk `expected_cash`, dan belum mengurangi `gateway_refunded_amount`.
  - `GET /api/v1/reports/cash-flow`: filter akun kas memakai negasi nama (`NOT LIKE '%Persediaan%'`/`'%Stok%'`/`'%Piutang%'`), sehingga akun Aset non-kas seperti `"Peralatan Toko"` (kode `1201`) ikut tampil di Arus Kas.
- **Sekarang (setelah commit):**
  - `salesReport` mengurangi total retur manual (`SaleReturn`) pada transaksi `paid`/`completed` dari `summary.total_revenue` & `total_sales` serta menambahkan field `summary.total_returns`.
  - `dashboard` memakai `$sale->paymentMethod->isCash()` dan mengurangi `gateway_refunded_amount`.
  - `cashFlow` memakai scope eksplisit `Account::liquidCashOrBank()` (`is_cash_account = true`), mengecualikan seluruh aset tetap/non-kas.
- **File terkait:** `pos-backend/app/Http/Controllers/Api/ReportController.php`
- **Test yang mengunci:** `pos-backend/tests/Feature/AuditRound5Wave2AccountingAndInfraTest.php` → `reports_developer_stats_and_chatbot_accuracy_are_consistent`

### 2.14. Perbaikan crash 500 & akurasi konteks data Asisten AI Chatbot (`f8c88de`)
- **Dulu (sebelum commit):** `POST /api/v1/chatbot` melempar `500 RelationNotFoundException` saat toko memiliki data `Production` (karena eager-load relasi fiktif `targetProduct`); tidak fallback ke tabel `stores` (termasuk `tax_rate_percent`); perhitungan shift kasir belum mengurangi `gateway_refunded_amount` dan mengurangi semua retur termasuk non-tunai dari `expected_cash`; histori modal ikut memasukkan alokasi laba; menampilkan `$r->reason` (kosong) alih-alih `$r->notes`; membaca `$v->used_count` voucher alih-alih jumlah pemakaian nyata di `sales`; dan menampilkan `$fmtNetProfit` bukan `$fmtRetainedEarnings` untuk akun `3102`.
- **Sekarang (setelah commit):** Menghapus relasi `targetProduct` (tidak lagi 500); memprioritaskan `store->tax_rate_percent` & fallback info toko dari `stores`; mengurangi `gateway_refunded_amount` dan hanya mengurangi retur **tunai** dari `expected_cash`; memfilter histori modal khusus `type = 'capital'`/`NULL`; menampilkan alasan retur dari `$r->notes`; menghitung kuota voucher dari transaksi `sales` aktif (bukan `expired`/`cancelled`); serta memakai `$fmtRetainedEarnings` untuk saldo `3102`.
- **File terkait:** `pos-backend/app/Http/Controllers/Api/ChatbotController.php`
- **Test yang mengunci:** `pos-backend/tests/Feature/AuditRound5Wave2AccountingAndInfraTest.php` → `reports_developer_stats_and_chatbot_accuracy_are_consistent`

### 2.15. Frontend Pengaturan Toko (`Settings.jsx`): blokir logo SVG, tombol reset Midtrans mandiri, & whitelist bank IRIS (`64c1e31`)
- **Dulu (sebelum commit):** Input upload logo menerima `image/svg+xml` (yang kemudian ditolak `422` oleh backend); daftar bank payout memuat `Blu BCA`, `Allo Bank`, dan `Lainnya` (ditolak `422` backend); tidak ada status maupun tombol reset untuk kunci Midtrans mandiri; dan simpan pengaturan selalu mengirim `midtrans_server_key: ""` / `midtrans_client_key: ""`.
- **Sekarang (setelah commit):** Upload logo hanya menerima PNG, JPG, GIF, WebP (menolak SVG di sisi klien); daftar bank payout diselaraskan penuh dengan 21 bank/e-wallet whitelist IRIS backend; menampilkan badge `"Kunci Mandiri Aktif"`, placeholder `"Tersimpan — kosongkan jika tidak ingin mengubah"`, serta tombol `"Reset ke Gateway Platform"` (`clear_custom_midtrans_keys: true`); dan hanya mengirim `midtrans_server_key`/`midtrans_client_key` jika benar-benar diisi.
- **File terkait:** `pos-frontend/src/pages/superadmin/Settings.jsx`
- **Test yang mengunci:** Belum ada automated test (hanya verifikasi build/manual)

### 2.16. Frontend Metode Pembayaran (`PaymentMethods.jsx`): proteksi visual metode sistem & pelurusan info Gateway (`64c1e31`)
- **Dulu (sebelum commit):** Metode sistem (`is_system`) masih menampilkan tombol Hapus dan dropdown Tipe yang dapat diubah; tidak ada badge `Gateway Midtrans`/`Bawaan Sistem`; dan teks tips salah menyebut bahwa memberi nama mengandung kata `QRIS`/`Midtrans` akan otomatis memunculkan barcode QRIS.
- **Sekarang (setelah commit):** Menampilkan badge `Gateway Midtrans` (`is_gateway`) dan `Bawaan Sistem` (`is_system`); menyembunyikan tombol Hapus dan mengunci Tipe Pembayaran pada metode sistem; serta meluruskan info bahwa popup QRIS dinamis hanya aktif pada metode bawaan bertanda **Gateway Midtrans**.
- **File terkait:** `pos-frontend/src/pages/superadmin/PaymentMethods.jsx`
- **Test yang mengunci:** Belum ada automated test (hanya verifikasi build/manual)

### 2.17. Frontend Pencairan Dana (`Payouts.jsx`): badge `processing`/`needs_reconciliation` & dukungan tarif/biaya `0` (`64c1e31`)
- **Dulu (sebelum commit):** Status `processing` dan `needs_reconciliation` tampil sebagai status default (`Menunggu`); operator `||` pada `mdr_fee_percent || 0.7`, `platform_fee_percent || 0.3`, dan `payout_admin_fee || 2500` salah menampilkan angka default ketika nilainya `0`.
- **Sekarang (setelah commit):** Menampilkan badge khusus `"Sedang Diproses Bank"` (`processing`) dan `"Perlu Rekonsiliasi"` (`needs_reconciliation`); mengganti `||` menjadi `??` agar tarif `0%` dan biaya admin `Rp 0` ditampilkan akurat.
- **File terkait:** `pos-frontend/src/pages/superadmin/Payouts.jsx`
- **Test yang mengunci:** Belum ada automated test (hanya verifikasi build/manual)

### 2.18. Frontend Akun & Sumber Dana Kas/Bank seragam via `is_cash_account` & bebas spam toast silent refresh (`64c1e31`)
- **Dulu (sebelum commit):** Tab `cash_bank` & dropdown sumber dana pada `Accounts`, `CapitalDeposits`, `Expenses`, `ProductPlannings`, dan `ProfitAllocation` masih memfilter `type === 'Aset' && code !== '1103'` (akun aset non-kas muncul lalu gagal `422` saat submit); di `Accounts.jsx`, semua akun Aset non-1103 diberi badge `Kas & Bank` dan modal edit non-Aset menampilkan label terkunci `"Harta / Kas"`; serta silent auto-refresh memunculkan spam toast error (di `ProductPlannings` berbahasa Inggris).
- **Sekarang (setelah commit):** Seluruh halaman tersebut memfilter ketat menggunakan `Boolean(acc.is_cash_account)`; `Accounts.jsx` menampilkan badge `Aset Non-Kas` untuk Aset dengan `is_cash_account = false`, menampilkan label tipe akun sebenarnya saat mode edit, dan otomatis memaksa `is_cash_account = false` bila kode `1103` atau tipe bukan `Aset`; silent fetch error tidak lagi menampilkan toast dan pesan error `ProductPlannings` berbahasa Indonesia.
- **File terkait:** `pos-frontend/src/pages/superadmin/Accounts.jsx`, `pos-frontend/src/pages/superadmin/CapitalDeposits.jsx`, `pos-frontend/src/pages/superadmin/Expenses.jsx`, `pos-frontend/src/pages/superadmin/ProductPlannings.jsx`, `pos-frontend/src/pages/superadmin/reports/ProfitAllocation.jsx`, `pos-frontend/src/pages/superadmin/PaymentMethods.jsx`, `pos-frontend/src/pages/superadmin/Payouts.jsx`
- **Test yang mengunci:** Belum ada automated test (hanya verifikasi build/manual)

### 2.19. Frontend Filter Tanggal Laporan anti geser `-1 hari` (`parseLocalDate`), penanda Refund Parsial, & proteksi modal Rekonsiliasi di Riwayat Penjualan (`64c1e31`, `fix/pre-deploy-polish-2`)
- **Dulu (sebelum commit):** 8 halaman laporan/operasional mengirim `new Date("YYYY-MM-DD")` (parsed UTC) ke `DatePicker` sehingga rawan bergeser `-1 hari` di zona waktu non-UTC; di `SalesHistory.jsx` transaksi `paid`/`completed` dengan refund parsial gateway tidak menampilkan indikator refund, dan modal rekonsiliasi selalu menampilkan opsi `accept_payment` tanpa membedakan `origin` (`booked` vs `unbooked`).
- **Sekarang (setelah commit):** Menggunakan helper baru `parseLocalDate()` di `utils/date.js` pada semua `DatePicker` (serta `formatLocalDate` dan perbandingan string ISO di `Expenses.jsx`). `SalesHistory.jsx` kini menampilkan badge `Refund Parsial` dan rincian `Refund Gateway: -Rp ...` bila `gateway_refunded_amount > 0`, serta pada modal rekonsiliasi menampilkan `origin`, `unbooked_gateway_refund`, dan `remaining_reversible`, sambil menyembunyikan/menonaktifkan `accept_payment` untuk transaksi `origin = 'booked'` (maupun refund penuh Midtrans) dengan penjelasan `"refund melebihi sisa nilai transaksi; gunakan mark_refunded"`.
- **File terkait:** `pos-frontend/src/utils/date.js`, `pos-frontend/src/pages/superadmin/CashierSessions.jsx`, `pos-frontend/src/pages/superadmin/Expenses.jsx`, `pos-frontend/src/pages/superadmin/GeneralLedger.jsx`, `pos-frontend/src/pages/superadmin/reports/BalanceSheet.jsx`, `pos-frontend/src/pages/superadmin/reports/CashFlow.jsx`, `pos-frontend/src/pages/superadmin/reports/ProfitLoss.jsx`, `pos-frontend/src/pages/superadmin/reports/SalesHistory.jsx`, `pos-frontend/src/pages/superadmin/reports/StockReports.jsx`
- **Test yang mengunci:** Belum ada automated test UI (metadata API `origin`/`unbooked_gateway_refund`/`remaining_reversible` dikunci oleh `AuditRound8R13ToR15Test::test_r15_sales_report_and_sale_detail_expose_reconciliation_origin_and_amounts`, frontend diverifikasi lewat `npm run build`)

---

## 3. Developer

### 3.1. Pemblokiran endpoint operasional toko bagi akun Developer (`store_id = null`) (`39c81ba`, `f8c88de`)
- **Dulu (sebelum commit):** Akun Developer (yang tidak terikat toko) dapat memanggil `POST /api/v1/chatbot`, `GET/POST /api/v1/tax-payments`, `POST /api/v1/expenses`, dan `POST /api/v1/accounts` — berisiko membaca/menulis buku besar milik toko acak atau merusak jurnal lintas tenant.
- **Sekarang (setelah commit):**
  - `POST /api/v1/chatbot` dipindah ke grup khusus `role:Superadmin` dan dicegat `403` bila `store_id` kosong.
  - `GET /api/v1/tax-payments` & `POST /api/v1/tax-payments` ditolak `403 Forbidden` bila `store_id` kosong.
  - `POST /api/v1/expenses` dipindah ke grup `role:Superadmin|Kasir` serta ditolak `403` oleh `StoreExpenseRequest` & `ExpenseController` bila `store_id` kosong.
  - `POST /api/v1/accounts` ditolak `422 Unprocessable Entity` bila `store_id` kosong.
- **File terkait:** `pos-backend/routes/api.php`, `pos-backend/app/Http/Controllers/Api/ChatbotController.php`, `pos-backend/app/Http/Controllers/Api/TaxPaymentController.php`, `pos-backend/app/Http/Controllers/Api/ExpenseController.php`, `pos-backend/app/Http/Requests/StoreExpenseRequest.php`, `pos-backend/app/Http/Controllers/Api/AccountController.php`
- **Test yang mengunci:** `pos-backend/tests/Feature/AuditRound5Wave1SecurityTest.php` → `developer_cannot_corrupt_store_ledgers_and_account_3102_is_store_scoped`; `pos-backend/tests/Feature/AuditRound5Wave2AccountingAndInfraTest.php` → `reports_developer_stats_and_chatbot_accuracy_are_consistent` *(untuk `POST /api/v1/accounts` 422 tanpa `store_id`: belum ada automated test khusus)*

### 3.2. Isolasi multi-tenant saat Developer menginspeksi akun `3102` & membayar PO toko (`39c81ba`)
- **Dulu (sebelum commit):** Saat Developer memanggil `GET /api/v1/accounts/{account}/transactions` untuk akun `3102` (Laba Ditahan) milik Toko A, pendapatan & biaya seluruh toko tercampur karena `StoreScope` tidak memfilter Developer. Saat Developer memanggil `POST /api/v1/payments/purchase/{poTokoA}`, validasi `account_id` melewati filter `store_id` sehingga kas Toko B bisa dipakai membayar PO Toko A.
- **Sekarang (setelah commit):** `AccountController::getTransactions()` mengunci semua query `JournalEntry` dan `Account` secara eksplisit ke `where('store_id', $account->store_id)`. `PaymentController::payPurchase()` mengunci validasi & lookup `account_id` serta akun Hutang `2101` ke `$productPlanning->store_id` (akun kas toko lain ditolak `422`).
- **File terkait:** `pos-backend/app/Http/Controllers/Api/AccountController.php`, `pos-backend/app/Http/Controllers/Api/PaymentController.php`
- **Test yang mengunci:** `pos-backend/tests/Feature/AuditRound5Wave1SecurityTest.php` → `developer_cannot_corrupt_store_ledgers_and_account_3102_is_store_scoped`

### 3.3. Update toko oleh Developer dijalankan atomik & mencabut token owner saat kredensial berubah (`39c81ba`)
- **Dulu (sebelum commit):** `PUT /api/v1/developer/stores/{id}` memperbarui `store` dan `owner` di luar transaksi DB, dan mengubah `owner_email` atau `password` owner tidak mencabut token Sanctum owner yang sedang aktif.
- **Sekarang (setelah commit):** Pembaruan `store` & `owner` dibungkus `DB::transaction`, memakai `Hash::make()`, dan secara otomatis mencabut seluruh token Sanctum milik owner (`$owner->tokens()->delete()`) setiap kali `owner_email` atau `password` berubah.
- **File terkait:** `pos-backend/app/Http/Controllers/Api/DeveloperController.php`
- **Test yang mengunci:** `pos-backend/tests/Feature/AuditRound5Wave1SecurityTest.php` → `update_user_request_blocks_cross_tenant_oracle_and_peer_superadmin_takeover`

### 3.4. Larangan self-demotion Developer & normalisasi `store_id = null` saat kelola akun Developer (`39c81ba`)
- **Dulu (sebelum commit):** Hanya Superadmin yang dilarang menurunkan role dirinya sendiri (Developer dapat mencabut role `Developer` dari akunnya sendiri). Selain itu, `StoreUserRequest` & `UpdateUserRequest` tidak memaksa `$targetStoreId = null` untuk pengecekan keunikan `username` ketika target role adalah `Developer`.
- **Sekarang (setelah commit):** Developer yang mencoba menghapus/mengganti role `Developer` dari akunnya sendiri ditolak `422 Unprocessable Entity`. Pada validasi `StoreUserRequest`/`UpdateUserRequest`, `$targetStoreId` otomatis bernilai `null` bila target role mencakup `Developer`.
- **File terkait:** `pos-backend/app/Http/Controllers/Api/UserController.php`, `pos-backend/app/Http/Requests/StoreUserRequest.php`, `pos-backend/app/Http/Requests/UpdateUserRequest.php`
- **Test yang mengunci:** Belum ada automated test backend khusus self-demotion Developer

### 3.5. Akurasi statistik & komisi platform di `GET /api/v1/developer/platform-stats` dan `GET /api/v1/developer/stores` (`f8c88de`)
- **Dulu (sebelum commit):**
  - Query penjualan hanya memfilter `payment_status = 'paid'` (mengabaikan `'completed'`) dan mendeteksi transaksi QRIS dari `name LIKE '%QRIS%'`/`'%Midtrans%'` (salah menghitung metode offline seperti QRIS Statis).
  - `total_qris_commission` dihitung sebagai `totalQrisVolume * platform_fee_percent_saat_ini / 100` — keliru memasukkan transaksi `store_custom`, berubah retrospektif ketika tarif diubah, dan menghilangkan hak komisi atas transaksi settled yang di-refund penuh.
  - `getStores()` tidak mengurangi `gateway_refunded_amount` dan tidak memfilter `sale_returns` hanya pada transaksi `paid`/`completed`.
- **Sekarang (setelah commit):**
  - Menghitung `paid` & `completed` dan mendeteksi gateway secara eksplisit melalui `midtrans_transaction_id != ''` atau `payment_methods.is_gateway = true`.
  - `total_qris_commission` (dan `total_platform_revenue`) dihitung **khusus** transaksi `platform_developer` (mengecualikan `store_custom`), memakai snapshot `platform_fee_amount` (fallback ke `PlatformFeeCalculator` untuk data legacy NULL), tetap mencakup transaksi settled yang di-refund penuh/chargeback, dan kebal terhadap perubahan tarif di masa mendatang.
  - `getStores()` mengurangi `gateway_refunded_amount` pada volume penjualan & volume QRIS bersih serta membatasi `sale_returns` pada transaksi `paid`/`completed`.
- **File terkait:** `pos-backend/app/Http/Controllers/Api/DeveloperController.php`
- **Test yang mengunci:** `pos-backend/tests/Feature/AuditRound5Wave2AccountingAndInfraTest.php` → `reports_developer_stats_and_chatbot_accuracy_are_consistent`

### 3.6. Penghapusan fallback berbahaya `MidtransIrisService` ke `midtrans_server_key` Snap (`f8c88de`)
- **Dulu (sebelum commit):** Jika `midtrans_iris_api_key` kosong, `MidtransIrisService` otomatis fallback menggunakan `midtrans_server_key` milik Midtrans Snap dan menganggap `SB-Mid-server` sebagai test key.
- **Sekarang (setelah commit):** `MidtransIrisService` **hanya** membaca `midtrans_iris_api_key` (pengaturan global atau `config('midtrans.iris_api_key')`) tanpa fallback ke `midtrans_server_key`. Jika key kosong atau mengandung `TEST`/`DEMO`, pencairan masuk mode demo (`is_demo: true`) alih-alih mengirim key Snap yang salah ke API IRIS.
- **File terkait:** `pos-backend/app/Services/MidtransIrisService.php`
- **Test yang mengunci:** `pos-backend/tests/Feature/AuditRound5Wave2AccountingAndInfraTest.php` → `midtrans_webhook_404_returns_422_check_status_rejects_amount_mismatch_and_iris_has_no_key_fallback`

### 3.7. Frontend Portal Developer (`DeveloperPortal.jsx`): tombol Sinkronkan IRIS, cegah auto-refresh timpa form, URL webhook `/api/v1`, & akurasi fee (`64c1e31`)
- **Dulu (sebelum commit):** Auto-refresh tiap 15 detik ikut memuat ulang `/developer/settings` sehingga menimpa isian form yang sedang diketik; tidak ada tombol sinkronisasi status IRIS untuk payout `processing`; modal disburse tidak menutup/me-refresh saat server membalas `5xx`/`needs_reconciliation`; URL webhook yang disalin salah (`.../api/midtrans/callback` tanpa `/v1`); dan tabel QRIS terbaru menghitung fee `store_custom` dengan `final_amount * fee_percent / 100` serta membaca `sale.invoice_number` (tidak ada).
- **Sekarang (setelah commit):** Auto-refresh dipisah hanya memanggil `fetchStatsAndPayouts(true)` (tidak lagi menimpa form pengaturan dan tidak spam toast saat silent error); ditambahkan tombol **"Sinkronkan IRIS"** (`POST /developer/payouts/{id}/sync-iris`) untuk payout `processing` ber-`iris_reference_no`; modal disburse otomatis ditutup & data di-refresh bila muncul `needs_reconciliation` atau `>= 500`; URL webhook diturunkan dari `api.defaults.baseURL` (`.../api/v1/midtrans/callback`); dan tabel QRIS menampilkan fee `0` untuk `store_custom`, memprioritaskan `sale.platform_fee_amount`, serta menampilkan `sale.midtrans_order_id || #INV-${sale.id}`.
- **File terkait:** `pos-frontend/src/pages/developer/DeveloperPortal.jsx`
- **Test yang mengunci:** Belum ada automated test (hanya verifikasi build/manual)

### 3.8. Frontend Manajemen Toko & Pengguna (`Stores.jsx`): edit akun sendiri via OTP + Password Lama, kunci role sendiri, & whitelist bank IRIS (`64c1e31`)
- **Dulu (sebelum commit):** Modal edit user tidak menyediakan `Kirim OTP`, input `otp`, maupun `current_password` sehingga Developer selalu gagal `422` saat mengubah email/password akunnya sendiri; dropdown Role tetap terbuka saat edit diri sendiri; email wajib diisi untuk Kasir (dan mengirim `""` bukan `null`); form edit toko memasukkan string placeholder `'Belum Ada Akun'`/`'-'` ke field owner; daftar bank memuat `'Lainnya'`.
- **Sekarang (setelah commit):** Saat `isEditingSelf`, form menampilkan tombol `Kirim OTP` + input 6-digit OTP bila email berubah, mewajibkan `current_password` bila email/password berubah, dan mengunci Role sebagai read-only (`Tidak dapat mengubah role akun sendiri`). Email menjadi opsional untuk Kasir (dikirim `null` jika kosong); placeholder `'Belum Ada Akun'`/`'-'` dibersihkan; daftar bank diselaraskan penuh dengan whitelist IRIS backend; dan silent refresh error tidak lagi menampilkan toast.
- **File terkait:** `pos-frontend/src/pages/developer/Stores.jsx`
- **Test yang mengunci:** Belum ada automated test (hanya verifikasi build/manual)

### 3.9. Redirect unauthenticated & logout Developer diarahkan ke `/developer/login` (`64c1e31`)
- **Dulu (sebelum commit):** `ProtectedRoute` dan tombol Logout di `SuperadminLayout` selalu mengarahkan user (termasuk Developer) ke `/login`.
- **Sekarang (setelah commit):** `ProtectedRoute` mengarahkan akses tanpa sesi pada rute Developer (`/superadmin/developer*`, `/superadmin/stores*`, `/developer*`, atau `allowedRoles=['Developer']`) ke `/developer/login`, dan logout dari akun Developer di `SuperadminLayout` juga mengarah ke `/developer/login`.
- **File terkait:** `pos-frontend/src/components/ProtectedRoute.jsx`, `pos-frontend/src/components/layouts/SuperadminLayout.jsx`
- **Test yang mengunci:** Belum ada automated test (hanya verifikasi build/manual)

---

## 4. Publik / API & Sistem

### 4.1. Auth: blokir user soft-deleted & toko non-aktif, normalisasi login nomor HP `08`/`628`, & logout aman `TransientToken` (`39c81ba`)
- **Dulu (sebelum commit):**
  - Login umum (`POST /api/v1/login`) dan lupa sandi (`POST /api/v1/auth/forgot-password`) memakai `User::withoutGlobalScopes()`, sehingga akun soft-deleted masih dapat login/menerima OTP, dan akun soft-deleted di Toko A dengan username sama memblokir login user aktif di Toko B.
  - Login dengan nomor HP hanya mencocokkan string persis (format `08...` vs `628...` gagal cocok), dan pada reset password nomor HP ambigu diam-diam memilih user pertama.
  - Login & lupa sandi tidak memeriksa apakah toko user berstatus `active`.
  - `POST /api/v1/logout` memanggil `currentAccessToken()->delete()` tanpa mengecek tipe token (error `500` bila memakai `TransientToken`).
  - `GET /api/v1/users` hanya memfilter `store_id` bila `!empty($user->store_id)` (fail-open jika user non-Developer tidak punya `store_id`).
- **Sekarang (setelah commit):**
  - Memakai `User::query()` (menghormati soft-delete): user soft-deleted ditolak `401` saat login, diabaikan (respons generik `200`, tanpa kirim OTP) saat forgot-password, dan tidak menghalangi username aktif di toko lain.
  - Login dan lupa sandi menormalisasi nomor HP (`raw`, digit bersih, `62...`, `0...`): login menolak `422` bila HP cocok >1 akun aktif, dan forgot-password melewatinya (log warning + respons generik `200`).
  - User yang terikat toko dengan `status !== 'active'` ditolak `403 Forbidden` saat login dan dilewati saat forgot-password.
  - `logout()` hanya memanggil `delete()` jika token merupakan `PersonalAccessToken`.
  - `UserController::index()` fail-closed (`403`) bila user non-Developer tidak memiliki `store_id`.
- **File terkait:** `pos-backend/app/Http/Controllers/Api/AuthController.php`, `pos-backend/app/Http/Controllers/Api/UserController.php`
- **Test yang mengunci:** `pos-backend/tests/Feature/AuditRound5Wave1SecurityTest.php` → `soft_deleted_user_cannot_login_or_reset_password_and_destroy_revokes_tokens`, `suspended_store_users_are_blocked_from_login`, `contact_otp_has_cooldown_and_store_registration_hashes_password_and_sets_verified_and_expiry` *(fail-closed non-Developer `store_id=null` pada `GET /users` dan normalisasi login HP ambigu belum memiliki test terpisah)*

### 4.2. Reset Password OTP: anti multi-token replay (`reset_gen_*`), kirim-dulu-baru-simpan + rollback kuota, & atomik DB transaction (`39c81ba`)
- **Dulu (sebelum commit):** Meminta 2 `reset_token` paralel (Token 1 & Token 2) lalu menyelesaikan reset dengan Token 2 membiarkan Token 1 tetap valid dan bisa di-replay; OTP disimpan ke cache/DB *sebelum* pengiriman berhasil (gagal kirim membakar kuota 3x/15 menit & menimpa OTP lama); validasi awal `resetPassword` tidak menyertakan `min:6`; penyimpanan password & cabut token tidak berada dalam `DB::transaction`; dan lock TTL 10 detik.
- **Sekarang (setelah commit):** OTP dikirim terlebih dahulu sebelum disimpan; kegagalan kirim (termasuk fallback email) mengembalikan 1 kuota permintaan tanpa menimpa OTP valid sebelumnya. Setiap `reset_token` modern diikat ke `reset_token_gen_{$token}` & OTP miliknya sendiri (tanpa fallback DB/token lain); saat reset berhasil, `reset_gen_{$resetKey}` dinaikkan sehingga seluruh `reset_token` paralel lama langsung ditolak `422`. `resetPassword()` mewajibkan `min:6` di validasi awal (sebelum aturan 8 karakter Superadmin/Developer), mengeksekusi simpan password + cabut semua token secara atomik dalam `DB::transaction`, dan lock TTL ditingkatkan ke 25 detik (sleep 50ms).
- **File terkait:** `pos-backend/app/Http/Controllers/Api/AuthController.php`
- **Test yang mengunci:** `pos-backend/tests/Feature/AuditRound5Wave1SecurityTest.php` → `completing_password_reset_invalidates_all_earlier_reset_tokens_for_the_same_account`

### 4.3. Registrasi Toko & OTP: hash password di cache, tolak mailer `log`/`array` non-local, batas 3x resend atomik, `email_verified_at`, & `expires_at` (`39c81ba`)
- **Dulu (sebelum commit):**
  - `POST /api/v1/register-store/request-otp` menyimpan **password plaintext** ke store cache *sebelum* OTP berhasil terkirim dan tidak memeriksa hasil kirim.
  - `OtpVerificationService::sendEmailOtp()` mengembalikan `true` walau `MAIL_MAILER` adalah `log`/`array` di lingkungan production/staging.
  - `POST /api/v1/register-store/resend-otp` tidak memakai lock/cooldown atomik dan **tidak membatasi jumlah kirim ulang**.
  - `POST /api/v1/register-store/verify-otp` membuat slug dengan `time()`, mencoba mengisi `email_verified_at` via mass-assignment (tidak di-fillable sehingga tetap `NULL`), dan menerbitkan Sanctum token tanpa masa berlaku / tanpa `expires_at` di respons.
- **Sekarang (setelah commit):**
  - OTP dikirim terlebih dahulu (`503` jika gagal, tanpa membuat sesi cache) dan password di-hash (`Hash::make`) *sebelum* disimpan ke cache.
  - `sendEmailOtp()` mengembalikan `false` (`503`) di lingkungan non-`local`/non-`testing` bila `MAIL_MAILER` adalah `log` atau `array`.
  - `resendOtp()` dilindungi `withRegistrationLock` (TTL `max(25, $seconds + 10)`), cooldown atomik `Cache::add` 60 detik, dan dibatasi maksimal **3x resend** (`MAX_RESEND_COUNT = 3`, percobaan ke-4 → `429`). Gagal kirim membatalkan cooldown dan balas `503`.
  - `verifyAndRegister()` menghasilkan slug acak 6 karakter anti-bentrok, menyetel `email_verified_at = now()` secara eksplisit (`save()`), dan menerbitkan token Sanctum bermasa berlaku sesuai `config('sanctum.expiration')` beserta field `expires_at` (ISO 8601) pada respons `201`.
- **File terkait:** `pos-backend/app/Http/Controllers/Api/StoreRegistrationController.php`, `pos-backend/app/Services/OtpVerificationService.php`
- **Test yang mengunci:** `pos-backend/tests/Feature/AuditRound5Wave1SecurityTest.php` → `contact_otp_has_cooldown_and_store_registration_hashes_password_and_sets_verified_and_expiry` *(batas `MAX_RESEND_COUNT = 3` dan penolakan `sendEmailOtp` non-local `log`/`array` belum memiliki test khusus)*

### 4.4. Webhook Midtrans: Status API `404` membalas `422` permanen (cegah retry storm `503`) (`f8c88de`)
- **Dulu (sebelum commit):** `MidtransService::checkStatus()` mengembalikan `null` baik saat Status API membalas `404 Not Found` maupun saat timeout/5xx; akibatnya webhook platform membalas `503 Service Unavailable` untuk order tak dikenal dan memicu retry storm berulang dari Midtrans.
- **Sekarang (setelah commit):** `MidtransService::checkStatusDetailed()` membedakan `not_found` (HTTP 404 atau `status_code === '404'`) dari error transient. Webhook membalas `422 Unprocessable Entity` untuk 404 (berhenti retry) dan hanya membalas `503` untuk gangguan jaringan/5xx.
- **File terkait:** `pos-backend/app/Services/MidtransService.php`, `pos-backend/app/Http/Controllers/Api/MidtransController.php`
- **Test yang mengunci:** `pos-backend/tests/Feature/AuditRound5Wave2AccountingAndInfraTest.php` → `midtrans_webhook_404_returns_422_check_status_rejects_amount_mismatch_and_iris_has_no_key_fallback`

### 4.5. Webhook Midtrans: penjaga konflik Retur POS Manual + Refund Midtrans & anti double-restock/double-HPP (`f8c88de`)
- **Dulu (sebelum commit):** Jika transaksi QRIS sudah mengalami retur manual di POS lalu masuk webhook refund Midtrans yang total kumulatifnya melebihi `final_amount`, sistem tetap memposting jurnal pembalik uang dan merestock produk dua kali. Pada full refund setelah retur parsial yang masih sah, `postGatewayRefundCogsJournals()` & `restoreStockIfDeducted()` juga membalik seluruh kuantitas tanpa mengurangi qty yang sudah diretur manual.
- **Sekarang (setelah commit):** Jika `existingManualRefunds > 0` dan `existingManualRefunds + gatewayRefund > final_amount + 0.01`, sistem menahan jurnal & restock ganda, mencatat `Log::critical` + activity log, dan menandai sale sebagai `needs_reconciliation`. Pada full refund yang sah, pembalikan stok & HPP otomatis mengurangi kuantitas yang sudah diretur manual (`getAlreadyReturnedQtyByProduct()`).
- **File terkait:** `pos-backend/app/Http/Controllers/Api/MidtransController.php`
- **Test yang mengunci:** `pos-backend/tests/Feature/AuditRound5Wave2AccountingAndInfraTest.php` → `midtrans_reconciliation_blocks_accept_when_refunded_flags_manual_conflict_reverses_discount_and_excludes_from_tax_payments`

### 4.6. `MidtransService::createSnapTransaction` tidak menyamarkan error key Sandbox nyata (`SB-Mid-server-*`) menjadi token `DEMO-` (`f8c88de`)
- **Dulu (sebelum commit):** Di lingkungan `local`/`testing`, bila API Snap gagal dengan key Sandbox nyata (`SB-Mid-server-*`), sistem diam-diam mengembalikan token `DEMO-...` palsu.
- **Sekarang (setelah commit):** Fallback token `DEMO-` hanya aktif jika `serverKey` kosong atau mengandung `TEST`/`DEMO`. Kegagalan dengan key `SB-Mid-server-*` kini diteruskan sebagai error nyata.
- **File terkait:** `pos-backend/app/Services/MidtransService.php`
- **Test yang mengunci:** Belum ada automated test khusus cabang penolakan fallback demo untuk key `SB-Mid-server-*`

### 4.7. Isolasi multi-tenant menyeluruh pada `StockMovement`, `StockAdjustment`, PO/Retur Pembelian, & deduplikasi rute API (`39c81ba`)
- **Dulu (sebelum commit):**
  - Model `StockMovement` dan `StockAdjustment` tidak memakai trait `BelongsToStore`.
  - Pembuatan `StockMovement` di `SaleController`, `SaleReturnController`, `PurchaseOrderController`, `PurchaseReturnController` dan `JournalEntry` di `PurchaseOrderController` tidak menyertakan `store_id` eksplisit; `ProductPlanningController` dan `PurchaseReturnController` masih memiliki fallback `?? Account::where('code', ...)` tanpa `store_id`.
  - Rute yatim `POST /api/v1/reports/profit-loss/export` masih terdaftar, dan `apiResource` untuk `categories`, `products`, `accounts`, `payment-methods` tumpang tindih dengan rute `GET index` di grup gabungan.
- **Sekarang (setelah commit):**
  - `StockMovement` dan `StockAdjustment` memakai trait `BelongsToStore`.
  - Seluruh pembuatan `StockMovement` & `JournalEntry` mengisi `store_id` eksplisit dan seluruh lookup akun (`1101`, `1103`, `2101`) wajib strict per `store_id` tanpa fallback lintas toko.
  - Rute `POST /api/v1/reports/profit-loss/export` dihapus (`404`/`405` jika dipanggil), dan `apiResource` pada keempat master data memakai `->except(['index'])`.
  - Parameter `start_date`/`end_date`/`search` di `AccountController::index()` & `getTransactions()` divalidasi (`nullable|date`, `search` max 150) dan difilter dengan `whereDate()`.
- **File terkait:** `pos-backend/app/Models/StockMovement.php`, `pos-backend/app/Models/StockAdjustment.php`, `pos-backend/app/Http/Controllers/Api/SaleController.php`, `pos-backend/app/Http/Controllers/Api/SaleReturnController.php`, `pos-backend/app/Http/Controllers/Api/PurchaseOrderController.php`, `pos-backend/app/Http/Controllers/Api/PurchaseReturnController.php`, `pos-backend/app/Http/Controllers/Api/ProductPlanningController.php`, `pos-backend/app/Http/Controllers/Api/AccountController.php`, `pos-backend/routes/api.php`
- **Test yang mengunci:** `pos-backend/tests/Feature/AuditRound5Wave1SecurityTest.php` → `stock_history_blocks_cross_tenant_idor_and_enforces_store_scope`, `contact_otp_has_cooldown_and_store_registration_hashes_password_and_sets_verified_and_expiry` *(penghapusan rute `profit-loss/export` dan validasi tanggal `AccountController` belum memiliki test khusus)*

### 4.8. Trusted Proxies cache-safe & pemisahan `LockTimeoutException` HTTP `429` (OTP) vs `503` (Non-OTP) (`f8c88de`)
- **Dulu (sebelum commit):**
  - `bootstrap/app.php` membaca `env('TRUSTED_PROXIES')` langsung sehingga tidak bekerja saat `php artisan config:cache` aktif.
  - Handler `LockTimeoutException` menganggap seluruh `api/*/users/*` sebagai rute OTP (`429`), sementara `register-store/request-otp`, `register-store/resend-otp`, dan `users/request-contact-otp` tidak masuk daftar OTP (membalas `503`).
- **Sekarang (setelah commit):**
  - Pembacaan `env()` di `bootstrap/app.php` dihapus; middleware `TrustProxies` membaca `config/trustedproxy.php` secara langsung (cache-safe + mendukung `HEADER_X_FORWARDED_PREFIX`).
  - `LockTimeoutException` membalas `429 Too Many Requests` untuk `auth/forgot-password`, `auth/verify-reset-otp`, `auth/reset-password`, `register-store/request-otp`, `register-store/verify-otp`, `register-store/resend-otp`, `users/request-contact-otp`, dan `api/*/users/*` **hanya jika payload menyertakan field `otp`**; sedangkan update `api/*/users/*` tanpa `otp` membalas `503 Service Unavailable` + header `Retry-After`.
- **File terkait:** `pos-backend/bootstrap/app.php`
- **Test yang mengunci:** `pos-backend/tests/Feature/AuditRound4R6TrustedProxiesTest.php` → `trusted_proxies_config_exists_and_defaults_to_null_while_respecting_configured_proxy_ips`; `pos-backend/tests/Feature/AuditRound5Wave2AccountingAndInfraTest.php` → `preflight_checks_wildcard_proxy_and_unconditional_cors_and_lock_timeout_splits_otp_vs_non_otp_user_routes`

### 4.9. CLI `php artisan app:preflight`: diperluas menjadi 11 pengecekan keamanan deploy (`f8c88de`)
- **Dulu (sebelum commit):** Hanya memeriksa 4 hal (`APP_DEBUG`, `MAIL_MAILER`, `MIDTRANS_SERVER_KEY` kosong, dan `CORS_ALLOWED_ORIGINS` berisi `*`/`localhost`/`127.0.0.1` **hanya jika `APP_URL` berawalan `https://`**).
- **Sekarang (setelah commit):** Memeriksa 11 poin dengan pemisahan `failures` (exit failure) & `warnings`: (1) `APP_KEY` kosong, (2) `APP_ENV=local`, (3) `APP_DEBUG=true` non-local, (4) `MAIL_MAILER` `log`/`array`, (5) `CACHE_STORE` `null`/`array` non-testing (warning untuk `file`), (6) `SANCTUM_TOKEN_EXPIRATION` harus `1..43200` menit, (7) `TRUSTED_PROXIES` tidak boleh `*`/`**`, (8) `MIDTRANS_SERVER_KEY` kosong atau key Sandbox/Test/Demo di production, (9) `MIDTRANS_IRIS_API_KEY` kosong/Test/Demo di production (warning di non-production), (10) `CORS_ALLOWED_ORIGINS` kosong atau mengandung `*`/`localhost`/`127.0.0.1`/`::1`/`0.0.0.0` di semua lingkungan non-local **tanpa syarat HTTPS**, dan (11) `REVERB_APP_SECRET` kosong/default lemah saat driver `reverb` di production (warning di non-production).
- **File terkait:** `pos-backend/app/Console/Commands/AppPreflightCommand.php`
- **Test yang mengunci:** `pos-backend/tests/Feature/AuditRound5Wave2AccountingAndInfraTest.php` → `preflight_checks_wildcard_proxy_and_unconditional_cors_and_lock_timeout_splits_otp_vs_non_otp_user_routes`; `pos-backend/tests/Feature/AuditRound3T10OtpAndPreflightTest.php` → `app_preflight_command_fails_on_unsafe_config_and_passes_when_safe`

### 4.10. CLI `php artisan app:shift-datetimes-to-app-timezone`: peringatan session TZ MySQL, lock anti paralel, & pelestarian tanggal manual via `is_manual_date` (`f8c88de`, `40a22b1`)
- **Dulu (sebelum commit):** Tidak memeriksa session timezone MySQL/MariaDB, tidak mengecualikan batas tahun 2038 pada `TIMESTAMP`, tidak memiliki `Cache::lock` maupun `lockForUpdate()` marker anti eksekusi paralel, parsing `--before` memakai timezone default app, melewati baris `updated_at` yang `created_at IS NULL`, dan ikut menghitung ulang `journal_entries.date` pada baris bertanggal manual (seperti pembayaran pajak). Pada tahap antara `f8c88de`, sempat ditambahkan pemblokir "+14 jam" (`--force-mysql-tz` / rujukan `DB_TIMEZONE`) serta pengecualian berbasis `journalable_type = Account::class` yang ikut mengecualikan jurnal otomatis `ProfitAllocation`.
- **Sekarang (setelah commit):**
  - Pemeriksaan session timezone MySQL/MariaDB (`TIMEDIFF(NOW(), UTC_TIMESTAMP()) != 00:00:00`) **hanya berupa peringatan non-blocking** — proteksi pemblokir "+14 jam", opsi `--force-mysql-tz`, dan rujukan `DB_TIMEZONE` telah **dihapus** setelah dibuktikan lewat `ShiftDatetimesMySqlTest` di MySQL nyata bahwa kolom `TIMESTAMP` maupun `DATETIME` bergeser tepat `+420` menit baik pada session `+00:00` maupun `+07:00`.
  - Mengecualikan kolom `TIMESTAMP >= 2038-01-19 00:00:00`, mengunci eksekusi dengan `Cache::lock('app_timezone_shift_lock', 600)` + `lockForUpdate()` marker + `insert` atomik, mem-parse `--before` eksplisit sebagai UTC, dan menyertakan baris `created_at IS NULL` untuk `updated_at`.
  - Pengecualian tanggal manual pada recompute `journal_entries.date` menggunakan kolom flag eksplisit **`journal_entries.is_manual_date`** (diisi `true` di `TaxPaymentController`, bukan lagi `journalable_type = Account::class`), sehingga jurnal otomatis `ProfitAllocation` ikut dihitung ulang sementara tanggal pilihan pengguna di pembayaran pajak tetap dipertahankan.
- **File terkait:** `pos-backend/app/Console/Commands/ShiftDatetimesToAppTimezone.php`, `pos-backend/app/Http/Controllers/Api/TaxPaymentController.php`, `pos-backend/database/migrations/2026_12_14_000002_add_is_manual_date_to_journal_entries_table.php`
- **Test yang mengunci:** `pos-backend/tests/Feature/AuditRound4R1TimezoneCutoverTest.php` → `confirm_without_before_and_without_maintenance_or_allow_live_are_rejected`, `cutover_exclusions_manual_date_preservation_dry_run_marker_and_second_run_lock`; `pos-backend/tests/Feature/AuditRound6PolishTest.php` → `timezone_shift_recomputes_automatic_profit_allocation_date_while_preserving_manual_tax_payment_date`; `pos-backend/tests/Feature/Concurrency/ShiftDatetimesMySqlTest.php`

### 4.11. CLI `sales:backfill-fees` & penjadwalan otomatis `payouts:sync-iris` (`f8c88de`)
- **Dulu (sebelum commit):** `php artisan sales:backfill-fees` hanya mem-backfill transaksi `paid`/`completed` (melewatkan transaksi `refunded`/`chargeback` yang sempat settled dan tidak mengecek `paymentMethod.is_gateway = true`). Sinkronisasi status IRIS (`payouts:sync-iris`) belum terjadwal di scheduler.
- **Sekarang (setelah commit):** `sales:backfill-fees` turut menyertakan transaksi `refunded`/`chargeback` yang memiliki `journalEntries` dan membatasinya khusus pada `paymentMethod.is_gateway = true`. Di `routes/console.php`, `payouts:sync-iris` dijadwalkan otomatis setiap 5 menit (`everyFiveMinutes()->withoutOverlapping()`).
- **File terkait:** `pos-backend/app/Console/Commands/BackfillSaleFees.php`, `pos-backend/routes/console.php`
- **Test yang mengunci:** `pos-backend/tests/Feature/AuditRound3T6FeeConsistencyTest.php` → `backfill_fees_command_supports_dry_run_and_backfills_legacy_sales_once`; `pos-backend/tests/Feature/AuditRound3T11IrisStatusSyncTest.php` → `queued_iris_response_stays_processing_without_journals_until_synced_to_completed_or_failed` *(cabang `refunded`/`chargeback` di `BackfillSaleFees` dan pendaftaran jadwal `payouts:sync-iris` belum memiliki test khusus)*

### 4.12. Migrasi Database: presisi stok `decimal(15,4)`, `archived_at`, hardening idempoten terpisah, aturan ketat `is_cash_account`, & audit log flag (`39c81ba`, `f8c88de`, `40a22b1`, `06fc60e`, `fix/pre-deploy-polish-2`)
- **Dulu (sebelum commit):**
  - Tabel `stock_movements` & `stock_adjustments` dapat memiliki `store_id = NULL` pada data lama dan belum menggunakan `decimal(15, 4)` untuk kuantitas/stok.
  - Tabel `payout_requests` tidak memiliki kolom `archived_at`; `journal_entries` tidak memiliki `is_manual_date`; `sales` tidak memiliki `gateway_refund_journaled_amount`.
  - Empat migrasi lama sempat diubah langsung pada Wave 2, dan migrasi hardening sempat memiliki `hardenLiquidCashAccountFlags()` yang otomatis menyetel akun `11xx` tanpa `account_number` (seperti `"Kasbon Karyawan"`, `"Uang Muka Pembelian"`, `"Perlengkapan"`, `"Biaya Dibayar Dimuka"`) menjadi `is_cash_account = true`.
- **Sekarang (setelah commit):**
  - Keempat migrasi lama (`2026_10_18_070000`, `2026_12_08_000001`, `2026_12_09_000004`, `2026_12_12_000004`) **dikembalikan ke versi aslinya** (`main` / `ee8305c`).
  - `2026_12_13_000001_harden_stock_tables_and_backfill_store_id.php` mem-backfill `store_id` dari `products`/`materials` menggunakan **parameter binding** (`Product::class`, `Material::class`, bekerja di SQLite & MySQL) dan mengubah kolom kuantitas/stok ke `decimal(15, 4)`.
  - `2026_12_13_000002_add_archived_at_to_payout_requests_table.php` menambah kolom `archived_at` + index `(store_id, archived_at)`.
  - `2026_12_14_000001_harden_legacy_indexes_and_flags_idempotently.php` menangani hardening index multi-tenant (`settings`, `accounts`, `materials`, `payment_methods`, `categories`, `expense_categories`) dengan deduplikasi defensif (`-dup-{id}` + `Log::warning`), serta normalisasi flag `payment_methods` untuk metode kas kustom & QRIS statis/manual/offline disertai **`Log::warning` per baris yang diubah** (`id`, `store_id`, `name`, `before`, `after`). Method `hardenLiquidCashAccountFlags()` **dihapus**: aturan akhir `is_cash_account` HANYA berasal dari `2026_12_12_000004` (`1101` & `1102` = `true`; akun Aset non-`1103` dengan `account_number` terisi = `true`; `1103` = `false`; sisanya `false`). Sebagai gantinya, migrasi ini mencatat lewat **`Log::warning`** daftar akun Aset `11xx` (`id`, `store_id`, `code`, `name`) yang `is_cash_account = false` agar tetap tercatat di produksi (`LOG_LEVEL=warning`) untuk ditinjau Superadmin tanpa mengubahnya otomatis.
  - `2026_12_14_000002_add_is_manual_date_to_journal_entries_table.php` menambah flag `journal_entries.is_manual_date`.
  - `2026_12_14_000003_add_gateway_refund_journaled_amount_to_sales_table.php` menambah kolom `sales.gateway_refund_journaled_amount` + backfill transaksi lama.
- **File terkait:** `pos-backend/database/migrations/2026_12_13_000001_harden_stock_tables_and_backfill_store_id.php`, `pos-backend/database/migrations/2026_12_13_000002_add_archived_at_to_payout_requests_table.php`, `pos-backend/database/migrations/2026_12_14_000001_harden_legacy_indexes_and_flags_idempotently.php`, `pos-backend/database/migrations/2026_12_14_000002_add_is_manual_date_to_journal_entries_table.php`, `pos-backend/database/migrations/2026_12_14_000003_add_gateway_refund_journaled_amount_to_sales_table.php`
- **Test yang mengunci:** `pos-backend/tests/Feature/AuditRound5Wave2AccountingAndInfraTest.php` → `reset_store_archives_terminal_payouts_so_post_reset_qris_balance_is_not_trapped`; `pos-backend/tests/Feature/AuditRound6PolishTest.php` → `new_idempotent_migration_hardens_settings_unique_deduplicates_indexes_and_backfills_flags_safely`, `migration_2026_12_13_000001_backfills_store_id_on_sqlite_using_parameter_bindings`; `pos-backend/tests/Feature/AuditRound7R7ToR10Test.php`; `pos-backend/tests/Feature/AuditRound8R13ToR15Test.php` → `test_r13_migrations_keep_non_cash_11xx_accounts_false_and_log_for_review`, `test_r14_harden_payment_method_flags_logs_warning_with_before_and_after_for_each_updated_row`

### 4.13. Frontend API Client (`api.js`): perlindungan ETag `304`, guard redirect `401`, `Retry-After` HTTP-date, & preservasi pesan server `429`/`5xx` (`64c1e31`)
- **Dulu (sebelum commit):** Mutasi paralel (`POST`/`PUT`/`DELETE`) yang memanggil `etagCache.clear()` saat `GET` ber-ETag sedang berjalan menyebabkan respons `304 Not Modified` mengembalikan body string kosong `""`; banyak error `401` serentak memicu redirect berulang (atau gagal redirect bila token sudah dihapus di tab lain); respons `429` selalu menimpa pesan spesifik backend dan hanya mem-parse `Retry-After` detik integer; serta semua respons `>= 500` (termasuk pesan ramah `503`) selalu ditimpa dengan teks generik `"Terjadi kesalahan internal pada server."`.
- **Sekarang (setelah commit):** Request interceptor menyimpan snapshot `config._etagCachedData` untuk memulihkan body `304` meski cache dibersihkan paralel; guard `isRedirectingOn401` (10 detik) memastikan redirect `401` hanya terjadi sekali (tidak lagi mensyaratkan token ada di `localStorage`); `429` mendukung `Retry-After` integer maupun HTTP-date dan mempertahankan pesan spesifik backend (hanya mengganti pesan kosong / `"Too Many Attempts."`); serta `>= 500` mempertahankan pesan ramah backend dan hanya mengganti bila terdeteksi detail internal (`exception`, `trace`, `SQLSTATE`, `PDOException`, `vendor/`).
- **File terkait:** `pos-frontend/src/api.js`
- **Test yang mengunci:** Belum ada automated test (hanya verifikasi build/manual)

### 4.14. Frontend Manajemen Sesi & Routing (`App.jsx`, `AuthContext.jsx`, `postLoginRedirect.js`): pulihkan `post_login_redirect` aman StrictMode, tampilkan toast sesi berakhir, sinkronisasi logout lintas-tab, & timer expiry >= 24 jam (`64c1e31`, `06fc60e`)
- **Dulu (sebelum commit):** Nilai `post_login_redirect` yang disimpan saat `401` tidak pernah digunakan setelah login ulang (selalu kembali ke `defaultLanding`); pemanggilan awal `consumePostLoginRedirect()` di dalam fase render pada `64c1e31` juga rawan kehilangan redirect di bawah React `StrictMode` (double-invoke render); toast `"Sesi berakhir"` sering hilang seketika karena dipanggil sebelum `<Toaster />` selesai mount dan langsung ter-`toast.dismiss()` pada initial mount `RouteChangeTracker`; logout di satu tab tidak mereset sesi di tab browser lain; serta peringatan 5 menit sebelum token kedaluwarsa tidak dijadwalkan jika sisa waktu token `>= 24 jam`.
- **Sekarang (setelah commit):** Hook `usePostLoginRedirect()` membaca `post_login_redirect` sekali via state dan baru menghapus `sessionStorage` di dalam `useEffect` sehingga 100% aman di bawah React `StrictMode`, mengarahkan pengguna kembali ke halaman sebelumnya pasca login setelah memvalidasi path internal yang aman dan sesuai role; `session_expired_message` ditampilkan setelah `loading === false` dan `RouteChangeTracker` hanya memanggil `toast.dismiss()` saat `location.pathname` benar-benar berubah; listener `storage` pada key `'token'` langsung menyinkronkan logout ke seluruh tab; dan timer peringatan expired menggunakan penjadwalan bertahap per 1 jam (`maxChunkMs`) sehingga bekerja untuk masa berlaku `>= 24 jam`.
- **File terkait:** `pos-frontend/src/App.jsx`, `pos-frontend/src/AuthContext.jsx`, `pos-frontend/src/utils/postLoginRedirect.js`
- **Test yang mengunci:** `pos-frontend/tests/postLoginRedirect.strictmode.test.mjs` *(verifikasi StrictMode `usePostLoginRedirect`; toast sesi berakhir, sinkronisasi lintas-tab, & timer expiry masih verifikasi build/manual)*

### 4.15. Frontend Registrasi Toko & Lupa Sandi (`RegisterStore.jsx`, `ForgotPasswordModal.jsx`): minimal password 8 karakter, validasi rekening/bank IRIS, `token_expires_at`, & validasi `reset_token` (`64c1e31`)
- **Dulu (sebelum commit):**
  - `RegisterStore.jsx`: validasi password minimal 6 karakter (tidak selaras dengan backend yang mensyaratkan 8); `payout_bank_name` default `'BCA'` (tidak bisa kosong) dan memuat `'Lainnya'` (ditolak backend); tidak mengecek kelengkapan jika hanya `payout_bank_name` yang terisi; serta tidak menyimpan `token_expires_at` ke `localStorage` setelah verifikasi OTP.
  - `ForgotPasswordModal.jsx`: tetap melangkah ke Step 2 OTP walau `res.data.reset_token` kosong; validasi password baru minimal 6 karakter; dan judul hanya menyebut `"Lupa Sandi Pemilik Toko"`.
- **Sekarang (setelah commit):**
  - `RegisterStore.jsx`: mewajibkan password minimal 8 karakter (`minLength={8}`); default `payout_bank_name` kosong dengan opsi `'Belum diisi / Kosongkan'`, menghapus `'Lainnya'`, menyelaraskan 21 bank/e-wallet IRIS, dan mewajibkan ketiga field bank diisi lengkap atau kosong ketiganya; serta menyimpan `token_expires_at` dari `res.data.expires_at`.
  - `ForgotPasswordModal.jsx`: memblokir lanjut ke Step 2 jika `reset_token` kosong; mewajibkan password baru minimal 8 karakter (`minLength={8}`); dan memperbarui judul menjadi `"Lupa Sandi Akun — Pemulihan akses akun Pemilik Toko / Developer via OTP"`.
- **File terkait:** `pos-frontend/src/pages/RegisterStore.jsx`, `pos-frontend/src/components/ForgotPasswordModal.jsx`
- **Test yang mengunci:** Belum ada automated test (hanya verifikasi build/manual)
