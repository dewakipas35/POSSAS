<?php

namespace App\Support;

use App\Models\CashierSession;
use Illuminate\Validation\ValidationException;

class CashDrawerGuard
{
    /**
     * Blokir penarikan / pengeluaran Kas Fisik (1101) dari menu backoffice Admin
     * selama masih ada sesi kasir aktif (status = 'open') pada toko terkait.
     *
     * Harus dipanggil di dalam DB::transaction() SEBELUM mengunci baris Account
     * agar urutan lock selalu konsisten (CashierSession -> Account) dan bebas deadlock AB-BA.
     */
    public static function ensureNoOpenSessionForCashOutflow(
        int $storeId,
        string $contextLabel = 'penarikan dari Kas Fisik (1101)',
        string $errorKey = 'account_id'
    ): void {
        $openSessions = CashierSession::withoutGlobalScopes()
            ->where('store_id', $storeId)
            ->where('status', 'open')
            ->orderBy('id')
            ->lockForUpdate()
            ->get(['id']);

        if ($openSessions->isNotEmpty()) {
            $count = $openSessions->count();
            throw ValidationException::withMessages([
                $errorKey => "Tidak dapat melakukan {$contextLabel} selama masih ada {$count} sesi kasir yang aktif. Tutup seluruh sesi kasir terlebih dahulu atau pilih rekening Bank.",
            ]);
        }
    }
}
