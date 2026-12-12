<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreExpenseRequest;
use App\Models\Account;
use App\Models\CashierSession;
use App\Models\Expense;
use App\Models\JournalEntry;
use App\Support\StoreBroadcaster;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;

class ExpenseController extends Controller
{
    public function index(Request $request)
    {
        $query = Expense::with(['expenseCategory', 'user', 'account'])->latest();

        if ($request->filled('start_date')) {
            $query->whereDate('created_at', '>=', $request->start_date);
        }

        if ($request->filled('end_date')) {
            $query->whereDate('created_at', '<=', $request->end_date);
        }

        if ($request->filled('category_id') || $request->filled('expense_category_id')) {
            $categoryId = $request->input('category_id') ?? $request->input('expense_category_id');
            $query->where('expense_category_id', $categoryId);
        }

        if ($request->filled('search')) {
            $search = $request->input('search');
            $query->where(function ($q) use ($search) {
                $q->where('description', 'like', "%{$search}%")
                  ->orWhereHas('expenseCategory', fn($c) => $c->where('name', 'like', "%{$search}%"))
                  ->orWhereHas('account', fn($a) => $a->where('name', 'like', "%{$search}%"));
            });
        }

        return \App\Http\Resources\ExpenseResource::collection($query->get());
    }

    public function store(StoreExpenseRequest $request)
    {
        $user = $request->user();
        $storeId = $user?->store_id;
        if (empty($storeId)) {
            abort(403, 'Endpoint pencatatan pengeluaran hanya tersedia untuk akun toko.');
        }

        $validated = $request->validated();

        $expense = DB::transaction(function () use ($validated, $user, $storeId) {
            $cashierSessionId = null;
            if ($user->hasRole('Kasir')) {
                // Kunci sesi kasir aktif di dalam transaksi untuk mencegah race condition penutupan shift
                $activeSession = CashierSession::where('store_id', $storeId)
                    ->where('user_id', $user->id)
                    ->where('status', 'open')
                    ->lockForUpdate()
                    ->first();
                if (!$activeSession) {
                    abort(403, 'Anda belum membuka sesi kasir.');
                }
                $cashierSessionId = $activeSession->id;
            }

            // Kunci akun sumber dana milik toko aktif di dalam transaksi untuk mencegah race condition saldo negatif
            $fundSourceAccount = Account::withoutGlobalScopes()
                ->where('store_id', $storeId)
                ->lockForUpdate()
                ->findOrFail($validated['account_id']);

            // Validasi tipe akun sumber dana (whitelist akun kas/bank/e-wallet yang likuid)
            if (!$fundSourceAccount->isLiquidCashOrBank()) {
                abort(422, "Akun '{$fundSourceAccount->name}' bukan akun kas atau bank yang valid untuk pembayaran pengeluaran.");
            }

            // Validasi saldo
            if ($fundSourceAccount->balance < $validated['amount']) {
                abort(400, "Saldo akun '{$fundSourceAccount->name}' tidak mencukupi untuk mencatat pengeluaran sebesar Rp " . number_format($validated['amount'], 0, ',', '.'));
            }

            $expense = Expense::create([
                'store_id'    => $storeId,
                'user_id'     => $user->id,
                'description' => $validated['description'],
                'amount'      => $validated['amount'],
                'expense_category_id' => $validated['expense_category_id'],
                'account_id'  => $validated['account_id'],
                'cashier_session_id' => $cashierSessionId,
            ]);

            $expenseAccount = Account::withoutGlobalScopes()
                ->where('store_id', $storeId)
                ->where('code', '5102')
                ->firstOrFail(); // Biaya Operasional

            JournalEntry::create([
                'store_id' => $storeId,
                'account_id' => $expenseAccount->id,
                'date' => now(),
                'debit' => $validated['amount'],
                'credit' => 0,
                'description' => $validated['description'],
                'journalable_id' => $expense->id,
                'journalable_type' => Expense::class
            ]);

            JournalEntry::create([
                'store_id' => $storeId,
                'account_id' => $fundSourceAccount->id,
                'date' => now(),
                'debit' => 0,
                'credit' => $validated['amount'],
                'description' => $validated['description'],
                'journalable_id' => $expense->id,
                'journalable_type' => Expense::class
            ]);

            return $expense;
        });

        $expenseEvents = [
            [StoreBroadcaster::EVENT_FINANCE_UPDATED, 'expenses', 'created', $expense->id],
        ];
        if ($expense->cashier_session_id) {
            $expenseEvents[] = [StoreBroadcaster::EVENT_SESSION_UPDATED, 'cashier_sessions', 'expense_created', $expense->cashier_session_id];
        }
        StoreBroadcaster::dispatchMany($expense->store_id, $expenseEvents);

        return response()->json(new \App\Http\Resources\ExpenseResource($expense->load(['expenseCategory', 'user', 'account'])), Response::HTTP_CREATED);
    }

    public function destroy(Expense $expense)
    {
        if ($expense->cashier_session_id) {
            $session = CashierSession::find($expense->cashier_session_id);
            if ($session && $session->status === 'closed') {
                return response()->json([
                    'message' => 'Pengeluaran ini tercatat pada sesi kasir yang sudah ditutup dan tidak dapat dihapus untuk menjaga integritas rekonsiliasi kasir.'
                ], 422);
            }
        }

        $storeId = $expense->store_id;
        $expenseId = $expense->id;
        $sessionId = $expense->cashier_session_id;

        DB::transaction(function () use ($expense) {
            // Delete associated JournalEntries
            JournalEntry::where('journalable_id', $expense->id)
                ->where('journalable_type', Expense::class)
                ->delete();
            $expense->delete();
        });

        $deleteEvents = [
            [StoreBroadcaster::EVENT_FINANCE_UPDATED, 'expenses', 'deleted', $expenseId],
        ];
        if ($sessionId) {
            $deleteEvents[] = [StoreBroadcaster::EVENT_SESSION_UPDATED, 'cashier_sessions', 'expense_deleted', $sessionId];
        }
        StoreBroadcaster::dispatchMany($storeId, $deleteEvents);

        return response()->noContent();
    }
}
