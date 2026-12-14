<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\OpenCashierSessionRequest;
use App\Http\Resources\CashierSessionResource;
use App\Models\Account;
use App\Models\CashierSession;
use App\Models\Expense;
use App\Models\Sale;
use App\Models\SaleReturn;
use App\Models\User;
use App\Support\StoreBroadcaster;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use App\Http\Requests\CloseCashierSessionRequest;
use OpenApi\Annotations as OA;

/**
 * @OA\Schema(
 * schema="CashierSessionSummary",
 * type="object",
 * @OA\Property(property="opening_balance", type="number", format="float"),
 * @OA\Property(property="total_sales", type="number", format="float"),
 * @OA\Property(property="total_expenses", type="number", format="float"),
 * @OA\Property(property="expected_balance_in_cashier", type="number", format="float"),
 * @OA\Property(property="actual_balance_in_cashier", type="number", format="float"),
 * @OA\Property(property="difference", type="number", format="float"),
 * @OA\Property(property="opened_at", type="string", format="date-time"),
 * @OA\Property(property="closed_at", type="string", format="date-time")
 * )
 */
class CashierSessionController extends Controller
{
    private function requireStoreId(Request $request): int
    {
        $storeId = $request->user()?->store_id;
        if (empty($storeId)) {
            abort(403, 'Endpoint sesi kasir hanya tersedia untuk akun toko.');
        }

        return (int) $storeId;
    }

    /**
     * Hitung total retur penjualan tunai (type=cash & non-gateway) yang menjadi tanggung jawab sesi kasir ini,
     * tanpa double-counting antar sesi paralel namun tetap mengakomodasi retur Superadmin & data legacy.
     */
    private function calculateSessionCashReturns(CashierSession $session, $windowEnd = null): float
    {
        $query = SaleReturn::withoutGlobalScopes()
            ->where('sale_returns.store_id', $session->store_id)
            ->whereHas('sale.paymentMethod', function ($q) {
                $q->withoutGlobalScopes()
                    ->where('type', 'cash')
                    ->where(function ($gw) {
                        $gw->where('is_gateway', false)->orWhereNull('is_gateway');
                    });
            })
            ->where(function ($q) use ($session) {
                $q->where('sale_returns.cashier_session_id', $session->id)
                    ->orWhere(function ($legacy) use ($session) {
                        $legacy->whereNull('sale_returns.cashier_session_id')
                            ->where(function ($fallback) use ($session) {
                                $fallback->where('sale_returns.user_id', $session->user_id)
                                    ->orWhere(function ($saleOwner) use ($session) {
                                        $saleOwner->whereHas('sale', function ($sq) use ($session) {
                                            $sq->withoutGlobalScopes()
                                                ->where('cashier_session_id', $session->id);
                                        })->whereNotExists(function ($sub) use ($session) {
                                            $sub->select(DB::raw(1))
                                                ->from('cashier_sessions as cs_actor')
                                                ->whereColumn('cs_actor.user_id', 'sale_returns.user_id')
                                                ->where('cs_actor.store_id', $session->store_id)
                                                ->where('cs_actor.id', '!=', $session->id)
                                                ->whereColumn('cs_actor.opened_at', '<=', 'sale_returns.created_at')
                                                ->where(function ($closed) {
                                                    $closed->whereNull('cs_actor.closed_at')
                                                        ->orWhereColumn('cs_actor.closed_at', '>=', 'sale_returns.created_at');
                                                });
                                        });
                                    });
                            });
                    });
            });

        if ($session->opened_at) {
            $query->where('sale_returns.created_at', '>=', $session->opened_at);
        }

        if ($windowEnd) {
            $query->where('sale_returns.created_at', '<=', $windowEnd);
        }

        return (float) $query->sum('sale_returns.total_refund_amount');
    }

