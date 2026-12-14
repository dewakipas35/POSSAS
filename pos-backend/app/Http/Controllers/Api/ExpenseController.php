<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreExpenseRequest;
use App\Models\Account;
use App\Models\CashierSession;
use App\Models\Expense;
use App\Models\JournalEntry;
use App\Support\CashDrawerGuard;
use App\Support\StoreBroadcaster;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

class ExpenseController extends Controller
{
    public function index(Request $request)
    {
        $storeId = $request->user()?->store_id;
        if (empty($storeId)) {
            abort(403, 'Endpoint pencatatan pengeluaran hanya tersedia untuk akun toko.');
        }

        $validated = $request->validate([
            'start_date' => 'nullable|date',
            'end_date' => array_values(array_filter([
                'nullable',
                'date',
                $request->filled('start_date') ? 'after_or_equal:start_date' : null,
            ])),
            'category_id' => 'nullable|integer',
            'expense_category_id' => 'nullable|integer',
            'search' => 'nullable|string|max:100',
            'per_page' => 'nullable|integer|min:1|max:100',
        ]);

        $query = Expense::with(['expenseCategory', 'user', 'account'])->latest();

        if (!empty($validated['start_date'])) {
            $query->whereDate('created_at', '>=', Carbon::parse($validated['start_date'])->toDateString());
        }

        if (!empty($validated['end_date'])) {
            $query->whereDate('created_at', '<=', Carbon::parse($validated['end_date'])->toDateString());
        }

        $categoryId = $validated['category_id'] ?? $validated['expense_category_id'] ?? null;
        if ($categoryId !== null) {
            $query->where('expense_category_id', (int) $categoryId);
        }

        if (isset($validated['search']) && trim($validated['search']) !== '') {
            $search = trim($validated['search']);
            $query->where(function ($q) use ($search) {
                $q->where('description', 'like', "%{$search}%")
                  ->orWhereHas('expenseCategory', fn($c) => $c->where('name', 'like', "%{$search}%"))
                  ->orWhereHas('account', fn($a) => $a->where('name', 'like', "%{$search}%"));
            });
        }

        if (!empty($validated['per_page'])) {
            return \App\Http\Resources\ExpenseResource::collection($query->paginate((int) $validated['per_page']));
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
            // Kunci sesi kasir aktif milik user terlebih dahulu (sebelum mengunci Account) agar urutan lock konsisten
            // dengan CashierSessionController::close() (CashierSession -> Account), mencegah deadlock AB-BA.
            $activeSession = CashierSession::where('store_id', $storeId)
                ->where('user_id', $user->id)
                ->where('status', 'open')
                ->lockForUpdate()
                ->first();

            if ($user->hasRole('Kasir') && !$activeSession) {
                abort(403, 'Anda belum membuka sesi kasir.');
            }

            // Jika Admin (tanpa sesi kasir milik sendiri) mencoba mencatat pengeluaran dari Kas Fisik (1101)
            // sementara masih ada sesi kasir aktif milik kasir lain, blokir agar tidak terjadi selisih & dobel potong laci.
            if (!$user->hasRole('Kasir') && !$activeSession) {
                $targetAccountCode = Account::withoutGlobalScopes()
                    ->where('store_id', $storeId)
                    ->where('id', $validated['account_id'])
                    ->value('code');

                if ($targetAccountCode === '1101') {
                    CashDrawerGuard::ensureNoOpenSessionForCashOutflow(
                        (int) $storeId,
                        'pencatatan pengeluaran dari Kas Fisik (1101) melalui menu Admin',
                        'account_id'
                    );
                }
            }

            // Kunci akun sumber dana milik toko aktif di dalam transaksi untuk mencegah race condition saldo negatif
            $fundSourceAccount = Account::withoutGlobalScopes()
                ->where('store_id', $storeId)
                ->lockForUpdate()
                ->findOrFail($validated['account_id']);

            $cashierSessionId = null;
            if ($user->hasRole('Kasir')) {
                $cashierSessionId = $activeSession->id;
            } elseif ($fundSourceAccount->code === '1101' && $activeSession) {
                // Superadmin yang membuka shift sendiri dan memakai Kas Tunai (1101) wajib menautkan pengeluaran ke shift-nya
                // agar penutupan shift tidak mengalami double-deduction ke 1101 & 5102.
                $cashierSessionId = $activeSession->id;
            }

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

    public function destroy(Request $request, Expense $expense)
    {
        $userStoreId = $request->user()?->store_id;
        if (empty($userStoreId)) {
            abort(403, 'Endpoint pencatatan pengeluaran hanya tersedia untuk akun toko.');
        }

        if ((int) $expense->store_id !== (int) $userStoreId) {
            abort(404, 'Data pengeluaran tidak ditemukan.');
        }

        $storeId = $expense->store_id;
        $expenseId = $expense->id;
        $sessionId = $expense->cashier_session_id;
        $blockedClosedSession = false;

        DB::transaction(function () use ($expense, $storeId, &$sessionId, &$blockedClosedSession) {
            $lockedExpense = Expense::withoutGlobalScopes()
                ->where('store_id', $storeId)
                ->lockForUpdate()
                ->find($expense->id);

            if (!$lockedExpense) {
                return;
            }

            $sessionId = $lockedExpense->cashier_session_id;

            if ($sessionId) {
                $session = CashierSession::withoutGlobalScopes()
                    ->where('store_id', $storeId)
                    ->lockForUpdate()
                    ->find($sessionId);
                if ($session && $session->status === 'closed') {
                    $blockedClosedSession = true;
                    return;
                }
            }

            // Delete associated JournalEntries (scoped by store_id)
            JournalEntry::withoutGlobalScopes()
                ->where('store_id', $lockedExpense->store_id)
                ->where('journalable_id', $lockedExpense->id)
                ->where('journalable_type', Expense::class)
                ->delete();
            $lockedExpense->delete();
        });

        if ($blockedClosedSession) {
            return response()->json([
                'message' => 'Pengeluaran ini tercatat pada sesi kasir yang sudah ditutup dan tidak dapat dihapus untuk menjaga integritas rekonsiliasi kasir.'
            ], 422);
        }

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
