<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreAccountRequest; // Menggunakan file request Anda
use App\Http\Resources\AccountResource;   // Menggunakan file resource Anda
use App\Models\Account;
use App\Models\JournalEntry;
use App\Support\StoreBroadcaster;
use Illuminate\Http\Request;

class AccountController extends Controller
{
    public function index(Request $request)
    {
        $startDate = $request->query('start_date');
        $endDate = $request->query('end_date');

        $accounts = Account::all();

        if ($accounts->isNotEmpty()) {
            // Agregasi seluruh saldo akun dalam 1 query (menghilangkan 2N+2 N+1 queries)
            $totalsQuery = JournalEntry::query()
                ->whereIn('account_id', $accounts->pluck('id'))
                ->selectRaw('account_id, COALESCE(SUM(debit), 0) as total_debit, COALESCE(SUM(credit), 0) as total_credit')
                ->groupBy('account_id');

            if ($startDate && $endDate) {
                $totalsQuery->whereBetween('date', [$startDate . ' 00:00:00', $endDate . ' 23:59:59']);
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
            'Biaya' => '5'
        ];
        
        $prefix = $typePrefix[$validated['type']];
        $maxCode = Account::where('type', $validated['type'])->max('code');
        
        if ($maxCode) {
            $validated['code'] = (string)((int)$maxCode + 1);
        } else {
            $validated['code'] = $prefix . '101';
        }
        
        $validated['is_system'] = false;

        $account = Account::create($validated);

        StoreBroadcaster::dispatch(
            $account->store_id,
            StoreBroadcaster::EVENT_FINANCE_UPDATED,
            'accounts',
            'created',
            $account->id
        );

        return (new AccountResource($account))->response()->setStatusCode(201);
    }

    public function show(Account $account)
    {
        return new AccountResource($account);
    }

    public function update(Request $request, Account $account)
    {
        if ($account->is_system) {
            return response()->json(['message' => 'Akun sistem tidak dapat diubah.'], 403);
        }

        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'code' => 'required|string|unique:accounts,code,' . $account->id,
            'type' => 'required|string'
        ]);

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

    public function destroy(Account $account)
    {
        if ($account->is_system) {
            return response()->json(['message' => 'Akun sistem tidak dapat dihapus.'], 403);
        }

        if ($account->journalEntries()->exists()) {
            return response()->json(['message' => 'Akun tidak bisa dihapus karena sudah memiliki riwayat jurnal transaksi.'], 400);
        }

        $storeId = $account->store_id;
        $accountId = $account->id;
        $account->delete();

        StoreBroadcaster::dispatch(
            $storeId,
            StoreBroadcaster::EVENT_FINANCE_UPDATED,
            'accounts',
            'deleted',
            $accountId
        );

        return response()->noContent();
    }

    /**
     * Dapatkan rincian mutasi / histori transaksi pembentuk saldo akun
     */
    public function getTransactions(Request $request, Account $account)
    {
        $startDate = $request->query('start_date');
        $endDate = $request->query('end_date');
        $search = $request->query('search');

        $isDebitNormal = in_array(strtolower($account->type), ['asset', 'aset', 'expense', 'biaya']);

        if ($account->code === '3102') {
            // Akun 3102: Total Keuntungan Bersih (Laba Ditahan)
            // Terbentuk dari: Pendapatan (+) - Biaya (-) - Tarik Profit / Alokasi (-)
            $revenueQuery = JournalEntry::whereHas('account', fn($q) => $q->where('type', 'Pendapatan'));
            $expenseQuery = JournalEntry::whereHas('account', fn($q) => $q->where('type', 'Biaya'));
            $allocationQuery = JournalEntry::where('account_id', $account->id);

            if ($startDate && $endDate) {
                $revenueQuery->whereBetween('date', [$startDate, $endDate]);
                $expenseQuery->whereBetween('date', [$startDate, $endDate]);
                $allocationQuery->whereBetween('date', [$startDate, $endDate]);
            } elseif ($startDate) {
                $revenueQuery->where('date', '>=', $startDate);
                $expenseQuery->where('date', '>=', $startDate);
                $allocationQuery->where('date', '>=', $startDate);
            } elseif ($endDate) {
                $revenueQuery->where('date', '<=', $endDate);
                $expenseQuery->where('date', '<=', $endDate);
                $allocationQuery->where('date', '<=', $endDate);
            }

            $totalRevenue = (float) ($revenueQuery->selectRaw('COALESCE(SUM(credit), 0) - COALESCE(SUM(debit), 0) as net')->value('net') ?? 0);
            $totalExpense = (float) ($expenseQuery->selectRaw('COALESCE(SUM(debit), 0) - COALESCE(SUM(credit), 0) as net')->value('net') ?? 0);
            $totalAllocated = (float) ($allocationQuery->selectRaw('COALESCE(SUM(debit), 0) - COALESCE(SUM(credit), 0) as net')->value('net') ?? 0);
            $currentNetProfit = (float) ($totalRevenue - $totalExpense - $totalAllocated);

            // Ambil semua jurnal terkait laba rugi + alokasi
            $allEntriesQuery = JournalEntry::where(function ($q) use ($account) {
                $q->whereHas('account', fn($aq) => $aq->whereIn('type', ['Pendapatan', 'Biaya']))
                  ->orWhere('account_id', $account->id);
            })->with('account');

            if ($startDate && $endDate) {
                $allEntriesQuery->whereBetween('date', [$startDate, $endDate]);
            } elseif ($startDate) {
                $allEntriesQuery->where('date', '>=', $startDate);
            } elseif ($endDate) {
                $allEntriesQuery->where('date', '<=', $endDate);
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

                return [
                    'id' => $item->id,
                    'date' => $item->created_at ? $item->created_at->format('Y-m-d H:i:s') : $item->date,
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
        $baseQuery = JournalEntry::where('account_id', $account->id);

        if ($startDate && $endDate) {
            $baseQuery->whereBetween('date', [$startDate, $endDate]);
        } elseif ($startDate) {
            $baseQuery->where('date', '>=', $startDate);
        } elseif ($endDate) {
            $baseQuery->where('date', '<=', $endDate);
        }

        if ($search) {
            $baseQuery->where('description', 'LIKE', "%{$search}%");
        }

        $totalDebits = (float) (clone $baseQuery)->sum('debit');
        $totalCredits = (float) (clone $baseQuery)->sum('credit');

        $netBalance = $isDebitNormal 
            ? ($totalDebits - $totalCredits)
            : ($totalCredits - $totalDebits);

        $entries = (clone $baseQuery)->orderBy('date', 'desc')->orderBy('created_at', 'desc')->orderBy('id', 'desc')->paginate(50);

        $transformedCollection = $entries->getCollection()->map(function ($item) use ($isDebitNormal) {
            $impact = $isDebitNormal
                ? ($item->debit - $item->credit)
                : ($item->credit - $item->debit);

            return [
                'id' => $item->id,
                'date' => $item->created_at ? $item->created_at->format('Y-m-d H:i:s') : $item->date,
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
