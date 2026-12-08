<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Account;
use App\Models\JournalEntry;
use App\Support\StoreBroadcaster;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class TaxPaymentController extends Controller
{
    public function index(Request $request)
    {
        $taxAccount = Account::where('code', '2102')->first();

        if (!$taxAccount) {
            return response()->json([
                'summary' => [
                    'unpaid_tax_balance' => 0,
                    'total_tax_collected' => 0,
                    'total_tax_paid' => 0,
                ],
                'history' => [],
                'cash_accounts' => [],
            ]);
        }

        // 1. Ringkasan PPN (gabung 2 query sum menjadi 1 query)
        $taxTotals = JournalEntry::where('account_id', $taxAccount->id)
            ->selectRaw('COALESCE(SUM(credit), 0) as total_collected, COALESCE(SUM(debit), 0) as total_paid')
            ->first();
        $totalCollected = (float) ($taxTotals->total_collected ?? 0);
        $totalPaid = (float) ($taxTotals->total_paid ?? 0);
        $unpaidBalance = max(0, $totalCollected - $totalPaid);

        // 2. Riwayat Penyetoran Pajak (Debit di akun 2102) + batch-load pasangan kredit (hindari N+1)
        $debitEntries = JournalEntry::where('account_id', $taxAccount->id)
            ->where('debit', '>', 0)
            ->orderBy('date', 'desc')
            ->orderBy('id', 'desc')
            ->get();

        $descriptions = $debitEntries->pluck('description')->filter()->unique()->values();
        $pairEntries = $descriptions->isEmpty()
            ? collect()
            : JournalEntry::whereIn('description', $descriptions)
                ->where('credit', '>', 0)
                ->with('account:id,name,code')
                ->get()
                ->groupBy('description');

        $history = $debitEntries->map(function ($entry) use ($pairEntries) {
            $pairEntry = $pairEntries->get($entry->description, collect())
                ->first(fn ($candidate) => $candidate->id !== $entry->id && (float) $candidate->credit == (float) $entry->debit);

            return [
                'id' => $entry->id,
                'date' => $entry->date,
                'amount' => (float) $entry->debit,
                'description' => $entry->description,
                'cash_account_name' => $pairEntry?->account?->name ?? 'Kas / Bank',
                'cash_account_code' => $pairEntry?->account?->code ?? '-',
            ];
        });

        // 3. Akun Kas/Bank untuk dropdown pembayaran (pre-agregasi saldo dalam 1 query, hindari N+1)
        $rawCashAccounts = Account::where('type', 'Aset')
            ->whereNotIn('code', ['1102', '1103'])
            ->get();

        $cashBalances = $rawCashAccounts->isEmpty()
            ? collect()
            : JournalEntry::whereIn('account_id', $rawCashAccounts->pluck('id'))
                ->selectRaw('account_id, COALESCE(SUM(debit), 0) - COALESCE(SUM(credit), 0) as balance')
                ->groupBy('account_id')
                ->pluck('balance', 'account_id');

        $cashAccounts = $rawCashAccounts->map(function ($acc) use ($cashBalances) {
            return [
                'id' => $acc->id,
                'code' => $acc->code,
                'name' => $acc->name,
                'balance' => (float) ($cashBalances->get($acc->id, 0)),
            ];
        });

        return response()->json([
            'summary' => [
                'unpaid_tax_balance' => $unpaidBalance,
                'total_tax_collected' => $totalCollected,
                'total_tax_paid' => $totalPaid,
                'tax_account' => [
                    'id' => $taxAccount->id,
                    'code' => $taxAccount->code,
                    'name' => $taxAccount->name,
                ],
            ],
            'history' => $history,
            'cash_accounts' => $cashAccounts,
        ]);
    }

    public function store(Request $request)
    {
        $storeId = $request->user()?->store_id;
        $accountExists = Rule::exists('accounts', 'id');
        if (!empty($storeId)) {
            $accountExists->where(fn ($q) => $q->where('store_id', $storeId));
        }

        $validated = $request->validate([
            'amount' => 'required|numeric|min:1',
            'account_id' => ['required', 'integer', $accountExists],
            'date' => 'nullable|date',
            'reference_no' => 'nullable|string|max:100',
            'notes' => 'nullable|string|max:255',
        ]);

        $result = DB::transaction(function () use ($validated, $request) {
            // 1. Ambil dan kunci akun Titipan Pajak (2102) sesuai store yang aktif
            $taxAccount = Account::where('code', '2102')->lockForUpdate()->firstOrFail();

            // Hitung saldo kewajiban PPN saat ini dari jurnal
            $taxBalance = (float) JournalEntry::where('account_id', $taxAccount->id)
                ->selectRaw('COALESCE(SUM(credit), 0) - COALESCE(SUM(debit), 0) as balance')
                ->value('balance') ?? 0;

            if ($taxBalance <= 0) {
                throw ValidationException::withMessages([
                    'amount' => 'Tidak ada kewajiban pajak PPN yang perlu disetorkan (saldo Rp 0).',
                ]);
            }

            if ($validated['amount'] > $taxBalance) {
                throw ValidationException::withMessages([
                    'amount' => 'Nominal penyetoran (Rp ' . number_format($validated['amount'], 0, ',', '.') . ') melebihi saldo kewajiban PPN yang tersedia (Rp ' . number_format($taxBalance, 0, ',', '.') . ').',
                ]);
            }

            // 2. Ambil dan kunci akun sumber dana kas/bank
            $cashAccount = Account::lockForUpdate()->findOrFail($validated['account_id']);
            if (!in_array(strtolower($cashAccount->type), ['aset', 'asset']) || in_array($cashAccount->code, ['1102', '1103'])) {
                throw ValidationException::withMessages([
                    'account_id' => 'Akun pembayaran harus merupakan akun Kas atau Bank yang cair (bukan nilai barang gudang).',
                ]);
            }

            // Validasi saldo kas/bank mencukupi
            $cashBalance = (float) JournalEntry::where('account_id', $cashAccount->id)
                ->selectRaw('COALESCE(SUM(debit), 0) - COALESCE(SUM(credit), 0) as balance')
                ->value('balance') ?? 0;

            if ($cashBalance < $validated['amount']) {
                throw ValidationException::withMessages([
                    'account_id' => "Saldo akun '{$cashAccount->name}' (Rp " . number_format($cashBalance, 0, ',', '.') . ") tidak mencukupi untuk pembayaran pajak sebesar Rp " . number_format($validated['amount'], 0, ',', '.') . ".",
                ]);
            }

            $date = !empty($validated['date']) ? $validated['date'] . ' ' . date('H:i:s') : now();
            $refText = !empty($validated['reference_no']) ? " (NTPN/Ref: {$validated['reference_no']})" : '';
            $desc = !empty($validated['notes']) 
                ? "Penyetoran PPN ke Kas Negara{$refText} - {$validated['notes']}"
                : "Penyetoran PPN ke Kas Negara{$refText}";

            // 3. Jurnal Debit Akun 2102 (Kewajiban Pajak Berkurang)
            $debitEntry = JournalEntry::create([
                'store_id' => $taxAccount->store_id,
                'account_id' => $taxAccount->id,
                'date' => $date,
                'debit' => $validated['amount'],
                'credit' => 0,
                'description' => $desc,
                'journalable_id' => $taxAccount->id,
                'journalable_type' => Account::class,
            ]);

            // 4. Jurnal Kredit Akun Kas/Bank (Uang Kas Berkurang)
            $creditEntry = JournalEntry::create([
                'store_id' => $taxAccount->store_id,
                'account_id' => $cashAccount->id,
                'date' => $date,
                'debit' => 0,
                'credit' => $validated['amount'],
                'description' => $desc,
                'journalable_id' => $taxAccount->id,
                'journalable_type' => Account::class,
            ]);

            return [
                'amount' => (float) $validated['amount'],
                'remaining_tax_balance' => (float) ($taxBalance - $validated['amount']),
                'cash_account_name' => $cashAccount->name,
                'description' => $desc,
            ];
        });

        StoreBroadcaster::dispatch(
            $request->user()?->store_id,
            StoreBroadcaster::EVENT_FINANCE_UPDATED,
            'tax_payments',
            'paid'
        );

        return response()->json([
            'message' => 'Penyetoran PPN sebesar Rp ' . number_format($result['amount'], 0, ',', '.') . ' berhasil dibukukan.',
            'data' => $result,
        ]);
    }
}