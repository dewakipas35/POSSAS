<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (
            Schema::hasTable('payment_methods')
            && Schema::hasColumn('payment_methods', 'system_code')
            && Schema::hasColumn('payment_methods', 'is_system')
        ) {
            // Koreksi metode non-cash yang sebelumnya salah tertandai system_code='cash' karena substring (mis. "Cashless", "Non-Tunai")
            $rows = DB::table('payment_methods')
                ->where('type', '!=', 'cash')
                ->where('system_code', 'cash')
                ->get(['id', 'name']);

            foreach ($rows as $row) {
                $nameLower = strtolower(trim((string) ($row->name ?? '')));
                if (!in_array($nameLower, ['tunai', 'cash'], true)) {
                    DB::table('payment_methods')
                        ->where('id', $row->id)
                        ->update([
                            'is_system' => false,
                            'system_code' => null,
                        ]);
                }
            }
        }
    }

    public function down(): void
    {
        // Tidak ada rollback destruktif yang diperlukan untuk koreksi data flag
    }
};