    public function index(Request $request)
    {
        $storeId = $this->requireStoreId($request);

        $validated = $request->validate([
            'start_date' => 'nullable|date',
            'end_date' => array_values(array_filter([
                'nullable',
                'date',
                $request->filled('start_date') ? 'after_or_equal:start_date' : null,
            ])),
            'user_id' => 'nullable|integer',
            'status' => 'nullable|string|in:open,closed',
            'search' => 'nullable|string|max:100',
            'per_page' => 'nullable|integer|min:1|max:100',
        ]);

        $query = CashierSession::with(['user' => fn ($q) => $q->withTrashed()->select('id', 'name', 'email')])
            ->latest('opened_at');

        if (!empty($validated['status'])) {
            $query->where('status', $validated['status']);
        }

        if (isset($validated['user_id'])) {
            $query->where('user_id', (int) $validated['user_id']);
        }

        if (!empty($validated['start_date'])) {
            $query->where('opened_at', '>=', Carbon::parse($validated['start_date'])->startOfDay()->toDateTimeString());
        }

        if (!empty($validated['end_date'])) {
            $query->where('opened_at', '<=', Carbon::parse($validated['end_date'])->endOfDay()->toDateTimeString());
        }

        if (isset($validated['search']) && trim($validated['search']) !== '') {
            $search = trim($validated['search']);
            $numericSearch = ltrim($search, '#');

            $query->where(function ($q) use ($search, $numericSearch) {
                if ($numericSearch !== '' && ctype_digit($numericSearch)) {
                    $q->orWhere('id', (int) $numericSearch);
                }

                $q->orWhereHas('user', function ($u) use ($search) {
                    $u->withTrashed()
                        ->where('name', 'like', "%{$search}%")
                        ->orWhere('email', 'like', "%{$search}%");
                });
            });
        }

        $perPage = (int) ($validated['per_page'] ?? 15);
        $sessions = $query->paginate($perPage);

        $collection = $sessions->getCollection();
        $sessionIds = $collection->pluck('id')->all();

        // Batch-load sales (hanya paid/completed) dan expenses (Kas 1101) untuk seluruh sesi halaman ini
        $salesBySession = empty($sessionIds)
            ? collect()
            : Sale::whereIn('cashier_session_id', $sessionIds)
                ->whereIn('payment_status', ['paid', 'completed'])
                ->with('paymentMethod:id,name,type,is_system,system_code,is_gateway')
                ->get(['id', 'cashier_session_id', 'payment_method_id', 'final_amount', 'gateway_refunded_amount'])
                ->groupBy('cashier_session_id');

        $expensesBySession = empty($sessionIds)
            ? collect()
            : Expense::whereIn('cashier_session_id', $sessionIds)
                ->whereHas('account', fn($q) => $q->where('code', '1101'))
                ->selectRaw('cashier_session_id, COALESCE(SUM(amount), 0) as total_amount')
                ->groupBy('cashier_session_id')
                ->pluck('total_amount', 'cashier_session_id');

        $collection->transform(function ($session) use ($salesBySession, $expensesBySession) {
            $sales = $salesBySession->get($session->id, collect());
            $totalSales = (float) $sales->sum(fn ($sale) => max(0.0, (float) $sale->final_amount - (float) ($sale->gateway_refunded_amount ?? 0)));
            $totalTransactions = $sales->count();
            
            $totalCashSales = (float) $sales->filter(function ($sale) {
                return $sale->paymentMethod?->isCash() ?? false;
            })->sum(fn ($sale) => max(0.0, (float) $sale->final_amount - (float) ($sale->gateway_refunded_amount ?? 0)));
            
            $totalNonCashSales = (float) ($totalSales - $totalCashSales);
            
            $totalExpenses = (float) ($expensesBySession->get($session->id, 0));
            $totalReturns = $this->calculateSessionCashReturns($session, $session->closed_at);
            
            $expectedCash = (float) ($session->opening_balance + $totalCashSales - $totalExpenses - $totalReturns);
            $closingBalance = $session->closing_balance !== null ? (float) $session->closing_balance : null;
            $difference = $closingBalance !== null ? round((float) ($closingBalance - $expectedCash), 2) : null;
            if ($difference !== null && abs($difference) < 0.01) {
                $difference = 0.0;
            }

            return [
                'id' => $session->id,
                'user_id' => $session->user_id,
                'user_name' => $session->user?->name ?? 'Kasir',
                'user' => $session->user,
                'status' => $session->status,
                'opened_at' => $session->opened_at ? $session->opened_at->toIso8601String() : null,
                'closed_at' => $session->closed_at ? $session->closed_at->toIso8601String() : null,
                'opening_balance' => (float) $session->opening_balance,
                'closing_balance' => $closingBalance,
                'total_sales' => $totalSales,
                'total_transactions' => $totalTransactions,
                'total_cash_sales' => $totalCashSales,
                'total_non_cash_sales' => $totalNonCashSales,
                'total_expenses' => $totalExpenses,
                'total_returns' => $totalReturns,
                'expected_cash' => $expectedCash,
                'difference' => $difference,
            ];
        });

        $activeCount = CashierSession::where('store_id', $storeId)
            ->where('status', 'open')
            ->count();

        return response()->json(array_merge($sessions->toArray(), [
            'active_count' => $activeCount,
        ]));
    }
    /**
     * @OA\Post(
     * path="/api/v1/cashier-sessions/open",
     * summary="Open a new cashier session",
     * tags={"Cashier Sessions"},
     * security={{"bearerAuth":{}}},
     * @OA\RequestBody(
     * required=true,
     * @OA\JsonContent(required={"opening_balance"}, @OA\Property(property="opening_balance", type="number", example=500000))
     * ),
     * @OA\Response(
     * response=201,
     * description="Session opened successfully",
     * @OA\JsonContent(type="object", @OA\Property(property="data", ref="#/components/schemas/CashierSession"))
     * ),
     * @OA\Response(response=409, description="Session already active")
     * )
     */
    public function availableCash(Request $request)
    {
        $storeId = $this->requireStoreId($request);
        $canViewCashBalance = (bool) $request->user()?->hasAnyRole(['Superadmin', 'Developer']);

        $cashAccount = Account::withoutGlobalScopes()
            ->where('store_id', $storeId)
            ->where('code', '1101')
            ->first();

        $cashBalance = $cashAccount ? round((float) $cashAccount->balance, 2) : 0.0;

        $openSessions = CashierSession::withoutGlobalScopes()
            ->where('store_id', $storeId)
            ->where('status', 'open')
            ->get(['id', 'opening_balance']);

        $openSessionsOpeningTotal = round((float) $openSessions->sum('opening_balance'), 2);
        $maxOpeningBalance = round(max(0.0, $cashBalance - $openSessionsOpeningTotal), 2);

        if (!$canViewCashBalance) {
            return response()->json([
                'can_view_cash_balance' => false,
                'has_available_cash' => $maxOpeningBalance > 0,
            ]);
        }

        return response()->json([
            'can_view_cash_balance' => true,
            'has_available_cash' => $maxOpeningBalance > 0,
            'cash_1101_balance' => $cashBalance,
            'open_sessions_count' => $openSessions->count(),
            'open_sessions_opening_total' => $openSessionsOpeningTotal,
            'max_opening_balance' => $maxOpeningBalance,
        ]);
    }

