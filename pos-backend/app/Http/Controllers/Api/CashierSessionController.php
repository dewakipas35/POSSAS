<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\OpenCashierSessionRequest;
use App\Http\Resources\CashierSessionResource;
use App\Models\CashierSession;
use App\Models\Expense;
use App\Models\Sale;
use App\Models\SaleReturn;
use App\Support\StoreBroadcaster;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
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
    public function index(Request $request)
    {
        $query = CashierSession::with(['user:id,name,email'])->latest('opened_at');

        if ($request->filled('status')) {
            $query->where('status', $request->status);
        }

        if ($request->filled('user_id')) {
            $query->where('user_id', $request->user_id);
        }

        if ($request->filled('start_date') && $request->filled('end_date')) {
            $query->whereBetween('opened_at', [
                $request->start_date . ' 00:00:00',
                $request->end_date . ' 23:59:59'
            ]);
        }

        $sessions = $query->paginate($request->input('per_page', 15));

        $collection = $sessions->getCollection();
        $sessionIds = $collection->pluck('id')->all();
        $userIds = $collection->pluck('user_id')->unique()->values()->all();

        // Batch-load sales (hanya paid/completed), expenses (Kas 1101), dan sale returns untuk seluruh sesi halaman ini
        $salesBySession = empty($sessionIds)
            ? collect()
            : Sale::whereIn('cashier_session_id', $sessionIds)
                ->whereIn('payment_status', ['paid', 'completed'])
                ->with('paymentMethod:id,name,type')
                ->get(['id', 'cashier_session_id', 'payment_method_id', 'final_amount'])
                ->groupBy('cashier_session_id');

        $expensesBySession = empty($sessionIds)
            ? collect()
            : Expense::whereIn('cashier_session_id', $sessionIds)
                ->whereHas('account', fn($q) => $q->where('code', '1101'))
                ->selectRaw('cashier_session_id, COALESCE(SUM(amount), 0) as total_amount')
                ->groupBy('cashier_session_id')
                ->pluck('total_amount', 'cashier_session_id');

        $minOpenedAt = $collection->min('opened_at');
        $returnsByUser = (empty($userIds) || !$minOpenedAt)
            ? collect()
            : SaleReturn::whereIn('user_id', $userIds)
                ->where('created_at', '>=', $minOpenedAt)
                ->get(['id', 'user_id', 'total_refund_amount', 'created_at'])
                ->groupBy('user_id');

        $collection->transform(function ($session) use ($salesBySession, $expensesBySession, $returnsByUser) {
            $sales = $salesBySession->get($session->id, collect());
            $totalSales = (float) $sales->sum('final_amount');
            $totalTransactions = $sales->count();
            
            $totalCashSales = (float) $sales->filter(function($sale) {
                $type = $sale->paymentMethod->type ?? '';
                $name = strtolower($sale->paymentMethod->name ?? '');
                return $type === 'cash' || str_contains($name, 'cash') || str_contains($name, 'tunai');
            })->sum('final_amount');
            
            $totalNonCashSales = (float) ($totalSales - $totalCashSales);
            
            $totalExpenses = (float) ($expensesBySession->get($session->id, 0));
            
            $totalReturns = (float) $returnsByUser->get($session->user_id, collect())
                ->filter(function ($ret) use ($session) {
                    if ($session->opened_at && $ret->created_at < $session->opened_at) {
                        return false;
                    }
                    if ($session->closed_at && $ret->created_at > $session->closed_at) {
                        return false;
                    }
                    return true;
                })
                ->sum('total_refund_amount');
            
            $expectedCash = (float) ($session->opening_balance + $totalCashSales - $totalExpenses - $totalReturns);
            $closingBalance = $session->closing_balance !== null ? (float) $session->closing_balance : null;
            $difference = $closingBalance !== null ? (float) ($closingBalance - $expectedCash) : null;

            return [
                'id' => $session->id,
                'user_id' => $session->user_id,
                'user_name' => $session->user->name ?? 'Kasir',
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

        return response()->json($sessions);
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
    public function open(OpenCashierSessionRequest $request)
    {
        $session = \Illuminate\Support\Facades\DB::transaction(function () use ($request) {
            // Kunci baris user untuk mencegah race condition (double-click buka sesi)
            $existingSession = CashierSession::where('user_id', $request->user()->id)
                ->where('status', 'open')
                ->lockForUpdate()
                ->first();

            if ($existingSession) {
                abort(409, 'Anda sudah memiliki sesi yang aktif.');
            }

            // Buat sesi baru
            return CashierSession::create([
                'user_id' => $request->user()->id,
                'opening_balance' => $request->validated('opening_balance'),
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
        $session = CashierSession::where('user_id', $request->user()->id)
            ->where('status', 'open')
            ->first();

        if (!$session) {
            return response()->json(['message' => 'Tidak ada sesi aktif.'], 404);
        }

        $sales = $session->sales()->whereIn('payment_status', ['paid', 'completed'])->with('paymentMethod')->get();
        $totalSales = $sales->sum('final_amount');
        
        $totalCashSales = $sales->filter(function($sale) {
            $type = $sale->paymentMethod->type ?? '';
            $name = strtolower($sale->paymentMethod->name ?? '');
            return $type === 'cash' || str_contains($name, 'cash') || str_contains($name, 'tunai');
        })->sum('final_amount');
        
        $totalNonCashSales = $totalSales - $totalCashSales;
        
        // Fix: Hanya kurangi expected cash dengan pengeluaran yang menggunakan Uang Kas (1101)
        $totalExpenses = $session->expenses()->whereHas('account', function($q) {
            $q->where('code', '1101');
        })->sum('amount');
        
        // Fix: Kurangi uang laci jika kasir memberikan Refund/Retur tunai ke pelanggan selama sesi ini
        $totalReturns = \App\Models\SaleReturn::where('user_id', $session->user_id)
            ->where('created_at', '>=', $session->opened_at)
            ->where(function($query) use ($session) {
                if ($session->closed_at) {
                    $query->where('created_at', '<=', $session->closed_at);
                }
            })
            ->sum('total_refund_amount');
        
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
        $user = $request->user();
        $session = CashierSession::where('user_id', $user->id)
            ->where('status', 'open')
            ->first();

        if (!$session) {
            return response()->json(['message' => 'Tidak ada sesi aktif yang ditemukan.'], 404);
        }

        // Hitung total dengan pemisahan cash dan non-cash
        $sales = $session->sales()->whereIn('payment_status', ['paid', 'completed'])->with('paymentMethod')->get();
        $totalSales = $sales->sum('final_amount');
        
        $totalCashSales = $sales->filter(function($sale) {
            $type = $sale->paymentMethod->type ?? '';
            $name = strtolower($sale->paymentMethod->name ?? '');
            return $type === 'cash' || str_contains($name, 'cash') || str_contains($name, 'tunai');
        })->sum('final_amount');
        
        // Hanya kurangi dengan pengeluaran yang menggunakan Uang Kas (1101)
        $totalExpenses = $session->expenses()->whereHas('account', function($q) {
            $q->where('code', '1101');
        })->sum('amount');
        
        // Kurangi dengan total retur yang menggunakan kas
        $totalReturns = \App\Models\SaleReturn::where('user_id', $session->user_id)
            ->where('created_at', '>=', $session->opened_at)
            ->where(function($query) use ($session) {
                if ($session->closed_at) {
                    $query->where('created_at', '<=', $session->closed_at);
                }
            })
            ->sum('total_refund_amount');

        $expectedCash = $session->opening_balance + $totalCashSales - $totalExpenses - $totalReturns;

        $difference = $request->validated('closing_balance') - $expectedCash;

        \Illuminate\Support\Facades\DB::transaction(function () use ($session, $request, $expectedCash, $difference) {
            // Update sesi
            $session->update([
                'closing_balance' => $request->validated('closing_balance'),
                'closed_at' => now(),
                'status' => 'closed',
            ]);

            if ($difference != 0) {
                $storeId = $session->store_id;
                $cashAccount = \App\Models\Account::withoutGlobalScopes()->where('store_id', $storeId)->where('code', '1101')->firstOrFail();
                if ($difference < 0) {
                    $expenseAccount = \App\Models\Account::withoutGlobalScopes()->where('store_id', $storeId)->where('code', '5102')->firstOrFail();
                    $amount = abs($difference);
                    \App\Models\JournalEntry::create([
                        'store_id' => $storeId,
                        'account_id' => $expenseAccount->id,
                        'date' => now(),
                        'debit' => $amount,
                        'credit' => 0,
                        'description' => "Selisih Kurang Kasir Sesi #{$session->id}",
                        'journalable_id' => $session->id,
                        'journalable_type' => \App\Models\CashierSession::class,
                    ]);
                    \App\Models\JournalEntry::create([
                        'store_id' => $storeId,
                        'account_id' => $cashAccount->id,
                        'date' => now(),
                        'debit' => 0,
                        'credit' => $amount,
                        'description' => "Selisih Kurang Kasir Sesi #{$session->id}",
                        'journalable_id' => $session->id,
                        'journalable_type' => \App\Models\CashierSession::class,
                    ]);
                } else {
                    $incomeAccount = \App\Models\Account::withoutGlobalScopes()->where('store_id', $storeId)->where('code', '4102')->firstOrFail();
                    $amount = $difference;
                    \App\Models\JournalEntry::create([
                        'store_id' => $storeId,
                        'account_id' => $cashAccount->id,
                        'date' => now(),
                        'debit' => $amount,
                        'credit' => 0,
                        'description' => "Selisih Lebih Kasir Sesi #{$session->id}",
                        'journalable_id' => $session->id,
                        'journalable_type' => \App\Models\CashierSession::class,
                    ]);
                    \App\Models\JournalEntry::create([
                        'store_id' => $storeId,
                        'account_id' => $incomeAccount->id,
                        'date' => now(),
                        'debit' => 0,
                        'credit' => $amount,
                        'description' => "Selisih Lebih Kasir Sesi #{$session->id}",
                        'journalable_id' => $session->id,
                        'journalable_type' => \App\Models\CashierSession::class,
                    ]);
                }
            }
        });

        $sessionEvents = [
            [StoreBroadcaster::EVENT_SESSION_UPDATED, 'cashier_sessions', 'closed', $session->id],
        ];
        if ($difference != 0) {
            $sessionEvents[] = [StoreBroadcaster::EVENT_FINANCE_UPDATED, 'cashier_sessions', 'closed', $session->id];
        }
        StoreBroadcaster::dispatchMany($session->store_id, $sessionEvents);

        // Kembalikan rekapitulasi
        return response()->json([
            'message' => 'Sesi berhasil ditutup.',
            'data' => [
                'opening_balance' => (float) $session->opening_balance,
                'total_sales' => (float) $totalSales,
                'total_cash_sales' => (float) $totalCashSales,
                'total_non_cash_sales' => (float) ($totalSales - $totalCashSales),
                'total_expenses' => (float) $totalExpenses,
                'total_returns' => (float) $totalReturns,
                'expected_balance_in_cashier' => (float) $expectedCash,
                'actual_balance_in_cashier' => (float) $session->closing_balance,
                'difference' => (float) $session->closing_balance - $expectedCash,
                'opened_at' => $session->opened_at->toDateTimeString(),
                'closed_at' => $session->closed_at->toDateTimeString(),
            ]
        ]);
    }
}
