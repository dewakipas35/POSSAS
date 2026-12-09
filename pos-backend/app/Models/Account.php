<?php

namespace App\Models;

use App\Traits\BelongsToStore;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Account extends Model
{
    use BelongsToStore;
    use HasFactory;
    protected $guarded = [];

    public function journalEntries()
    {
        return $this->hasMany(JournalEntry::class);
    }

    /**
     * Daftar kata kunci nama akun kas/bank/e-wallet yang diizinkan sebagai sumber/tujuan dana likuid.
     */
    public const LIQUID_NAME_KEYWORDS = [
        'kas', 'bank', 'rekening', 'qris', 'bca', 'bri', 'bni', 'mandiri', 'bsi',
        'cimb', 'permata', 'danamon', 'jago', 'seabank', 'ovo', 'gopay', 'dana',
        'shopeepay', 'linkaja', 'e-wallet', 'ewallet', 'dompet', 'tunai', 'digital',
        'giro', 'tabungan', 'wallet', 'cash',
    ];

    /**
     * Kata kunci aset non-kas yang TIDAK BOLEH dipilih sebagai sumber/tujuan kas pembayaran.
     */
    public const NON_LIQUID_ASSET_KEYWORDS = [
        'persediaan', 'stok', 'gudang', 'barang', 'piutang', 'peralatan',
        'perlengkapan', 'inventaris', 'kendaraan', 'bangunan', 'tanah',
        'mesin', 'gedung', 'aset tetap', 'dibayar di muka', 'prepaid',
    ];

    /**
     * Cek apakah akun ini merupakan akun Kas / Bank / E-Wallet yang valid (whitelist).
     */
    public function isLiquidCashOrBank(): bool
    {
        if (!in_array(strtolower((string) $this->type), ['aset', 'asset'], true)) {
            return false;
        }

        $code = trim((string) $this->code);
        if (in_array($code, ['1101', '1102'], true)) {
            return true;
        }

        if ($code === '1103' || !str_starts_with($code, '11')) {
            return false;
        }

        $nameLower = strtolower((string) $this->name);
        foreach (self::NON_LIQUID_ASSET_KEYWORDS as $blocked) {
            if (str_contains($nameLower, $blocked)) {
                return false;
            }
        }

        if (!empty($this->account_number)) {
            return true;
        }

        foreach (self::LIQUID_NAME_KEYWORDS as $allowed) {
            if (str_contains($nameLower, $allowed)) {
                return true;
            }
        }

        return false;
    }

    /**
     * Query scope whitelist akun Kas / Bank / E-Wallet likuid.
     */
    public function scopeLiquidCashOrBank($query)
    {
        return $query
            ->whereIn('type', ['Aset', 'asset'])
            ->where('code', '!=', '1103')
            ->where(function ($outer) {
                $outer->whereIn('code', ['1101', '1102'])
                    ->orWhere(function ($custom) {
                        $custom->where('code', 'like', '11%')
                            ->where(function ($positive) {
                                $positive->where(function ($accNum) {
                                    $accNum->whereNotNull('account_number')
                                        ->where('account_number', '!=', '');
                                });
                                foreach (self::LIQUID_NAME_KEYWORDS as $kw) {
                                    $positive->orWhereRaw('LOWER(name) LIKE ?', ["%{$kw}%"]);
                                }
                            });

                        foreach (self::NON_LIQUID_ASSET_KEYWORDS as $blocked) {
                            $custom->whereRaw('LOWER(name) NOT LIKE ?', ["%{$blocked}%"]);
                        }
                    });
            });
    }

    public function getBalanceAttribute()
    {
        $totals = $this->journalEntries()
            ->selectRaw('COALESCE(SUM(debit), 0) as total_debit, COALESCE(SUM(credit), 0) as total_credit')
            ->first();

        $debits = (float) ($totals->total_debit ?? 0);
        $credits = (float) ($totals->total_credit ?? 0);

        $balance = 0;
        if (in_array(strtolower($this->type), ['asset', 'aset', 'expense', 'biaya'])) {
            $balance = $debits - $credits;
        } else {
            $balance = $credits - $debits;
        }

        // Fix: Dinamis tambahkan laba berjalan ke akun 3102 (Total Keuntungan Bersih) sesuai toko masing-masing
        if ($this->code === '3102') {
            $storeId = $this->store_id;
            $pnl = JournalEntry::query()
                ->join('accounts', 'journal_entries.account_id', '=', 'accounts.id')
                ->where('journal_entries.store_id', $storeId)
                ->whereIn('accounts.type', ['Pendapatan', 'Biaya'])
                ->selectRaw("
                    COALESCE(SUM(CASE WHEN accounts.type = 'Pendapatan' THEN journal_entries.credit - journal_entries.debit ELSE 0 END), 0) as net_revenue,
                    COALESCE(SUM(CASE WHEN accounts.type = 'Biaya' THEN journal_entries.debit - journal_entries.credit ELSE 0 END), 0) as net_expense
                ")
                ->first();

            $balance += ((float) ($pnl->net_revenue ?? 0) - (float) ($pnl->net_expense ?? 0));
        }

        return $balance;
    }
}