    public function open(OpenCashierSessionRequest $request)
    {
        $storeId = $this->requireStoreId($request);
        $openingBalance = round((float) $request->validated('opening_balance'), 2);

        $session = DB::transaction(function () use ($request, $storeId, $openingBalance) {
            // Kunci baris user terlebih dahulu untuk mencegah race condition (double-click buka sesi)
            User::where('id', $request->user()->id)->lockForUpdate()->firstOrFail();

            // Kunci seluruh sesi kasir aktif toko (urutan lock: User -> CashierSession -> Account, bebas deadlock AB-BA)
            $openStoreSessions = CashierSession::withoutGlobalScopes()
                ->where('store_id', $storeId)
                ->where('status', 'open')
                ->orderBy('id')
                ->lockForUpdate()
                ->get(['id', 'user_id', 'opening_balance']);

            if ($openStoreSessions->contains('user_id', $request->user()->id)) {
                abort(409, 'Anda sudah memiliki sesi yang aktif.');
            }

            // Validasi ketat anti-minus: Saldo Awal laci (> 0) tidak boleh melebihi sisa saldo Kas Fisik (1101) yang belum terpakai shift lain
            if ($openingBalance > 0) {
                $cashAccount = Account::withoutGlobalScopes()
                    ->where('store_id', $storeId)
                    ->where('code', '1101')
                    ->lockForUpdate()
                    ->first();

                $cashBalance = $cashAccount ? round((float) $cashAccount->balance, 2) : 0.0;
                $allocatedOpenSum = round((float) $openStoreSessions->sum('opening_balance'), 2);
                $maxAllowedOpening = round(max(0.0, $cashBalance - $allocatedOpenSum), 2);

                if ($openingBalance > ($maxAllowedOpening + 0.001)) {
                    $canViewCashBalance = (bool) $request->user()?->hasAnyRole(['Superadmin', 'Developer']);
                    if ($canViewCashBalance) {
                        $maxFmt = number_format($maxAllowedOpening, 0, ',', '.');
                        $message = "Saldo awal laci melebihi saldo Kas Fisik (1101) yang tersedia (Maksimal: Rp {$maxFmt}). Isi Rp 0 jika tidak ada uang kembalian di laci, atau lakukan Suntik Modal ke Kas 1101 terlebih dahulu.";
                    } else {
                        $message = 'Saldo awal laci melebihi kas tunai yang tersedia di toko. Isi Rp 0 jika tanpa uang kembalian, atau hubungi Admin toko.';
                    }

                    throw ValidationException::withMessages([
                        'opening_balance' => $message,
                    ]);
                }
            }

            // Buat sesi baru
            return CashierSession::create([
                'user_id' => $request->user()->id,
                'opening_balance' => $openingBalance,
                'opened_at' => now(),
                'status' => 'open',
            ]);
        });

        StoreBroadcaster::dispatch(
            $session->store_id,
            StoreBroadcaster::EVENT_SESSION_UPDATED,
            'cashier_sessions',
            'opened',
            $session->id
        );

        return (new CashierSessionResource($session))
            ->response()
            ->setStatusCode(Response::HTTP_CREATED);
    }

