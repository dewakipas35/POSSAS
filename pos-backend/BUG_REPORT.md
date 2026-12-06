# LAPORAN AUDIT BLACKBOX & TEMUAN BUG SISTEM POS

**Tanggal Audit:** 11 Oktober 2026  
**Target Aplikasi:** Backend (`pos-backend`) & Frontend (`pos-frontend`)  
**Metode:** Blackbox Testing, Analisis Validasi Input, Logika Finansial, dan Otorisasi  

---

## RINGKASAN EKSEKUTIF

Audit blackbox menemukan **11 temuan penting** yang terbagi dalam kategori:
- 🚨 **KRITIS (Critical):** 3 Bug (Potensi kebocoran stok, manipulasi pembayaran, dan manipulasi retur barang)
- ⚠️ **TINGGI (High):** 5 Bug (Hak akses/eskalasi role, pemblokiran pembayaran bank, dan retur transaksi pending)
- 🟡 **SEDANG (Medium):** 3 Bug (Inkonsistensi jurnal penyesuaian stok, form validation frontend, dan popup toast nyangkut)

---

## DAFTAR TEMUAN BUG

---

### 1. [KRITIS] Kebocoran Stok Permanen pada Transaksi Midtrans/QRIS yang Batal / Kedaluwarsa
- **Lokasi File:** 
  - `app/Http/Controllers/Api/SaleController.php` (Baris 137)
  - `app/Http/Controllers/Api/MidtransController.php` (Baris 81–85)
- **Kondisi / Skenario:**
  1. Pelanggan memilih metode QRIS / Midtrans.
  2. Saat pesanan dibuat di `SaleController::store()`, stok produk langsung dipotong (`$product->decrement('stock', ...)`), sedangkan status pembayaran masih `pending`.
  3. Pelanggan membatalkan pembayaran atau QRIS kedaluwarsa (`expire`, `cancel`, `deny`).
  4. Midtrans callback menandai sale sebagai `expired`, tetapi **stok tidak pernah dikembalikan ke gudang**!
- **Dampak:** Stok toko hilang terus-menerus (*stock leak*) setiap ada transaksi QRIS yang tidak diselesaikan pelanggan.
- **Rekomendasi Perbaikan:**
  Pada handler callback Midtrans status `cancel|deny|expire`, tambahkan perulangan detail sale untuk mengembalikan stok:
  ```php
  foreach ($lockedSale->details as $detail) {
      $detail->product->increment('stock', $detail->quantity);
      StockMovement::create([
          'stockable_id' => $detail->product_id,
          'stockable_type' => Product::class,
          'movement_type' => 'IN',
          'quantity' => $detail->quantity,
          'sourceable_id' => $lockedSale->id,
          'sourceable_type' => Sale::class,
      ]);
  }
  ```

---

### 2. [KRITIS] Celah Simulasi Pembayaran QRIS Mock Tanpa Batasan Environment
- **Lokasi File:**
  - `routes/api.php` (Baris 140)
  - `app/Http/Controllers/Api/MidtransController.php` (Baris 152–171)
- **Kondisi / Skenario:**
  Route `POST /api/sales/{sale}/simulate-mock-pay` dibuka untuk role `Kasir`. Method `simulateMockPayment()` tidak memiliki pengecekan `app()->environment('local')`.
- **Dampak:** Kasir dapat menembak endpoint ini di mode produksi secara manual untuk melunasi transaksi Midtrans tanpa uang masuk ke rekening.
- **Rekomendasi Perbaikan:**
  Bungkus route atau controller dengan pengecekan environment:
  ```php
  if (!app()->environment('local')) {
      abort(403, 'Simulasi pembayaran hanya tersedia di environment local/testing.');
  }
  ```

---

### 3. [KRITIS] Retur Pembelian (Purchase Return) Mengizinkan Pengembalian Barang yang Sudah Terjual
- **Lokasi File:**
  - `app/Http/Controllers/Api/PurchaseReturnController.php` (Baris 115)
- **Kondisi / Skenario:**
  Sistem hanya memvalidasi apakah jumlah retur <= jumlah yang dibeli di PO. Sistem **tidak mengecek** apakah sisa stok fisik barang tersebut masih mencukupi.
  Contoh: Toko membeli 10 pcs demolis. 8 pcs sudah laku terjual ke kasir (sisa stok 2 pcs). User melakukan Retur Pembelian sebanyak 10 pcs ke supplier.
  Baris 115 mengeksekusi: `$stockItem->stock = max(0, $stockItem->stock - $itemData['quantity'])`.
