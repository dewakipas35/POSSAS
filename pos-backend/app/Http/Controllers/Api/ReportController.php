<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\JournalEntry;
use Illuminate\Http\Request;
use App\Models\Material;
use App\Models\Product;
use App\Models\StockMovement;
use Illuminate\Validation\Rule;
use App\Models\Sale;
use Illuminate\Support\Facades\DB;
use App\Models\Account;
use App\Models\Production;
use App\Models\ProductPlanning;
use App\Models\ProductPlanningDetail;
use App\Models\CashierSession;
use Illuminate\Database\Eloquent\Relations\MorphTo;
use Illuminate\Support\Carbon;


class ReportController extends Controller
{
    public function profitLoss(Request $request)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint laporan hanya tersedia untuk akun toko.');
        }

        $validated = $request->validate([
            'start_date' => 'nullable|date',
            'end_date' => array_filter([
                'nullable',
                'date',
                $request->filled('start_date') ? 'after_or_equal:start_date' : null,
            ]),
        ]);

        // Gabungkan seluruh agregasi Pendapatan, Biaya, dan HPP (5101) dalam 1 query JOIN + GROUP BY
        $groupedQuery = JournalEntry::query()
            ->join('accounts', 'journal_entries.account_id', '=', 'accounts.id')
            ->whereIn('accounts.type', ['Pendapatan', 'Biaya']);

        // Gunakan format batas tanggal yang konsisten dengan dashboard() (aman untuk kolom DATE & DATETIME)
        if ($request->filled('start_date')) {
            $groupedQuery->where('journal_entries.date', '>=', Carbon::parse($validated['start_date'])->toDateString());
        }
        if ($request->filled('end_date')) {
            $groupedQuery->where('journal_entries.date', '<=', Carbon::parse($validated['end_date'])->toDateString() . ' 23:59:59');
        }

        $grouped = $groupedQuery
            ->select(
                'journal_entries.account_id',
                'accounts.code',
                'accounts.name',
                'accounts.type',
                DB::raw('COALESCE(SUM(journal_entries.debit), 0) as total_debit'),
                DB::raw('COALESCE(SUM(journal_entries.credit), 0) as total_credit')
            )
            ->groupBy('journal_entries.account_id', 'accounts.code', 'accounts.name', 'accounts.type')
            ->get();

        $totalRevenue = 0.0;
        $totalExpense = 0.0;
        $cogs = 0.0;
        $revenueDetails = collect();
        $expenseDetails = collect();

        foreach ($grouped as $item) {
            if ($item->type === 'Pendapatan') {
                $amount = (float) $item->total_credit - (float) $item->total_debit;
                $totalRevenue += $amount;
                if ($amount != 0.0) {
                    $revenueDetails->push([
                        'account_id' => $item->account_id,
                        'code' => $item->code ?: '-',
                        'name' => $item->name ?: 'Pendapatan',
                        'amount' => $amount,
                    ]);
                }
            } elseif ($item->type === 'Biaya') {
                $amount = (float) $item->total_debit - (float) $item->total_credit;
                $totalExpense += $amount;
                if ($item->code === '5101') {
                    $cogs += $amount;
                }
                if ($amount != 0.0) {
                    $expenseDetails->push([
                        'account_id' => $item->account_id,
                        'code' => $item->code ?: '-',
                        'name' => $item->name ?: 'Biaya',
                        'amount' => $amount,
                    ]);
                }
            }
        }

        $revenueDetails = $revenueDetails->values();
        $expenseDetails = $expenseDetails->values();

        $grossProfit = $totalRevenue - $cogs;
        $netProfit = $totalRevenue - $totalExpense;

        return response()->json([
            'start_date' => $validated['start_date'] ?? null,
            'end_date' => $validated['end_date'] ?? null,
            'total_revenue' => (float) $totalRevenue,
            'total_expense' => (float) $totalExpense,
            'cogs' => (float) $cogs,
            'gross_profit' => (float) $grossProfit,
            'net_profit' => (float) $netProfit,
            'revenue' => $revenueDetails,
            'expense' => $expenseDetails,
            'revenue_details' => $revenueDetails,
            'expense_details' => $expenseDetails,
        ]);
    }
    public function stockSummary(Request $request)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint laporan hanya tersedia untuk akun toko.');
        }

        $materials = Material::select('id', 'name', 'stock', 'cost', 'unit')->get()->map(function ($item) {
            return [
                'id' => $item->id,
                'name' => $item->name,
                'sku' => '-',
                'stock' => (float) $item->stock,
                'cost' => (float) $item->cost,
                'unit' => $item->unit,
            ];
        });
        $products = Product::with('category:id,name')->select('id', 'name', 'stock', 'cost', 'price', 'category_id')->get()->map(function ($item) {
            return [
                'id' => $item->id,
                'name' => $item->name,
                'category' => $item->category ? ['id' => $item->category->id, 'name' => $item->category->name] : null,
                'stock' => (float) $item->stock,
                'cost' => (float) $item->cost,
                'price' => (float) $item->price,
            ];
        });

        return response()->json([
            'materials' => $materials,
            'products' => $products,
        ]);
    }
    public function stockHistory(Request $request)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint laporan hanya tersedia untuk akun toko.');
        }

        $validated = $request->validate([
            'item_type' => ['required', Rule::in(['product', 'material'])],
            'item_id'   => ['required', 'integer'],
            'per_page'  => 'nullable|integer|min:1|max:100',
        ]);
        $modelClass = $validated['item_type'] === 'product' ? Product::class : Material::class;
        // Wajib verifikasi kepemilikan item lewat model yang memiliki StoreScope (cegah IDOR lintas toko)
        $item = $modelClass::findOrFail($validated['item_id']);
        $perPage = (int) ($validated['per_page'] ?? 50);
        $movements = StockMovement::where('store_id', $item->store_id)
            ->where('stockable_type', $modelClass)
            ->where('stockable_id', $item->id)
            ->with('sourceable')
            ->latest()
            ->paginate($perPage);
        return response()->json($movements);
    }
    public function salesReport(Request $request)
    {
        $storeId = $request->user()?->store_id;
        if (empty($storeId)) {
            abort(403, 'Endpoint laporan hanya tersedia untuk akun toko.');
        }

        $userExists = Rule::exists('users', 'id')->where(fn ($q) => $q->where('store_id', $storeId));

        $validated = $request->validate([
            'start_date' => 'nullable|date',
            'end_date'   => array_filter([
                'nullable',
                'date',
                $request->filled('start_date') ? 'after_or_equal:start_date' : null,
            ]),
            'user_id'    => ['nullable', 'integer', $userExists],
            'per_page'   => 'nullable|integer|min:1|max:100',
        ]);

        $query = Sale::with([
            'details.product' => fn ($q) => $q->withTrashed(),
            'user' => fn ($q) => $q->withTrashed(),
            'paymentMethod',
        ]);

        if ($request->filled('user_id')) {
            $query->where('user_id', $validated['user_id']);
        }
        if ($request->filled('start_date')) {
            $query->where('created_at', '>=', Carbon::parse($validated['start_date'])->toDateString() . ' 00:00:00');
        }
        if ($request->filled('end_date')) {
            $query->where('created_at', '<=', Carbon::parse($validated['end_date'])->toDateString() . ' 23:59:59');
        }

        // Ringkasan omzet & jumlah transaksi sukses HANYA menghitung transaksi paid/completed
        // (dikurangi refund gateway parsial dan retur manual POS pada transaksi-transaksi tersebut)
        $paidSalesQuery = (clone $query)->whereIn('payment_status', ['paid', 'completed']);
        $summaryRow = (clone $paidSalesQuery)
            ->selectRaw('COUNT(*) as paid_transactions, COALESCE(SUM(final_amount - COALESCE(gateway_refunded_amount, 0)), 0) as net_gateway_revenue')
            ->first();

        $manualReturnsTotal = (float) (\App\Models\SaleReturn::whereIn(
            'sale_id',
            (clone $paidSalesQuery)->select('id')
        )->sum('total_refund_amount') ?? 0);

        $netTotalRevenue = max(0.0, round((float) ($summaryRow->net_gateway_revenue ?? 0) - $manualReturnsTotal, 2));

        // Perbaikan: Menggunakan paginate dengan batas maksimum 100 untuk konsistensi dan performa
        $perPage = (int) ($validated['per_page'] ?? 20);
        $sales = $query->latest()->paginate($perPage);
        Sale::attachReconciliationMetadata($sales->getCollection());

        $response = $sales->toArray();
        $response['summary'] = [
            'total_revenue' => $netTotalRevenue,
            'total_sales' => $netTotalRevenue,
            'total_returns' => $manualReturnsTotal,
            'paid_transactions' => (int) ($summaryRow->paid_transactions ?? 0),
        ];

        return response()->json($response);
    }
    public function dashboard(Request $request)
    {
        $storeId = $request->user()?->store_id;
        if (empty($storeId)) {
            abort(403, 'Endpoint laporan hanya tersedia untuk akun toko.');
        }

        $todayStart = today()->startOfDay();
        $todayEnd = today()->endOfDay();

        // 1. Data Transaksi Hari Ini (hanya transaksi sukses paid/completed)
        $transactionToday = Sale::whereBetween('created_at', [$todayStart, $todayEnd])
            ->whereIn('payment_status', ['paid', 'completed'])
            ->count();

        // 2. Data Pendapatan & HPP dari Jurnal — selaraskan basis tanggal (journal_entries.date) & cakupan akun dengan profitLoss()
        $todayDateStart = today()->toDateString();
        $todayDateEnd = $todayDateStart . ' 23:59:59';

        $targetAccounts = Account::where(function ($q) {
            $q->where('type', 'Pendapatan')
              ->orWhere('code', '5101');
        })->get(['id', 'code', 'type']);

        $revenueToday = 0.0;
        $costToday = 0.0;
        $accIds = $targetAccounts->pluck('id')->all();

        if (!empty($accIds)) {
            $todayJournals = JournalEntry::whereIn('account_id', $accIds)
                ->whereBetween('date', [$todayDateStart, $todayDateEnd])
                ->selectRaw('account_id, COALESCE(SUM(debit), 0) as total_debit, COALESCE(SUM(credit), 0) as total_credit')
                ->groupBy('account_id')
                ->get()
                ->keyBy('account_id');

            foreach ($targetAccounts as $acc) {
                $row = $todayJournals->get($acc->id);
                if (!$row) {
                    continue;
                }
                if ($acc->type === 'Pendapatan') {
                    $revenueToday += ((float) $row->total_credit - (float) $row->total_debit);
                } elseif ($acc->code === '5101') {
                    $costToday += ((float) $row->total_debit - (float) $row->total_credit);
                }
            }
        }

        $grossProfitToday = $revenueToday - $costToday;

        // 3. Produk Terlaris Hari Ini (index-friendly + scoped ke store aktif + hanya transaksi sukses)
        $topProducts = DB::table('sale_details')
            ->join('products', 'sale_details.product_id', '=', 'products.id')
            ->join('sales', 'sale_details.sale_id', '=', 'sales.id')
            ->when($storeId, fn($q) => $q->where('sales.store_id', $storeId))
            ->whereIn('sales.payment_status', ['paid', 'completed'])
            ->whereBetween('sales.created_at', [$todayStart, $todayEnd])
            ->select('products.name', DB::raw('SUM(sale_details.quantity) as total_quantity'))
            ->groupBy('products.id', 'products.name')
            ->orderBy('total_quantity', 'desc')
            ->limit(5)
            ->get();

        // 4. Kasir yang Sedang Aktif / Buka Sesi Saat Ini (batch-load untuk hindari N+1)
        $openSessions = CashierSession::where('status', 'open')
            ->with(['user:id,name,email'])
            ->latest('opened_at')
            ->get();

        $sessionIds = $openSessions->pluck('id')->all();
        $userIds = $openSessions->pluck('user_id')->unique()->values()->all();

        $salesBySession = empty($sessionIds)
            ? collect()
            : Sale::whereIn('cashier_session_id', $sessionIds)
                ->whereIn('payment_status', ['paid', 'completed'])
                ->with('paymentMethod:id,name,type,is_system,system_code,is_gateway')
                ->get(['id', 'cashier_session_id', 'payment_method_id', 'final_amount', 'gateway_refunded_amount'])
                ->groupBy('cashier_session_id');

        $expensesBySession = empty($sessionIds)
            ? collect()
            : \App\Models\Expense::whereIn('cashier_session_id', $sessionIds)
                ->whereHas('account', fn($q) => $q->where('code', '1101'))
                ->selectRaw('cashier_session_id, COALESCE(SUM(amount), 0) as total_amount')
                ->groupBy('cashier_session_id')
                ->pluck('total_amount', 'cashier_session_id');

        $minOpenedAt = $openSessions->min('opened_at');
        $cashReturns = empty($sessionIds)
            ? collect()
            : \App\Models\SaleReturn::whereHas('sale.paymentMethod', fn($q) => $q->where('type', 'cash'))
                ->where(function ($q) use ($sessionIds, $userIds, $minOpenedAt) {
                    $q->whereIn('cashier_session_id', $sessionIds)
                      ->orWhere(function ($legacy) use ($sessionIds, $userIds, $minOpenedAt) {
                          $legacy->whereNull('cashier_session_id');
                          if ($minOpenedAt) {
                              $legacy->where('created_at', '>=', $minOpenedAt);
                          }
                          $legacy->where(function ($sub) use ($userIds, $sessionIds) {
                              $sub->whereIn('user_id', $userIds)
                                  ->orWhereHas('sale', fn($sq) => $sq->whereIn('cashier_session_id', $sessionIds));
                          });
                      });
                })
                ->with('sale:id,cashier_session_id')
                ->get(['id', 'sale_id', 'user_id', 'cashier_session_id', 'total_refund_amount', 'created_at']);

        $activeCashiers = $openSessions->map(function ($session) use ($salesBySession, $expensesBySession, $cashReturns) {
            $sales = $salesBySession->get($session->id, collect());
            $totalSales = (float) $sales->sum(fn($sale) => max(0.0, (float) $sale->final_amount - (float) ($sale->gateway_refunded_amount ?? 0)));
            $totalTransactions = $sales->count();
            $totalCashSales = (float) $sales->filter(fn($sale) => $sale->paymentMethod?->isCash() ?? false)
                ->sum(fn($sale) => max(0.0, (float) $sale->final_amount - (float) ($sale->gateway_refunded_amount ?? 0)));
            $totalExpenses = (float) ($expensesBySession->get($session->id, 0));
            $totalReturns = (float) $cashReturns
                ->filter(function ($ret) use ($session) {
                    if ($ret->cashier_session_id !== null) {
                        return (int) $ret->cashier_session_id === (int) $session->id;
                    }
                    $belongsToSession = ((int) $ret->user_id === (int) $session->user_id)
                        || ((int) ($ret->sale?->cashier_session_id ?? 0) === (int) $session->id);
                    return $belongsToSession && (!$session->opened_at || $ret->created_at >= $session->opened_at);
                })
                ->sum('total_refund_amount');
            $expectedCash = (float) ($session->opening_balance + $totalCashSales - $totalExpenses - $totalReturns);

            return [
                'id' => $session->id,
                'user_id' => $session->user_id,
                'user_name' => $session->user->name ?? 'Kasir',
                'user_email' => $session->user->email ?? '',
                'opened_at' => $session->opened_at ? $session->opened_at->toIso8601String() : null,
                'opening_balance' => (float) $session->opening_balance,
                'total_sales' => $totalSales,
                'total_transactions' => $totalTransactions,
                'total_expenses' => $totalExpenses,
                'total_returns' => $totalReturns,
                'expected_cash' => $expectedCash,
                'status' => 'open',
            ];
        });

        return response()->json([
            'revenue_today' => (float) $revenueToday,
            'gross_profit_today' => (float) $grossProfitToday,
            'transaction_today' => (int) $transactionToday,
            'top_products_today' => $topProducts,
            'active_cashiers' => $activeCashiers,
        ]);
    }
    public function cashFlow(Request $request)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint laporan hanya tersedia untuk akun toko.');
        }

        $validated = $request->validate([
            'start_date' => 'nullable|date',
            'end_date'   => array_filter([
                'nullable',
                'date',
                $request->filled('start_date') ? 'after_or_equal:start_date' : null,
            ]),
        ]);

        // Ambil seluruh akun kas/bank/e-wallet likuid menggunakan flag eksplisit is_cash_account
        $cashAccountIds = Account::liquidCashOrBank()->pluck('id');

        // Ambil semua entri jurnal untuk akun-akun tersebut
        $transactionsQuery = JournalEntry::whereIn('account_id', $cashAccountIds)
            ->with('account:id,name,code') // Ambil nama dan kode akunnya
            ->orderBy('date');

        if ($request->filled('start_date')) {
            $transactionsQuery->where('date', '>=', Carbon::parse($validated['start_date'])->toDateString());
        }
        if ($request->filled('end_date')) {
            $transactionsQuery->where('date', '<=', Carbon::parse($validated['end_date'])->toDateString() . ' 23:59:59');
        }

        $transactions = $transactionsQuery->get();

        return response()->json($transactions);
    }
    public function finishedGoodsInflow(Request $request)
    {
        $storeId = $request->user()?->store_id;
        if (empty($storeId)) {
            abort(403, 'Endpoint laporan hanya tersedia untuk akun toko.');
        }

        $validated = $request->validate([
            'start_date' => 'nullable|date',
            'end_date'   => array_filter([
                'nullable',
                'date',
                $request->filled('start_date') ? 'after_or_equal:start_date' : null,
            ]),
        ]);

        $startDate = $request->filled('start_date') ? Carbon::parse($validated['start_date'])->toDateString() : null;
        $endDate = $request->filled('end_date') ? Carbon::parse($validated['end_date'])->toDateString() : null;
        $startDateTime = $startDate !== null ? $startDate . ' 00:00:00' : null;
        $endDateTime = $endDate !== null ? $endDate . ' 23:59:59' : null;

        // 1. Ambil data dari Produksi Internal
        $productionQuery = Production::where('status', 'completed')
            ->with(['product' => fn ($q) => $q->withTrashed()->select('id', 'name')]);

        if ($startDateTime !== null) {
            $productionQuery->where('updated_at', '>=', $startDateTime);
        }
        if ($endDateTime !== null) {
            $productionQuery->where('updated_at', '<=', $endDateTime);
        }

        $fromProduction = $productionQuery
            ->get()
            ->map(function ($item) {
                return [
                    'date' => $item->updated_at?->toIso8601String(),
                    'created_at' => $item->updated_at?->toIso8601String(),
                    'product_name' => $item->product?->name ?? 'Produk Dihapus',
                    'quantity' => (int) $item->quantity_target,
                    'source' => 'Produksi Internal',
                    'reference_id' => "PROD-{$item->id}",
                    'notes' => 'Produksi Internal',
                ];
            });

        // 2. Ambil data dari Pembelian Produk Jadi (gunakan timestamp immutable StockMovement IN agar pelunasan/retur tidak menggeser tanggal barang masuk)
        $purchaseQuery = ProductPlanningDetail::where('purchasable_type', Product::class)
            ->whereHas('productPlanning', fn ($query) => $query->where('status', 'completed'))
            ->with([
                'purchasable' => fn (MorphTo $morphTo) => $morphTo->constrain([
                    Product::class => fn ($q) => $q->withTrashed()->select('id', 'name'),
                ]),
                'productPlanning:id,planning_number,notes,updated_at',
            ]);

        if ($startDateTime !== null || $endDateTime !== null) {
            $purchaseQuery->where(function ($q) use ($storeId, $startDateTime, $endDateTime) {
                $q->whereExists(function ($sub) use ($storeId, $startDateTime, $endDateTime) {
                    $sub->select(DB::raw(1))
                        ->from('stock_movements')
                        ->where('stock_movements.store_id', $storeId)
                        ->whereColumn('stock_movements.sourceable_id', 'product_planning_details.product_planning_id')
                        ->where('stock_movements.sourceable_type', ProductPlanning::class)
                        ->whereColumn('stock_movements.stockable_id', 'product_planning_details.purchasable_id')
                        ->where('stock_movements.stockable_type', Product::class)
                        ->where('stock_movements.movement_type', 'IN');
                    if ($startDateTime !== null) {
                        $sub->where('stock_movements.created_at', '>=', $startDateTime);
                    }
                    if ($endDateTime !== null) {
                        $sub->where('stock_movements.created_at', '<=', $endDateTime);
                    }
                })->orWhere(function ($fallback) use ($storeId, $startDateTime, $endDateTime) {
                    $fallback->whereNotExists(function ($sub) use ($storeId) {
                        $sub->select(DB::raw(1))
                            ->from('stock_movements')
                            ->where('stock_movements.store_id', $storeId)
                            ->whereColumn('stock_movements.sourceable_id', 'product_planning_details.product_planning_id')
                            ->where('stock_movements.sourceable_type', ProductPlanning::class)
                            ->whereColumn('stock_movements.stockable_id', 'product_planning_details.purchasable_id')
                            ->where('stock_movements.stockable_type', Product::class)
                            ->where('stock_movements.movement_type', 'IN');
                    })->whereHas('productPlanning', function ($pq) use ($startDateTime, $endDateTime) {
                        if ($startDateTime !== null) {
                            $pq->where('updated_at', '>=', $startDateTime);
                        }
                        if ($endDateTime !== null) {
                            $pq->where('updated_at', '<=', $endDateTime);
                        }
                    });
                });
            });
        }

        $purchaseDetails = $purchaseQuery->get();
        $planIds = $purchaseDetails->pluck('product_planning_id')->unique()->values()->all();
        $inMovementsByKey = empty($planIds)
            ? collect()
            : StockMovement::where('sourceable_type', ProductPlanning::class)
                ->whereIn('sourceable_id', $planIds)
                ->where('stockable_type', Product::class)
                ->where('movement_type', 'IN')
                ->orderBy('created_at', 'asc')
                ->get(['sourceable_id', 'stockable_id', 'created_at'])
                ->groupBy(fn ($m) => $m->sourceable_id . ':' . $m->stockable_id)
                ->map(fn ($group) => $group->first()->created_at);

        $fromPurchase = $purchaseDetails->map(function ($item) use ($inMovementsByKey) {
            $key = $item->product_planning_id . ':' . $item->purchasable_id;
            $receivedAtCarbon = $inMovementsByKey->get($key) ?? $item->productPlanning?->updated_at ?? $item->updated_at;
            $receivedAt = $receivedAtCarbon?->toIso8601String();
            return [
                'date' => $receivedAt,
                'created_at' => $receivedAt,
                'product_name' => $item->purchasable?->name ?? 'Produk Dihapus',
                'quantity' => (int) $item->quantity,
                'source' => 'Pembelian Langsung',
                'reference_id' => $item->productPlanning?->planning_number ?? '',
                'notes' => $item->productPlanning?->notes ?: ($item->productPlanning?->planning_number ?? '-'),
            ];
        });

        // 3. Gabungkan kedua hasil dan urutkan berdasarkan tanggal
        $reportData = collect($fromProduction)->concat($fromPurchase)->sortByDesc('date')->values();

        return response()->json($reportData);
    }
    public function productionsReport(Request $request)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint laporan hanya tersedia untuk akun toko.');
        }

        $validated = $request->validate([
            'start_date' => 'nullable|date',
            'end_date'   => array_filter([
                'nullable',
                'date',
                $request->filled('start_date') ? 'after_or_equal:start_date' : null,
            ]),
            'per_page'   => 'nullable|integer|min:1|max:100',
        ]);

        $perPage = (int) ($validated['per_page'] ?? 20);
        $query = Production::with(['product:id,name', 'materials.material:id,name']);

        if ($request->filled('start_date')) {
            $query->where('created_at', '>=', Carbon::parse($validated['start_date'])->toDateString() . ' 00:00:00');
        }
        if ($request->filled('end_date')) {
            $query->where('created_at', '<=', Carbon::parse($validated['end_date'])->toDateString() . ' 23:59:59');
        }

        $productions = $query->latest()->paginate($perPage);

        return response()->json($productions);
    }
    public function balanceSheet(Request $request)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Laporan neraca hanya tersedia dalam konteks toko yang aktif.');
        }

        $validated = $request->validate([
            'date' => 'required|date', // Neraca dihitung per tanggal tertentu
        ]);

        $dateEnd = Carbon::parse($validated['date'])->toDateString() . ' 23:59:59';

        $accounts = Account::select(
            'id',
            'name',
            'code',
            'type',
            DB::raw('(SELECT COALESCE(SUM(debit), 0) FROM journal_entries WHERE account_id = accounts.id AND date <= ?) as total_debit'),
            DB::raw('(SELECT COALESCE(SUM(credit), 0) FROM journal_entries WHERE account_id = accounts.id AND date <= ?) as total_credit')
        )
            ->addBinding($dateEnd, 'select')
            ->addBinding($dateEnd, 'select')
            ->get()
            ->map(function ($account) {
                if (in_array($account->type, ['Aset', 'Biaya'])) {
                    $balance = $account->total_debit - $account->total_credit;
                } else {
                    $balance = $account->total_credit - $account->total_debit;
                }
                return [
                    'name' => $account->name,
                    'code' => $account->code,
                    'type' => $account->type,
                    'balance' => (float) $balance,
                ];
            });

        $assets = $accounts->where('type', 'Aset')->values();
        $liabilities = $accounts->where('type', 'Liabilitas')->values();
        $equity = $accounts->where('type', 'Ekuitas')->values();

        // Hitung Laba/Rugi Berjalan (Pendapatan - Biaya)
        $revenue = $accounts->where('type', 'Pendapatan')->sum('balance');
        $expense = $accounts->where('type', 'Biaya')->sum('balance');
        $netIncome = $revenue - $expense;

        // Tambahkan Net Income ke Total Keuntungan Bersih (3102)
        $keuntunganIndex = $equity->search(fn($e) => $e['code'] === '3102');
        if ($keuntunganIndex !== false) {
            $item = $equity->get($keuntunganIndex);
            $item['balance'] += $netIncome;
            $equity->put($keuntunganIndex, $item);
        } else {
            if ($netIncome != 0) {
                $equity->push([
                    'name' => 'Total Keuntungan Bersih',
                    'code' => '3102',
                    'type' => 'Ekuitas',
                    'balance' => $netIncome,
                ]);
            }
        }

        $response = [
            'assets' => $assets,
            'liabilities' => $liabilities,
            'equity' => $equity,
            'total_assets' => $assets->sum('balance'),
            'total_liabilities' => $liabilities->sum('balance'),
            'total_equity' => $equity->sum('balance'),
        ];

        return response()->json($response);
    }
    public function generalLedger(Request $request)
    {
        $storeId = $request->user()?->store_id;
        if (empty($storeId)) {
            abort(403, 'Endpoint laporan hanya tersedia untuk akun toko.');
        }

        $accountExists = Rule::exists('accounts', 'id')->where(fn ($q) => $q->where('store_id', $storeId));

        $validated = $request->validate([
            'start_date' => 'nullable|date',
            'end_date'   => array_filter([
                'nullable',
                'date',
                $request->filled('start_date') ? 'after_or_equal:start_date' : null,
            ]),
            'account_id' => ['nullable', 'integer', $accountExists], // Filter opsional
            'per_page'   => 'nullable|integer|min:1|max:100',
        ]);

        $query = JournalEntry::with('account:id,name,type,code') // Ambil kode, nama, dan tipe akun
            ->orderBy('date', 'desc')
            ->orderBy('created_at', 'desc')
            ->orderBy('id', 'desc');

        if ($request->filled('start_date')) {
            $query->where('date', '>=', Carbon::parse($validated['start_date'])->toDateString());
        }
        if ($request->filled('end_date')) {
            $query->where('date', '<=', Carbon::parse($validated['end_date'])->toDateString() . ' 23:59:59');
        }

        // Jika ada filter akun, tambahkan ke query
        if ($request->filled('account_id')) {
            $query->where('account_id', $validated['account_id']);
        }

        $totals = (clone $query)
            ->reorder()
            ->selectRaw('COALESCE(SUM(debit), 0) as total_debit, COALESCE(SUM(credit), 0) as total_credit')
            ->first();

        $perPage = (int) ($validated['per_page'] ?? 50);
        $ledger = $query->paginate($perPage);
        
        $response = $ledger->toArray();
        $response['total_debit'] = (float) ($totals->total_debit ?? 0);
        $response['total_credit'] = (float) ($totals->total_credit ?? 0);

        return response()->json($response);
    }
}
