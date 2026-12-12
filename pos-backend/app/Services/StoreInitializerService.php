<?php

namespace App\Services;

use App\Models\Store;
use App\Models\Account;
use App\Models\PaymentMethod;
use App\Models\ExpenseCategory;
use Illuminate\Support\Facades\DB;

class StoreInitializerService
{
    /**
     * Inisialisasi data bawaan otomatis untuk toko baru
     */
    public function initializeStore(Store $store): void
    {
        DB::transaction(function () use ($store) {
            $storeId = $store->id;

            // 1. Inisialisasi Bagan Akun Akuntansi (Chart of Accounts)
            $accounts = [
                ['code' => '1101', 'name' => 'Uang Kas Fisik (Laci Kasir)', 'type' => 'Aset', 'is_system' => true],
                ['code' => '1102', 'name' => 'Rekening Bank Toko (Transfer Bank)', 'type' => 'Aset', 'is_system' => true],
                ['code' => '1103', 'name' => 'Nilai Barang Gudang', 'type' => 'Aset', 'is_system' => true],
                ['code' => '2101', 'name' => 'Hutang ke Supplier', 'type' => 'Liabilitas', 'is_system' => true],
                ['code' => '2102', 'name' => 'Titipan Pajak (PPN)', 'type' => 'Liabilitas', 'is_system' => true],
                ['code' => '3101', 'name' => 'Modal Awal Pemilik', 'type' => 'Ekuitas', 'is_system' => true],
                ['code' => '3102', 'name' => 'Total Keuntungan Bersih', 'type' => 'Ekuitas', 'is_system' => true],
                ['code' => '4101', 'name' => 'Omzet Penjualan', 'type' => 'Pendapatan', 'is_system' => true],
                ['code' => '4102', 'name' => 'Pemasukan Lainnya', 'type' => 'Pendapatan', 'is_system' => true],
                ['code' => '5101', 'name' => 'Modal Barang Terjual (HPP)', 'type' => 'Biaya', 'is_system' => true],
                ['code' => '5102', 'name' => 'Biaya Operasional', 'type' => 'Biaya', 'is_system' => true],
                ['code' => '5103', 'name' => 'Potongan Diskon', 'type' => 'Biaya', 'is_system' => true],
            ];

            foreach ($accounts as $acc) {
                $isCashAccount = in_array($acc['code'], ['1101', '1102'], true);
                Account::withoutGlobalScopes()->updateOrCreate(
                    ['store_id' => $storeId, 'code' => $acc['code']],
                    [
                        'name' => $acc['name'],
                        'type' => $acc['type'],
                        'is_system' => $acc['is_system'],
                        'is_cash_account' => $isCashAccount,
                    ]
                );
            }

            // 2. Inisialisasi Metode Pembayaran Bawaan
            PaymentMethod::withoutGlobalScopes()->updateOrCreate(
                ['store_id' => $storeId, 'name' => 'Tunai'],
                [
                    'type' => 'cash',
                    'is_active' => true,
                    'is_gateway' => false,
                    'is_system' => true,
                    'system_code' => PaymentMethod::SYSTEM_CODE_CASH,
                ]
            );

            PaymentMethod::withoutGlobalScopes()->updateOrCreate(
                ['store_id' => $storeId, 'name' => 'QRIS / Midtrans'],
                [
                    'type' => 'non-cash',
                    'is_active' => true,
                    'is_gateway' => true,
                    'is_system' => true,
                    'system_code' => PaymentMethod::SYSTEM_CODE_QRIS_MIDTRANS,
                ]
            );

            // 3. Inisialisasi Kategori Pengeluaran Standar
            $categories = [
                'Operasional & Perlengkapan',
                'Listrik, Air & Internet',
                'Gaji Karyawan',
                'Sewa Tempat',
                'Lain-lain',
            ];

            foreach ($categories as $cat) {
                ExpenseCategory::withoutGlobalScopes()->updateOrCreate(
                    ['store_id' => $storeId, 'name' => $cat],
                    ['name' => $cat]
                );
            }
        });
    }
}