    public function current(Request $request)
    {
        $this->requireStoreId($request);

        $session = CashierSession::where('user_id', $request->user()->id)
            ->where('status', 'open')
            ->first();

        if (!$session) {
            return response()->json(['message' => 'Tidak ada sesi aktif.'], 404);
        }

        $sales = $session->sales()->whereIn('payment_status', ['paid', 'completed'])->with('paymentMethod')->get();
        $totalSales = (float) $sales->sum(fn ($sale) => max(0.0, (float) $sale->final_amount - (float) ($sale->gateway_refunded_amount ?? 0)));
        
        $totalCashSales = (float) $sales->filter(function ($sale) {
            return $sale->paymentMethod?->isCash() ?? false;
        })->sum(fn ($sale) => max(0.0, (float) $sale->final_amount - (float) ($sale->gateway_refunded_amount ?? 0)));
        
        $totalNonCashSales = $totalSales - $totalCashSales;
        
        // Fix: Hanya kurangi expected cash dengan pengeluaran yang menggunakan Uang Kas (1101)
        $totalExpenses = $session->expenses()->whereHas('account', function($q) {
            $q->where('code', '1101');
        })->sum('amount');
        
        // Fix: Kurangi uang laci HANYA jika retur penjualan tunai menjadi tanggung jawab sesi ini
        $totalReturns = $this->calculateSessionCashReturns($session, $session->closed_at);
        
        $expectedCash = $session->opening_balance + $totalCashSales - $totalExpenses - $totalReturns;

        return response()->json([
            'data' => [
                'id' => $session->id,
                'opening_balance' => (float) $session->opening_balance,
                'total_sales' => (float) $totalSales,
                'total_cash_sales' => (float) $totalCashSales,
                'total_non_cash_sales' => (float) $totalNonCashSales,
                'total_expenses' => (float) $totalExpenses,
                'total_returns' => (float) $totalReturns,
                'expected_cash' => (float) $expectedCash,
                'opened_at' => $session->opened_at->toDateTimeString()
            ]
        ]);
    }
    
