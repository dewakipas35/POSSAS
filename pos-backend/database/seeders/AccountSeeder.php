<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use App\Models\Account;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema; // <-- Tambahkan ini

class AccountSeeder extends Seeder
{
    public function run(): void
    {
        // Matikan pengecekan foreign key sebelum truncate
        Schema::disableForeignKeyConstraints();
        DB::table('accounts')->truncate();
        // Nyalakan kembali setelah selesai
        Schema::enableForeignKeyConstraints();

        $accounts = [
            // Aset (1xxx)
            ['name' => 'Kas Utama', 'code' => '1101', 'type' => 'Aset', 'is_system' => true],
            ['name' => 'Stok Barang Dagang', 'code' => '1103', 'type' => 'Aset', 'is_system' => true],

            // Liabilitas (2xxx)
            ['name' => 'Hutang Usaha', 'code' => '2101', 'type' => 'Liabilitas', 'is_system' => true],
            ['name' => 'PPN Keluaran', 'code' => '2102', 'type' => 'Liabilitas', 'is_system' => true],
            // Ekuitas (3xxx)
            ['name' => 'Modal Disetor', 'code' => '3101', 'type' => 'Ekuitas', 'is_system' => true],
            ['name' => 'Laba Ditahan', 'code' => '3102', 'type' => 'Ekuitas', 'is_system' => true],
            // Pendapatan (4xxx)
            ['name' => 'Pendapatan Penjualan', 'code' => '4101', 'type' => 'Pendapatan', 'is_system' => true],
            ['name' => 'Pendapatan Lain-lain', 'code' => '4102', 'type' => 'Pendapatan', 'is_system' => true],
            ['name' => 'Diskon Penjualan', 'code' => '5103', 'type' => 'Biaya', 'is_system' => true],
            // Biaya (5xxx)
            ['name' => 'Harga Pokok Penjualan (HPP)', 'code' => '5101', 'type' => 'Biaya', 'is_system' => true],
            ['name' => 'Biaya Operasional', 'code' => '5102', 'type' => 'Biaya', 'is_system' => true],
        ];

        foreach ($accounts as $account) {
            Account::create($account);
        }
    }
}