- **Dampak:** Stok dipaksa menjadi 0, tetapi toko mencatat penerimaan refund/pengurangan hutang untuk 10 pcs barang (padahal 8 pcs sudah laku terjual ke customer). Terjadi pemalsuan kas/hutang dan stok negatif semu.
- **Rekomendasi Perbaikan:**
  Validasi sisa stok fisik sebelum eksekusi retur:
  ```php
  if ($stockItem->stock < $itemData['quantity']) {
      abort(422, "Stok fisik '{$stockItem->name}' tidak cukup untuk diretur (Sisa stok: {$stockItem->stock}).");
  }
  ```

---

### 4. [TINGGI] Akun Bank (1102) Terblokir untuk Pembayaran Supplier dan Biaya Operasional
- **Lokasi File:**
  - `app/Http/Controllers/Api/PaymentController.php` (Baris 39)
  - `app/Http/Controllers/Api/ExpenseController.php` (Baris 73)
  - `app/Http/Controllers/Api/CapitalDepositController.php` (Baris 32)
- **Kondisi / Skenario:**
  Terdapat validasi:
  `if (in_array($cashAccount->code, ['1102', '1103']) || !in_array(strtolower($cashAccount->type), ['aset', 'asset']))`
  dengan pesan error: *"Akun pembayaran harus merupakan akun Kas atau Bank yang cair"*.
- **Dampak:** Akun Bank (`1102`) justru masuk daftar hitam yang ditolak! Toko tidak bisa membayar tagihan supplier atau biaya operasional menggunakan transfer bank.
- **Rekomendasi Perbaikan:**
  Hapus `1102` dari array blacklist, hanya blacklist `1103` (Persediaan):
  ```php
  if ($cashAccount->code === '1103' || !in_array(strtolower($cashAccount->type), ['aset', 'asset']))
  ```

---

### 5. [TINGGI] Eskalasi Hak Akses: Superadmin Toko Bisa Membuat Akun Role Developer
- **Lokasi File:**
  - `app/Http/Requests/StoreUserRequest.php` (Baris 27)
  - `app/Http/Controllers/Api/UserController.php` (Baris 80)
- **Kondisi / Skenario:**
  Validasi role pada pembuatan user hanya mengecek `'roles.*' => 'string|exists:roles,name'`. Superadmin toko bisa mengirimkan `roles: ["Developer"]`.
- **Dampak:** Superadmin toko dapat membuat akun yang memiliki akses ke seluruh data platform toko lain dan konfigurasi developer backend.
- **Rekomendasi Perbaikan:**
  Batasi pilihan role jika pembuat bukan Developer:
  ```php
  $allowedRoles = Auth::user()->hasRole('Developer') ? ['Developer', 'Superadmin', 'Kasir'] : ['Superadmin', 'Kasir'];
  'roles.*' => ['string', Rule::in($allowedRoles)],
  ```

---

### 6. [TINGGI] Retur Penjualan Dapat Dilakukan pada Transaksi yang Belum Dibayar (Pending/Expired)
- **Lokasi File:**
  - `app/Http/Controllers/Api/SaleReturnController.php` (Baris 34)
- **Kondisi / Skenario:**
  Endpoint `POST /sales/{sale}/returns` tidak memverifikasi apakah status transaksi asli adalah `paid`.
- **Dampak:** Kasir dapat meretur transaksi yang berstatus `pending` atau `expired` dan mengeluarkan uang tunai dari kasir untuk pesanan yang belum pernah dibayar.
- **Rekomendasi Perbaikan:**
  Tambahkan pengecekan status:
  ```php
  if ($lockedSale->payment_status !== 'paid') {
      abort(422, 'Hanya transaksi yang sudah lunas (paid) yang dapat diretur.');
  }
  ```

---

### 7. [TINGGI] Superadmin Terkunci Tidak Bisa Menutup Sesi Kasir (403 Forbidden)
- **Lokasi File:**
  - `app/Http/Requests/CloseCashierSessionRequest.php` (Baris 15)
  - `routes/api.php` (Baris 128)
- **Kondisi / Skenario:**
  `CloseCashierSessionRequest::authorize()` hanya mengizinkan role `Kasir` (`Auth::user()->hasRole('Kasir')`). Rute `POST /cashier-sessions/close` juga berada di middleware `role:Kasir`.
- **Dampak:** Jika Superadmin membuka sesi kasir untuk melayani penjualan, Superadmin tidak bisa menutup sesi (*Close Session*) dan menerima error 403.
- **Rekomendasi Perbaikan:**
  Ubah otorisasi menjadi:
  ```php
  return Auth::user()->hasAnyRole(['Kasir', 'Superadmin', 'Developer']);
  ```