    /**
     * @OA\Post(
     * path="/api/v1/cashier-sessions/close",
     * summary="Close the active cashier session",
     * tags={"Cashier Sessions"},
     * security={{"bearerAuth":{}}},
     * @OA\RequestBody(
     * required=true,
     * @OA\JsonContent(required={"closing_balance"}, @OA\Property(property="closing_balance", type="number", example=1500000))
     * ),
     * @OA\Response(
     * response=200,
     * description="Session closed successfully",
     * @OA\JsonContent(
     * type="object",
     * @OA\Property(property="message", type="string"),
     * @OA\Property(property="data", ref="#/components/schemas/CashierSessionSummary")
     * )
     * ),
     * @OA\Response(response=404, description="No active session found")
     * )
     */
    public function close(CloseCashierSessionRequest $request)
    {
        $this->requireStoreId($request);

        $user = $request->user();
        $session = CashierSession::where('user_id', $user->id)
            ->where('status', 'open')
            ->first();

        if (!$session) {
            return response()->json(['message' => 'Tidak ada sesi aktif yang ditemukan.'], 404);
        }

        $closingBalance = (float) $request->validated('closing_balance');

        $result = DB::transaction(function () use ($session, $closingBalance) {
            // Kunci baris sesi dan verifikasi ulang status open untuk mencegah double-click / jurnal selisih ganda
            $lockedSession = CashierSession::lockForUpdate()->find($session->id);

            if (!$lockedSession || $lockedSession->status !== 'open') {
                return ['already_closed' => true];
            }

            $closedAt = now();

            // Hitung total dengan pemisahan cash dan non-cash (dikurangi refund gateway parsial)
            $sales = $lockedSession->sales()->whereIn('payment_status', ['paid', 'completed'])->with('paymentMethod')->get();
            $totalSales = (float) $sales->sum(fn ($sale) => max(0.0, (float) $sale->final_amount - (float) ($sale->gateway_refunded_amount ?? 0)));

            $totalCashSales = (float) $sales->filter(function ($sale) {
                return $sale->paymentMethod?->isCash() ?? false;
            })->sum(fn ($sale) => max(0.0, (float) $sale->final_amount - (float) ($sale->gateway_refunded_amount ?? 0)));

            // Hanya kurangi dengan pengeluaran yang menggunakan Uang Kas (1101)
            $totalExpenses = (float) $lockedSession->expenses()->whereHas('account', function ($q) {
                $q->where('code', '1101');
            })->sum('amount');

            // Hanya kurangi dengan total retur dari transaksi tunai (cash) yang menjadi tanggung jawab sesi ini
            $totalReturns = $this->calculateSessionCashReturns($lockedSession, $closedAt);

            $expectedCash = (float) ($lockedSession->opening_balance + $totalCashSales - $totalExpenses - $totalReturns);
            $difference = round($closingBalance - $expectedCash, 2);
            if (abs($difference) < 0.01) {
                $difference = 0.0;
            }

            // Update sesi
            $lockedSession->update([
                'closing_balance' => $closingBalance,
                'closed_at' => $closedAt,
                'status' => 'closed',
            ]);

            if (abs($difference) >= 0.01) {
                $storeId = $lockedSession->store_id;
                $cashierName = trim((string) ($request->user()?->name ?: $lockedSession->user?->name ?: 'Kasir'));
                $expectedFmt = number_format($expectedCash, 0, ',', '.');
                $actualFmt = number_format($closingBalance, 0, ',', '.');
                $cashAccount = \App\Models\Account::withoutGlobalScopes()
                    ->where('store_id', $storeId)
                    ->where('code', '1101')
                    ->lockForUpdate()
                    ->firstOrFail();
                if ($difference < 0) {
                    $expenseAccount = \App\Models\Account::withoutGlobalScopes()->where('store_id', $storeId)->where('code', '5102')->firstOrFail();
                    $amount = abs($difference);
                    $shortageDesc = mb_substr(
                        "Tutup Sesi Kasir #{$lockedSession->id} ({$cashierName}) — Selisih Kurang Laci (Ekspektasi Rp {$expectedFmt}, Fisik Rp {$actualFmt})",
                        0,
                        255
                    );
                    \App\Models\JournalEntry::create([
                        'store_id' => $storeId,
                        'account_id' => $expenseAccount->id,
                        'date' => now(),
                        'debit' => $amount,
                        'credit' => 0,
                        'description' => $shortageDesc,
                        'journalable_id' => $lockedSession->id,
                        'journalable_type' => \App\Models\CashierSession::class,
                    ]);
                    \App\Models\JournalEntry::create([
                        'store_id' => $storeId,
                        'account_id' => $cashAccount->id,
                        'date' => now(),
                        'debit' => 0,
                        'credit' => $amount,
                        'description' => $shortageDesc,
                        'journalable_id' => $lockedSession->id,
                        'journalable_type' => \App\Models\CashierSession::class,
                    ]);
                } else {
                    $incomeAccount = \App\Models\Account::withoutGlobalScopes()->where('store_id', $storeId)->where('code', '4102')->firstOrFail();
                    $amount = $difference;
                    $surplusDesc = mb_substr(
                        "Tutup Sesi Kasir #{$lockedSession->id} ({$cashierName}) — Selisih Lebih Laci (Ekspektasi Rp {$expectedFmt}, Fisik Rp {$actualFmt})",
                        0,
                        255
                    );
                    \App\Models\JournalEntry::create([
                        'store_id' => $storeId,
                        'account_id' => $cashAccount->id,
                        'date' => now(),
                        'debit' => $amount,
                        'credit' => 0,
                        'description' => $surplusDesc,
                        'journalable_id' => $lockedSession->id,
                        'journalable_type' => \App\Models\CashierSession::class,
                    ]);
                    \App\Models\JournalEntry::create([
                        'store_id' => $storeId,
                        'account_id' => $incomeAccount->id,
                        'date' => now(),
                        'debit' => 0,
                        'credit' => $amount,
                        'description' => $surplusDesc,
                        'journalable_id' => $lockedSession->id,
                        'journalable_type' => \App\Models\CashierSession::class,
                    ]);
                }
            }

            return [
                'already_closed' => false,
                'session' => $lockedSession->fresh(),
                'total_sales' => $totalSales,
                'total_cash_sales' => $totalCashSales,
                'total_expenses' => $totalExpenses,
                'total_returns' => $totalReturns,
                'expected_cash' => $expectedCash,
                'difference' => $difference,
            ];
        });

        if (!empty($result['already_closed'])) {
            return response()->json(['message' => 'Sesi kasir ini sudah ditutup sebelumnya.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $closedSession = $result['session'];
        $totalSales = $result['total_sales'];
        $totalCashSales = $result['total_cash_sales'];
        $totalExpenses = $result['total_expenses'];
        $totalReturns = $result['total_returns'];
        $expectedCash = $result['expected_cash'];
        $difference = $result['difference'];

        $sessionEvents = [
            [StoreBroadcaster::EVENT_SESSION_UPDATED, 'cashier_sessions', 'closed', $closedSession->id],
        ];
        if (abs($difference) >= 0.01) {
            $sessionEvents[] = [StoreBroadcaster::EVENT_FINANCE_UPDATED, 'cashier_sessions', 'closed', $closedSession->id];
        }
        StoreBroadcaster::dispatchMany($closedSession->store_id, $sessionEvents);

        // Kembalikan rekapitulasi
        return response()->json([
            'message' => 'Sesi berhasil ditutup.',
            'data' => [
                'opening_balance' => (float) $closedSession->opening_balance,
                'total_sales' => (float) $totalSales,
                'total_cash_sales' => (float) $totalCashSales,
                'total_non_cash_sales' => (float) ($totalSales - $totalCashSales),
                'total_expenses' => (float) $totalExpenses,
                'total_returns' => (float) $totalReturns,
                'expected_balance_in_cashier' => (float) $expectedCash,
                'actual_balance_in_cashier' => (float) $closedSession->closing_balance,
                'difference' => (float) $difference,
                'opened_at' => $closedSession->opened_at->toDateTimeString(),
                'closed_at' => $closedSession->closed_at->toDateTimeString(),
            ]
        ]);
    }
}
