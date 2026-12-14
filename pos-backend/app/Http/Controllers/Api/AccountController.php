<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreAccountRequest; // Menggunakan file request Anda
use App\Http\Requests\UpdateAccountRequest;
use App\Http\Resources\AccountResource;   // Menggunakan file resource Anda
use App\Models\Account;
use App\Models\JournalEntry;
use App\Support\StoreBroadcaster;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;

class AccountController extends Controller
{
    public function index(Request $request)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint akun kas hanya tersedia untuk akun toko.');
        }

        $validated = $request->validate([
            'start_date' => 'nullable|date',
            'end_date'   => array_filter([
                'nullable',
                'date',
                $request->filled('start_date') ? 'after_or_equal:start_date' : null,
            ]),
        ]);

        $startDate = !empty($validated['start_date']) ? \Illuminate\Support\Carbon::parse($validated['start_date'])->toDateString() : null;
        $endDate = !empty($validated['end_date']) ? \Illuminate\Support\Carbon::parse($validated['end_date'])->toDateString() : null;

        $currentUser = $request->user();
        // Kasir hanya boleh melihat akun kas/bank likuid tokonya (dibutuhkan oleh ExpenseModal), bukan seluruh COA/ekuitas
        if ($currentUser && $currentUser->hasRole('Kasir') && !$currentUser->hasAnyRole(['Superadmin', 'Developer'])) {
            $accounts = Account::liquidCashOrBank()->get();
        } else {
            $accounts = Account::all();
        }

        if ($accounts->isNotEmpty()) {
            // Agregasi seluruh saldo akun dalam 1 query (menghilangkan 2N+2 N+1 queries)
            $totalsQuery = JournalEntry::query()
                ->whereIn('account_id', $accounts->pluck('id'))
                ->selectRaw('account_id, COALESCE(SUM(debit), 0) as total_debit, COALESCE(SUM(credit), 0) as total_credit')
                ->groupBy('account_id');

            if ($startDate) {
                $totalsQuery->whereDate('date', '>=', $startDate);
            }
            if ($endDate) {
                $totalsQuery->whereDate('date', '<=', $endDate);
            }

            $totalsByAccount = $totalsQuery->get()->keyBy('account_id');

            // Hitung laba berjalan per store dari data yang sudah diagregasi di memori (0 query tambahan)
            $netIncomeByStore = [];
            foreach ($accounts as $account) {
                $row = $totalsByAccount->get($account->id);
                $debits = (float) ($row->total_debit ?? 0);
                $credits = (float) ($row->total_credit ?? 0);
                $storeKey = (string) ($account->store_id ?? 'global');

                if (!isset($netIncomeByStore[$storeKey])) {
                    $netIncomeByStore[$storeKey] = 0.0;
                }

                if ($account->type === 'Pendapatan') {
                    $netIncomeByStore[$storeKey] += ($credits - $debits);
                } elseif ($account->type === 'Biaya') {
                    $netIncomeByStore[$storeKey] -= ($debits - $credits);
                }
            }

            foreach ($accounts as $account) {
                $row = $totalsByAccount->get($account->id);
                $debits = (float) ($row->total_debit ?? 0);
                $credits = (float) ($row->total_credit ?? 0);

                if (in_array(strtolower($account->type), ['asset', 'aset', 'expense', 'biaya'])) {
                    $balance = $debits - $credits;
                } else {
                    $balance = $credits - $debits;
                }

                if ($account->code === '3102') {
                    $storeKey = (string) ($account->store_id ?? 'global');
                    $balance += ($netIncomeByStore[$storeKey] ?? 0.0);
                }

                $account->calculated_balance = $balance;
            }
        }

        return AccountResource::collection($accounts);
    }

    public function store(StoreAccountRequest $request)
    {
        $validated = $request->validated();

        $typePrefix = [
            'Aset' => '1',
            'Liabilitas' => '2',
            'Ekuitas' => '3',
            'Pendapatan' => '4',
            'Biaya' => '5',
        ];

        $storeId = Auth::user()?->store_id;
        if (empty($storeId)) {
            abort(422, 'Akun buku besar hanya dapat dibuat dalam konteks toko yang aktif.');
        }
        $prefix = $typePrefix[$validated['type']];

        $account = DB::transaction(function () use ($validated, $storeId, $prefix) {
            $codesQuery = Account::withoutGlobalScopes()
                ->where('type', $validated['type'])
                ->lockForUpdate();

            if (!empty($storeId)) {
                $codesQuery->where('store_id', $storeId);
            } else {
                $codesQuery->whereNull('store_id');
            }

            $existingCodes = $codesQuery->pluck('code');
            $maxNumericCode = 0;
            foreach ($existingCodes as $code) {
                $codeStr = (string) $code;
                if (ctype_digit($codeStr) && str_starts_with($codeStr, $prefix) && strlen($codeStr) <= 6) {
                    $num = (int) $codeStr;
                    if ($num > $maxNumericCode) {
                        $maxNumericCode = $num;
                    }
                }
            }

            $nextCode = $maxNumericCode > 0
                ? (string) ($maxNumericCode + 1)
                : ($prefix . '101');

            while (
                Account::withoutGlobalScopes()
                    ->when(!empty($storeId), fn ($q) => $q->where('store_id', $storeId), fn ($q) => $q->whereNull('store_id'))
                    ->where('code', $nextCode)
                    ->exists()
            ) {
                $nextCode = (string) ((int) $nextCode + 1);
            }

            $isCashAccount = array_key_exists('is_cash_account', $validated)
                ? (bool) $validated['is_cash_account']
                : ($validated['type'] === 'Aset' && !empty($validated['account_number']));
            if ($validated['type'] !== 'Aset' || $nextCode === '1103') {
                $isCashAccount = false;
            }

            return Account::create([
                'store_id' => $storeId,
                'name' => $validated['name'],
                'type' => $validated['type'],
                'account_number' => $validated['account_number'] ?? null,
                'code' => $nextCode,
                'is_cash_account' => $isCashAccount,
                'is_system' => false,
            ]);
        });

        StoreBroadcaster::dispatch(
            $account->store_id,
            StoreBroadcaster::EVENT_FINANCE_UPDATED,
            'accounts',
            'created',
            $account->id
        );

        return (new AccountResource($account))->response()->setStatusCode(201);
    }

    public function show(Request $request, Account $account)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint akun kas hanya tersedia untuk akun toko.');
        }

        return new AccountResource($account);
    }

    public function update(UpdateAccountRequest $request, Account $account)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint akun kas hanya tersedia untuk akun toko.');
        }

        if ($account->is_system) {
            return response()->json(['message' => 'Akun sistem tidak dapat diubah.'], 403);
        }

        $validated = $request->safe()->only(['name', 'code', 'type', 'account_number', 'is_cash_account']);
        if (($validated['type'] ?? $account->type) !== 'Aset' || ($validated['code'] ?? $account->code) === '1103') {
            $validated['is_cash_account'] = false;
        }

        $account->update($validated);

        StoreBroadcaster::dispatch(
            $account->store_id,
            StoreBroadcaster::EVENT_FINANCE_UPDATED,
            'accounts',
            'updated',
            $account->id
        );

        return new AccountResource($account);
    }

    public function destroy(Request $request, Account $account)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint akun kas hanya tersedia untuk akun toko.');
        }

        $result = DB::transaction(function () use ($account) {
            $locked = Account::lockForUpdate()->findOrFail($account->id);

            if ($locked->is_system) {
                return ['error' => ['status' => 403, 'message' => 'Akun sistem tidak dapat dihapus.']];
            }

            $hasJournals = $locked->journalEntries()->exists();
            $hasExpenses = DB::table('expenses')->where('account_id', $locked->id)->exists();
            $hasCapitalDeposits = DB::table('capital_deposits')->where('account_id', $locked->id)->exists();

            if ($hasJournals || $hasExpenses || $hasCapitalDeposits) {
                return ['error' => ['status' => 422, 'message' => 'Akun tidak bisa dihapus karena sudah memiliki riwayat jurnal transaksi, pengeluaran, atau setoran modal.']];
            }

            $meta = [
                'store_id' => $locked->store_id,
                'id' => $locked->id,
            ];
            $locked->delete();

            return $meta;
        }, 3);

        if (isset($result['error'])) {
            return response()->json(['message' => $result['error']['message']], $result['error']['status']);
        }

        StoreBroadcaster::dispatch(
            $result['store_id'],
            StoreBroadcaster::EVENT_FINANCE_UPDATED,
            'accounts',
            'deleted',
            $result['id']
        );

        return response()->noContent();
    }

    /**
     * Dapatkan rincian mutasi / histori transaksi pembentuk saldo akun
     */
    public function getTransactions(Request $request, Account $account)
    {
        $validated = $request->validate([
            'start_date' => 'nullable|date',
            'end_date'   => array_filter([
                'nullable',
                'date',
                $request->filled('start_date') ? 'after_or_equal:start_date' : null,
            ]),
            'search'     => 'nullable|string|max:150',
        ]);

        $startDate = !empty($validated['start_date']) ? \Illuminate\Support\Carbon::parse($validated['start_date'])->toDateString() : null;
        $endDate = !empty($validated['end_date']) ? \Illuminate\Support\Carbon::parse($validated['end_date'])->toDateString() : null;
        $search = $validated['search'] ?? null;

        $isDebitNormal = in_array(strtolower($account->type), ['asset', 'aset', 'expense', 'biaya']);

        if ($account->code === '3102') {
            // Akun 3102: Total Keuntungan Bersih (Laba Ditahan) — wajib ketat per store_id akun ini
            $accountStoreId = $account->store_id;
            $revenueQuery = JournalEntry::withoutGlobalScopes()
                ->where('store_id', $accountStoreId)
                ->whereHas('account', fn($q) => $q->withoutGlobalScopes()->where('store_id', $accountStoreId)->where('type', 'Pendapatan'));
            $expenseQuery = JournalEntry::withoutGlobalScopes()
                ->where('store_id', $accountStoreId)
                ->whereHas('account', fn($q) => $q->withoutGlobalScopes()->where('store_id', $accountStoreId)->where('type', 'Biaya'));
            $allocationQuery = JournalEntry::withoutGlobalScopes()
                ->where('store_id', $accountStoreId)
                ->where('account_id', $account->id);

            if ($startDate) {
                $revenueQuery->whereDate('date', '>=', $startDate);
                $expenseQuery->whereDate('date', '>=', $startDate);
                $allocationQuery->whereDate('date', '>=', $startDate);
            }
            if ($endDate) {
                $revenueQuery->whereDate('date', '<=', $endDate);
                $expenseQuery->whereDate('date', '<=', $endDate);
                $allocationQuery->whereDate('date', '<=', $endDate);
            }

            $totalRevenue = (float) ($revenueQuery->selectRaw('COALESCE(SUM(credit), 0) - COALESCE(SUM(debit), 0) as net')->value('net') ?? 0);
            $totalExpense = (float) ($expenseQuery->selectRaw('COALESCE(SUM(debit), 0) - COALESCE(SUM(credit), 0) as net')->value('net') ?? 0);
            $totalAllocated = (float) ($allocationQuery->selectRaw('COALESCE(SUM(debit), 0) - COALESCE(SUM(credit), 0) as net')->value('net') ?? 0);
            $currentNetProfit = (float) ($totalRevenue - $totalExpense - $totalAllocated);

            // Ambil semua jurnal terkait laba rugi + alokasi milik toko yang sama saja
            $allEntriesQuery = JournalEntry::withoutGlobalScopes()
                ->where('store_id', $accountStoreId)
                ->where(function ($q) use ($account, $accountStoreId) {
                    $q->whereHas('account', fn($aq) => $aq->withoutGlobalScopes()->where('store_id', $accountStoreId)->whereIn('type', ['Pendapatan', 'Biaya']))
                      ->orWhere('account_id', $account->id);
                })
                ->with(['account' => fn($aq) => $aq->withoutGlobalScopes()]);

            if ($startDate) {
                $allEntriesQuery->whereDate('date', '>=', $startDate);
            }
            if ($endDate) {
                $allEntriesQuery->whereDate('date', '<=', $endDate);
            }

            if ($search) {
                $allEntriesQuery->where('description', 'LIKE', "%{$search}%");
            }

            $entries = $allEntriesQuery->orderBy('date', 'desc')->orderBy('created_at', 'desc')->orderBy('id', 'desc')->paginate(50);

            // Format mutasi laba
            $transformedCollection = $entries->getCollection()->map(function ($item) {
                $type = $item->account->type ?? '';
                $isRevenue = ($type === 'Pendapatan');
                $isExpense = ($type === 'Biaya');
                $isAllocation = ($item->account_id && $item->account->code === '3102');

                $impact = 0;
                $category = 'Lainnya';
                if ($isRevenue) {
                    $impact = ($item->credit - $item->debit);
                    $category = 'Pemasukan';
                } elseif ($isExpense) {
                    $impact = -($item->debit - $item->credit);
                    $category = 'Pengeluaran / HPP';
                } elseif ($isAllocation) {
                    $impact = -($item->debit - $item->credit);
                    $category = 'Penarikan Keuntungan';
                }

                $entryDateStr = substr((string) $item->date, 0, 10);
                $isManualOrBackdated = (bool) $item->is_manual_date
                    || ($item->created_at && $entryDateStr !== '' && $entryDateStr !== $item->created_at->toDateString());
                $displayDate = $isManualOrBackdated
                    ? $entryDateStr
                    : ($item->created_at ? $item->created_at->format('Y-m-d H:i:s') : $item->date);

                return [
                    'id' => $item->id,
                    'date' => $displayDate,
                    'account_code' => $item->account->code ?? '',
                    'account_name' => $item->account->name ?? '',
                    'description' => $item->description,
                    'category' => $category,
                    'debit' => (float) $item->debit,
                    'credit' => (float) $item->credit,
                    'impact' => (float) $impact,
                    'is_positive' => $impact >= 0,
                ];
            })->values();

            $entries->setCollection($transformedCollection);

            return response()->json([
                'account' => [
                    'id' => $account->id,
                    'code' => $account->code,
                    'name' => $account->name,
                    'type' => $account->type,
                    'balance' => $currentNetProfit,
                    'is_calculated' => true,
                ],
                'summary' => [
                    'total_revenue' => $totalRevenue,
                    'total_expense' => $totalExpense,
                    'total_allocated' => $totalAllocated,
                    'net_balance' => $currentNetProfit,
                    'formula' => 'Total Keuntungan Bersih = Pemasukan - Pengeluaran/HPP - Penarikan Keuntungan',
                ],
                'entries' => $entries,
            ]);
        }

        // Akun Standar (1101, 1102, 1103, 2101, 2102, 3101, 4101, 5101, 5102, 5103, dll)
        $baseQuery = JournalEntry::withoutGlobalScopes()
            ->where('store_id', $account->store_id)
            ->where('account_id', $account->id);

        if ($startDate) {
            $baseQuery->whereDate('date', '>=', $startDate);
        }
        if ($endDate) {
            $baseQuery->whereDate('date', '<=', $endDate);
        }

        // Hitung saldo & ringkasan total SEBELUM filter kata pencarian (search) agar kartu "Saldo Akun Saat Ini" tetap akurat (selaras 3102)
        $totalDebits = (float) (clone $baseQuery)->sum('debit');
        $totalCredits = (float) (clone $baseQuery)->sum('credit');

        $netBalance = $isDebitNormal 
            ? ($totalDebits - $totalCredits)
            : ($totalCredits - $totalDebits);

        $entriesQuery = clone $baseQuery;
        if ($search) {
            $entriesQuery->where('description', 'LIKE', "%{$search}%");
        }

        $entries = $entriesQuery->orderBy('date', 'desc')->orderBy('created_at', 'desc')->orderBy('id', 'desc')->paginate(50);

        $transformedCollection = $entries->getCollection()->map(function ($item) use ($isDebitNormal) {
            $impact = $isDebitNormal
                ? ($item->debit - $item->credit)
                : ($item->credit - $item->debit);

            $entryDateStr = substr((string) $item->date, 0, 10);
            $isManualOrBackdated = (bool) $item->is_manual_date
                || ($item->created_at && $entryDateStr !== '' && $entryDateStr !== $item->created_at->toDateString());
            $displayDate = $isManualOrBackdated
                ? $entryDateStr
                : ($item->created_at ? $item->created_at->format('Y-m-d H:i:s') : $item->date);

            return [
                'id' => $item->id,
                'date' => $displayDate,
                'description' => $item->description,
                'debit' => (float) $item->debit,
                'credit' => (float) $item->credit,
                'impact' => (float) $impact,
                'is_positive' => $impact >= 0,
            ];
        })->values();

        $entries->setCollection($transformedCollection);

        return response()->json([
            'account' => [
                'id' => $account->id,
                'code' => $account->code,
                'name' => $account->name,
                'type' => $account->type,
                'balance' => $netBalance,
                'is_debit_normal' => $isDebitNormal,
            ],
            'summary' => [
                'total_debit' => $totalDebits,
                'total_credit' => $totalCredits,
                'net_balance' => $netBalance,
                'normal_balance_side' => $isDebitNormal ? 'Debit (Bertambah di Debit, Berkurang di Kredit)' : 'Kredit (Bertambah di Kredit, Berkurang di Debit)',
            ],
            'entries' => $entries,
        ]);
    }
}