---

### 8. [TINGGI] Retur Penjualan Selalu Memotong Kas Fisik Laci (1101) Tanpa Melihat Metode Bayar Asal
- **Lokasi File:**
  - `app/Http/Controllers/Api/SaleReturnController.php` (Baris 143)
  - `app/Http/Controllers/Api/CashierSessionController.php` (Baris 75, 183, 258)
- **Kondisi / Skenario:**
  Jurnal retur penjualan selalu mengkredit akun `1101` (Kas Fisik). Selain itu, perhitungan kas akhir sesi kasir selalu mengurangkan retur dari uang fisik di laci, bahkan jika penjualan asalnya dibayar via QRIS / Bank Transfer.
- **Dampak:** Kasir mengalami selisih minus kas palsu di laci saat closing sesi jika ada pelanggan yang meretur transaksi non-tunai.
- **Rekomendasi Perbaikan:**
  Kreditkan ke akun bank/metode bayar asal transaksi jika pembayaran awal adalah non-tunai.

---

### 9. [SEDANG] Jurnal Penyesuaian Stok Terhubung ke Model Product Bukan StockAdjustment
- **Lokasi File:**
  - `app/Http/Controllers/Api/ProductController.php` (Baris 191, 201, 215, 225)
- **Kondisi / Skenario:**
  Pada method `adjustStock`, field `journalable_type` diisi `Product::class` dan `journalable_id` diisi `$product->id`.
- **Dampak:** Riwayat penyesuaian stok yang berulang menumpuk referensi polimorfik ke ID produk yang sama, bukan ke ID transaksi `StockAdjustment`.
- **Rekomendasi Perbaikan:**
  Ubah `journalable_type` menjadi `StockAdjustment::class` dan `journalable_id` menjadi `$adjustment->id`.

---

### 10. [SEDANG] Validasi Form Pembelian (PO) Mengizinkan Baris Kosong & Qty Nol
- **Lokasi File:**
  - `src/pages/superadmin/ProductPlannings.jsx` (Baris 249–270)
- **Kondisi / Skenario:**
  Form PO di frontend hanya memvalidasi `formData.details.length === 0`. Jika user menekan tombol tambah baris lalu membiarkan item kosong atau kuantitas 0, data langsung dikirim ke backend.
- **Dampak:** Request gagal di server dan memicu popup error validasi yang membingungkan.
- **Rekomendasi Perbaikan:**
  Tambahkan validasi tiap baris detail sebelum submit:
  ```javascript
  const hasInvalidItem = formData.details.some(d => !d.item_id || Number(d.quantity) <= 0);
  if (hasInvalidItem) return toast.error('Pastikan semua baris item telah dipilih dan jumlah lebih dari 0');
  ```

---

### 11. [SEDANG] Popup Konfirmasi Menggunakan Toast `duration: Infinity` yang Rawan Nyangkut
- **Lokasi File:**
  - `src/pages/cashier/CashierDashboard.jsx` (Baris 213–222)
  - `src/pages/superadmin/Expenses.jsx` (Baris 99)
- **Kondisi / Skenario:**
  Konfirmasi tindakan penting (Checkout bayar, hapus pengeluaran) menggunakan toast kustom dengan `duration: Infinity`.
- **Dampak:** Seringkali toast tidak tertutup dan menumpuk di layar saat pengguna beralih halaman atau membatalkan aksi.
- **Rekomendasi Perbaikan:**
  Gunakan modal konfirmasi dialog standar atau `window.confirm` / modal komponen.

---

## REKOMENDASI URUTAN PENANGANAN PRIORITAS

1. **Prioritas 1 (Mencegah Kebocoran Stok & Fraud):**
   - Perbaiki Bug #1 (Restorasi stok saat Midtrans expired/cancel).
   - Perbaiki Bug #2 (Tutup rute `/simulate-mock-pay` di production).
   - Perbaiki Bug #3 (Cegah retur PO melebihi sisa stok fisik).
   - Perbaiki Bug #6 (Cegah retur transaksi pending).
2. **Prioritas 2 (Kelancaran Operasional Bisnis):**
   - Perbaiki Bug #4 (Buka blokir akun Bank 1102 untuk pembayaran supplier/biaya).
   - Perbaiki Bug #7 (Izinkan Superadmin menutup sesi kasir).
   - Perbaiki Bug #8 (Pisahkan retur tunai vs non-tunai pada sesi kasir).
3. **Prioritas 3 (Keamanan & UX):**
   - Perbaiki Bug #5 (Pembatasan role saat create user).
   - Perbaiki Bug #10 & #11 (Validasi form frontend & dialog modal).
