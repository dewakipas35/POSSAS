<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Account;
use App\Models\JournalEntry;
use App\Models\Sale;
use App\Models\SaleReturn;
use App\Support\CashDrawerGuard;
use App\Support\StoreBroadcaster;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class TaxPaymentController extends Controller
{
    public function index(Request $request)
    {
        $storeId = $request->user()?->store_id;
        if (empty($storeId)) {
            abort(403, 'Endpoint penyetoran pajak hanya tersedia untuk akun toko.');
        }

        $taxAccount = Account::withoutGlobalScopes()
            ->where('store_id', $storeId)
            ->where('code', '2102')
            ->first();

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

        // Filter untuk membedakan penyetoran pajak resmi ke negara dari retur PPN pelanggan & pembalikan PPN refund Midtrans
        $officialTaxPaymentScope = function ($query) {
            $query->where(function ($q) {
                $q->whereNull('journalable_type')
                  ->orWhereNotIn('journalable_type', [SaleReturn::class, Sale::class]);
            })->where(function ($q) {
                $q->whereNull('description')
                  ->orWhere(function ($dq) {
                      $dq->where('description', 'NOT LIKE', 'Retur%')
                         ->where('description', 'NOT LIKE', 'Pembalikan PPN%');
                  });
            });
        };

        // 1. Ringkasan PPN: pisahkan total debit penyetoran resmi vs retur PPN pelanggan
        $taxTotals = JournalEntry::where('account_id', $taxAccount->id)
            ->selectRaw('COALESCE(SUM(credit), 0) as gross_collected, COALESCE(SUM(debit), 0) as total_all_debits')
            ->first();
        $grossCollected = (float) ($taxTotals->gross_collected ?? 0);
        $totalAllDebits = (float) ($taxTotals->total_all_debits ?? 0);

        $totalPaid = (float) JournalEntry::where('account_id', $taxAccount->id)
            ->where('debit', '>', 0)
            ->tap($officialTaxPaymentScope)
            ->sum('debit');

        $totalTaxReturned = max(0.0, $totalAllDebits - $totalPaid);
        $totalCollected = max(0.0, $grossCollected - $totalTaxReturned);
        $unpaidBalance = max(0.0, $grossCollected - $totalAllDebits);

        // 2. Riwayat Penyetoran Pajak Resmi (Debit di akun 2102 selain retur PPN pelanggan) + batch-load pasangan kredit
        $debitEntries = JournalEntry::where('account_id', $taxAccount->id)
            ->where('debit', '>', 0)
            ->tap($officialTaxPaymentScope)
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

        $usedPairIds = [];
        $history = $debitEntries->map(function ($entry) use ($pairEntries, &$usedPairIds) {
            $candidates = $pairEntries->get($entry->description, collect())
                ->filter(fn ($candidate) => $candidate->id !== $entry->id
                    && !isset($usedPairIds[$candidate->id])
                    && abs((float) $candidate->credit - (float) $entry->debit) < 0.01);

            // Prioritaskan pasangan yang dibuat tepat setelah debit dalam transaksi yang sama (id terdekat)
            $pairEntry = $candidates
                ->sortBy(fn ($candidate) => [
                    ((string) $candidate->date === (string) $entry->date) ? 0 : 1,
                    abs((int) $candidate->id - (int) $entry->id),
                ])
                ->first();

            if ($pairEntry) {
                $usedPairIds[$pairEntry->id] = true;
            }

            $referenceNo = null;
            if (is_string($entry->description) && preg_match('/\(NTPN\/Ref:\s*([^)]+)\)/', $entry->description, $matches)) {
                $referenceNo = trim($matches[1]);
            }

            return [
                'id' => $entry->id,
                'date' => $entry->date,
                'amount' => (float) $entry->debit,
                'reference_no' => $referenceNo,
                'description' => $entry->description,
                'cash_account_name' => $pairEntry?->account?->name ?? 'Kas / Bank',
                'cash_account_code' => $pairEntry?->account?->code ?? '-',
            ];
        });

        // 3. Akun Kas/Bank likuid untuk dropdown pembayaran (whitelist Kas/Bank/E-Wallet)
        $rawCashAccounts = Account::liquidCashOrBank()->get();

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
        if (empty($storeId)) {
            abort(403, 'Endpoint penyetoran pajak hanya tersedia untuk akun toko.');
        }

        $accountExists = Rule::exists('accounts', 'id')->where(function ($q) use ($storeId) {
            $q->where('store_id', $storeId);
            (new Account())->scopeLiquidCashOrBank($q);
        });

        $validated = $request->validate([
            'amount' => 'required|numeric|min:1|max:999999999999',
            'account_id' => ['required', 'integer', $accountExists],
            'date' => 'nullable|date|before_or_equal:today',
            'reference_no' => 'nullable|string|max:100',
            'notes' => 'nullable|string|max:255',
        ]);

        $result = DB::transaction(function () use ($validated, $storeId) {
            $amount = round((float) $validated['amount'], 2);
            $cashAccountId = (int) $validated['account_id'];

            $cashAccountCodePreCheck = Account::withoutGlobalScopes()
                ->where('store_id', $storeId)
                ->where('id', $cashAccountId)
                ->value('code');

            if ($cashAccountCodePreCheck === '1101') {
                CashDrawerGuard::ensureNoOpenSessionForCashOutflow(
                    (int) $storeId,
                    'penyetoran pajak PPN dari Kas Fisik (1101)',
                    'account_id'
                );
            }

            // 1. Kunci akun Titipan Pajak (2102) dan akun sumber kas/bank dalam urutan id ASC untuk cegah deadlock AB-BA
            $lockedAccounts = Account::withoutGlobalScopes()
                ->where('store_id', $storeId)
                ->where(function ($q) use ($cashAccountId) {
                    $q->where('code', '2102')
                      ->orWhere('id', $cashAccountId);
                })
                ->orderBy('id')
                ->lockForUpdate()
                ->get();

            $taxAccount = $lockedAccounts->firstWhere('code', '2102');
            if (!$taxAccount) {
                abort(404, 'Akun Titipan Pajak (2102) tidak ditemukan.');
            }

            $cashAccount = $lockedAccounts->firstWhere('id', $cashAccountId);
            if (!$cashAccount) {
                abort(404, 'Akun sumber kas/bank tidak ditemukan.');
            }

            // Hitung saldo kewajiban PPN saat ini dari jurnal
            $taxBalance = round((float) (JournalEntry::where('account_id', $taxAccount->id)
                ->selectRaw('COALESCE(SUM(credit), 0) - COALESCE(SUM(debit), 0) as balance')
                ->value('balance') ?? 0), 2);

            if ($taxBalance <= 0) {
                throw ValidationException::withMessages([
                    'amount' => 'Tidak ada kewajiban pajak PPN yang perlu disetorkan (saldo Rp 0).',
                ]);
            }

            if ($amount > $taxBalance) {
                throw ValidationException::withMessages([
                    'amount' => 'Nominal penyetoran (Rp ' . number_format($amount, 0, ',', '.') . ') melebihi saldo kewajiban PPN yang tersedia (Rp ' . number_format($taxBalance, 0, ',', '.') . ').',
                ]);
            }

            if (!$cashAccount->isLiquidCashOrBank()) {
                throw ValidationException::withMessages([
                    'account_id' => 'Akun pembayaran harus merupakan akun Kas atau Bank yang cair (bukan persediaan, piutang, atau aset tetap).',
                ]);
            }

            // Validasi saldo kas/bank mencukupi
            $cashBalance = round((float) (JournalEntry::where('account_id', $cashAccount->id)
                ->selectRaw('COALESCE(SUM(debit), 0) - COALESCE(SUM(credit), 0) as balance')
                ->value('balance') ?? 0), 2);

            if ($cashBalance < $amount) {
                throw ValidationException::withMessages([
                    'account_id' => "Saldo akun '{$cashAccount->name}' (Rp " . number_format($cashBalance, 0, ',', '.') . ") tidak mencukupi untuk pembayaran pajak sebesar Rp " . number_format($amount, 0, ',', '.') . ".",
                ]);
            }

            $isManualDate = !empty($validated['date']);
            if ($isManualDate) {
                $parsedDate = Carbon::parse($validated['date']);
                $date = preg_match('/^\d{4}-\d{2}-\d{2}$/', trim((string) $validated['date']))
                    ? $parsedDate->setTimeFrom(now())
                    : $parsedDate;
            } else {
                $date = now();
            }
            $refText = !empty($validated['reference_no']) ? " (NTPN/Ref: {$validated['reference_no']})" : '';
            $desc = !empty($validated['notes'])
                ? "Penyetoran PPN ke Kas Negara{$refText} - {$validated['notes']}"
                : "Penyetoran PPN ke Kas Negara{$refText}";
            $desc = mb_substr($desc, 0, 255);

            // 3. Jurnal Debit Akun 2102 (Kewajiban Pajak Berkurang)
            $debitEntry = JournalEntry::create([
                'store_id' => $taxAccount->store_id,
                'account_id' => $taxAccount->id,
                'date' => $date,
                'is_manual_date' => $isManualDate,
                'debit' => $amount,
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
                'is_manual_date' => $isManualDate,
                'debit' => 0,
                'credit' => $amount,
                'description' => $desc,
                'journalable_id' => $taxAccount->id,
                'journalable_type' => Account::class,
            ]);

            return [
                'amount' => $amount,
                'remaining_tax_balance' => round($taxBalance - $amount, 2),
                'cash_account_name' => $cashAccount->name,
                'description' => $desc,
            ];
        }, 3);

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