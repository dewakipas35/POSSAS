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

    protected $casts = [
        'is_system' => 'boolean',
        'is_cash_account' => 'boolean',
    ];

    protected static function booted(): void
    {
        static::saving(function (Account $account) {
            $isAsset = in_array(strtolower((string) $account->type), ['aset', 'asset'], true);
            $code = trim((string) $account->code);

            if (!$isAsset || $code === '1103') {
                $account->is_cash_account = false;
                return;
            }

            if (
                !$account->exists
                && !array_key_exists('is_cash_account', $account->getAttributes())
                && in_array($code, ['1101', '1102'], true)
            ) {
                $account->is_cash_account = true;
            }
        });
    }

    public function journalEntries()
    {
        return $this->hasMany(JournalEntry::class);
    }

    /**
     * Cek apakah akun ini merupakan akun Kas / Bank / E-Wallet likuid berdasarkan flag eksplisit is_cash_account.
     * Akun 1103 (Persediaan) dan akun non-Aset TIDAK PERNAH dianggap kas likuid.
     */
    public function isLiquidCashOrBank(): bool
    {
        if (!in_array(strtolower((string) $this->type), ['aset', 'asset'], true)) {
            return false;
        }

        $code = trim((string) $this->code);
        if ($code === '1103') {
            return false;
        }

        return (bool) $this->is_cash_account;
    }

    /**
     * Query scope akun Kas / Bank / E-Wallet likuid berbasis flag eksplisit is_cash_account.
     */
    public function scopeLiquidCashOrBank($query)
    {
        return $query
            ->whereIn('type', ['Aset', 'asset'])
            ->where('code', '!=', '1103')
            ->where('is_cash_account', true);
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
