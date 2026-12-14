<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreCapitalDepositRequest;
use App\Http\Resources\CapitalDepositResource;
use App\Models\Account;
use App\Models\CapitalDeposit;
use App\Models\JournalEntry;
use App\Support\CashDrawerGuard;
use App\Support\StoreBroadcaster;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;

class CapitalDepositController extends Controller
{
    public function index(Request $request)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint modal & mutasi kas hanya tersedia untuk akun toko.');
        }

        $deposits = CapitalDeposit::with(['user', 'account'])->latest()->get();
        return CapitalDepositResource::collection($deposits);
    }

    public function store(StoreCapitalDepositRequest $request)
    {
        $storeId = $request->user()?->store_id;
        if (empty($storeId)) {
            abort(403, 'Endpoint modal & mutasi kas hanya tersedia untuk akun toko.');
        }

        $validated = $request->validated();

        $deposit = DB::transaction(function () use ($validated, $request, $storeId) {
            $description = $validated['description'] ?? $validated['notes'] ?? null;
            $type = $validated['type'] ?? null;
            $selectedAccountId = (int) $validated['account_id'];
            $rawAmountPreCheck = (float) $validated['amount'];
            $isWithdrawalPreCheck = ($type === 'tarik') || ($rawAmountPreCheck < 0);
            $selectedAccountCodePreCheck = Account::where('store_id', $storeId)
                ->where('id', $selectedAccountId)
                ->value('code');
            $isTransferPreCheck = in_array($type, ['mutasi', 'transfer'], true)
                || (!$type && $selectedAccountCodePreCheck !== null && $selectedAccountCodePreCheck !== '1101');

            // Blokir penarikan modal (Prive) dari 1101 atau mutasi keluar dari Kas Fisik (1101 -> Bank) saat ada sesi kasir aktif
            if ($isWithdrawalPreCheck && ($isTransferPreCheck || $selectedAccountCodePreCheck === '1101')) {
                CashDrawerGuard::ensureNoOpenSessionForCashOutflow(
                    (int) $storeId,
                    $isTransferPreCheck
                        ? 'pemindahan dana keluar dari Kas Fisik (1101) ke Bank'
                        : 'penarikan modal (Prive) dari Kas Fisik (1101)',
                    'account_id'
                );
            }

            // Kunci seluruh akun yang diperlukan dalam urutan id ASC agar bebas deadlock AB-BA
            $codesToLock = match (true) {
                in_array($type, ['mutasi', 'transfer'], true) => ['1101'],
                !empty($type) => ['3101'],
                default => ['1101', '3101'],
            };

            $lockedAccounts = Account::where('store_id', $storeId)
                ->where(function ($q) use ($selectedAccountId, $codesToLock) {
                    $q->where('id', $selectedAccountId)
                      ->orWhereIn('code', $codesToLock);
                })
                ->orderBy('id')
                ->lockForUpdate()
                ->get();

            $selectedAccount = $lockedAccounts->firstWhere('id', $selectedAccountId);
            if (!$selectedAccount) {
                abort(404, 'Akun kas atau bank tidak ditemukan.');
            }

            if (!$selectedAccount->isLiquidCashOrBank()) {
                abort(422, "Akun '{$selectedAccount->name}' bukan akun kas atau bank yang valid untuk transaksi modal/mutasi.");
            }

            $rawAmount = (float) $validated['amount'];
            $amount = round(abs($rawAmount), 2);
            $isWithdrawal = ($type === 'tarik') || ($rawAmount < 0);

            // Tentukan apakah transaksi ini adalah MUTASI KAS (internal transfer antar kas toko)
            // atau TRANSAKSI MODAL (suntik / tarik uang bos ke/dari entitas toko)
            $isTransfer = in_array($type, ['mutasi', 'transfer'], true);
            if (!$type && $selectedAccount->code !== '1101') {
                $isTransfer = true; // backward compatibility
            }

            if (!$isTransfer) {
                // KASUS 1: SUNTIK / TARIK MODAL PEMILIK (Ekuitas)
                // Wadah uang bisa Kas Fisik Laci (1101) atau Rekening Bank Toko (1104, dll)
                $equityAccount = $lockedAccounts->firstWhere('code', '3101');
                if (!$equityAccount) {
                    abort(404, 'Akun Modal Pemilik (3101) tidak ditemukan.');
                }

                if ($isWithdrawal) {
                    // Validasi saldo akun sumber (Kas Fisik atau Bank)
                    $sourceBalance = round((float) (JournalEntry::where('account_id', $selectedAccount->id)
                        ->selectRaw('COALESCE(SUM(debit), 0) - COALESCE(SUM(credit), 0) as balance')
                        ->value('balance') ?? 0), 2);
                    if ($sourceBalance < $amount) {
                        abort(422, "Saldo {$selectedAccount->name} tidak mencukupi untuk penarikan modal. Saldo saat ini: Rp " . number_format($sourceBalance, 0, ',', '.'));
                    }

                    // Validasi saldo Modal Pemilik
                    $equityBalance = round((float) (JournalEntry::where('account_id', $equityAccount->id)
                        ->selectRaw('COALESCE(SUM(credit), 0) - COALESCE(SUM(debit), 0) as balance')
                        ->value('balance') ?? 0), 2);
                    if ($equityBalance < $amount) {
                        abort(422, "Saldo modal pemilik tidak mencukupi untuk penarikan. Saldo modal saat ini: Rp " . number_format($equityBalance, 0, ',', '.'));
                    }
                }

                $defaultDesc = $isWithdrawal
                    ? "Penarikan Modal Pemilik dari {$selectedAccount->name}"
                    : "Setoran Modal Pemilik ke {$selectedAccount->name}";

                $capitalDeposit = CapitalDeposit::create([
                    'store_id' => $storeId,
                    'user_id' => $request->user()?->id ?? Auth::id(),
                    'account_id' => $selectedAccount->id,
                    'amount' => $isWithdrawal ? -$amount : $amount,
                    'type' => 'capital',
                    'description' => $description ?: $defaultDesc,
                ]);

                $desc = mb_substr(
                    $description ?: ($isWithdrawal ? "Penarikan Modal #{$capitalDeposit->id} ({$selectedAccount->name})" : "Setoran Modal #{$capitalDeposit->id} ({$selectedAccount->name})"),
                    0,
                    255
                );

                if ($isWithdrawal) {
                    // Tarik Modal: Akun Kas/Bank berkurang (KREDIT), Modal Pemilik berkurang (DEBIT)
                    JournalEntry::create([
                        'store_id' => $storeId,
                        'account_id' => $selectedAccount->id,
                        'date' => now(),
                        'debit' => 0,
                        'credit' => $amount,
                        'description' => $desc,
                        'journalable_id' => $capitalDeposit->id,
                        'journalable_type' => CapitalDeposit::class,
                    ]);

                    JournalEntry::create([
                        'store_id' => $storeId,
                        'account_id' => $equityAccount->id,
                        'date' => now(),
                        'debit' => $amount,
                        'credit' => 0,
                        'description' => $desc,
                        'journalable_id' => $capitalDeposit->id,
                        'journalable_type' => CapitalDeposit::class,
                    ]);
                } else {
                    // Suntik Modal: Akun Kas/Bank bertambah (DEBIT), Modal Pemilik bertambah (KREDIT)
                    JournalEntry::create([
                        'store_id' => $storeId,
                        'account_id' => $selectedAccount->id,
                        'date' => now(),
                        'debit' => $amount,
                        'credit' => 0,
                        'description' => $desc,
                        'journalable_id' => $capitalDeposit->id,
                        'journalable_type' => CapitalDeposit::class,
                    ]);

                    JournalEntry::create([
                        'store_id' => $storeId,
                        'account_id' => $equityAccount->id,
                        'date' => now(),
                        'debit' => 0,
                        'credit' => $amount,
                        'description' => $desc,
                        'journalable_id' => $capitalDeposit->id,
                        'journalable_type' => CapitalDeposit::class,
                    ]);
                }
            } else {
                // KASUS 2: PINDAH KAS / BANK (Mutasi Internal Kas ⟷ Bank)
                $kasFisik = $lockedAccounts->firstWhere('code', '1101');
                if (!$kasFisik) {
                    abort(404, 'Akun Kas Tunai (1101) tidak ditemukan.');
                }

                if ($selectedAccount->id === $kasFisik->id || $selectedAccount->code === '1101') {
                    abort(422, 'Tidak dapat melakukan mutasi dana ke akun yang sama (Kas Tunai 1101 ke Kas Tunai 1101). Pilih akun Bank atau Kas tujuan yang berbeda.');
                }

                if (!$isWithdrawal) {
                    // DANA MASUK KE KAS LACI: Tarik dari Bank ke Kas Laci
                    // -> Saldo Bank BERKURANG (Kredit)
                    // -> Saldo Kas Fisik BERTAMBAH (Debit)

                    $bankBalance = round((float) (JournalEntry::where('account_id', $selectedAccount->id)
                        ->selectRaw('COALESCE(SUM(debit), 0) - COALESCE(SUM(credit), 0) as balance')
                        ->value('balance') ?? 0), 2);
                    if ($bankBalance < $amount) {
                        abort(422, "Saldo {$selectedAccount->name} tidak mencukupi untuk dipindahkan ke kas laci. Saldo saat ini: Rp " . number_format($bankBalance, 0, ',', '.'));
                    }

                    $capitalDeposit = CapitalDeposit::create([
                        'store_id' => $storeId,
                        'user_id' => $request->user()?->id ?? Auth::id(),
                        'account_id' => $selectedAccount->id,
                        'amount' => $amount,
                        'type' => 'mutasi',
                        'description' => $description ?: "Pindah Dana dari {$selectedAccount->name} ke Kas Laci",
                    ]);

                    $descKas = mb_substr(
                        $description ? "Penerimaan Kas dari {$selectedAccount->name}: {$description}" : "Pindah Kas dari {$selectedAccount->name} ke Kas Laci #{$capitalDeposit->id}",
                        0,
                        255
                    );
                    $descBank = mb_substr(
                        $description ? "Pengeluaran Dana ke Kas Laci: {$description}" : "Tarik Tunai dari {$selectedAccount->name} ke Kas Laci #{$capitalDeposit->id}",
                        0,
                        255
                    );

                    // Kas Fisik BERTAMBAH (DEBIT Aset)
                    JournalEntry::create([
                        'store_id' => $storeId,
                        'account_id' => $kasFisik->id,
                        'date' => now(),
                        'debit' => $amount,
                        'credit' => 0,
                        'description' => $descKas,
                        'journalable_id' => $capitalDeposit->id,
                        'journalable_type' => CapitalDeposit::class,
                    ]);

                    // Rekening Bank/Tabungan BERKURANG (KREDIT Aset)
                    JournalEntry::create([
                        'store_id' => $storeId,
                        'account_id' => $selectedAccount->id,
                        'date' => now(),
                        'debit' => 0,
                        'credit' => $amount,
                        'description' => $descBank,
                        'journalable_id' => $capitalDeposit->id,
                        'journalable_type' => CapitalDeposit::class,
                    ]);
                } else {
                    // DANA KELUAR DARI KAS LACI: Setor kas laci ke Rekening Bank Toko
                    // -> Saldo Kas Fisik BERKURANG (Kredit)
                    // -> Saldo Bank BERTAMBAH (Debit)

                    $kasBalance = round((float) (JournalEntry::where('account_id', $kasFisik->id)
                        ->selectRaw('COALESCE(SUM(debit), 0) - COALESCE(SUM(credit), 0) as balance')
                        ->value('balance') ?? 0), 2);
                    if ($kasBalance < $amount) {
                        abort(422, "Saldo kas fisik di laci tidak mencukupi untuk disetor ke {$selectedAccount->name}. Saldo saat ini: Rp " . number_format($kasBalance, 0, ',', '.'));
                    }

                    $capitalDeposit = CapitalDeposit::create([
                        'store_id' => $storeId,
                        'user_id' => $request->user()?->id ?? Auth::id(),
                        'account_id' => $selectedAccount->id,
                        'amount' => -$amount,
                        'type' => 'mutasi',
                        'description' => $description ?: "Setor Kas Laci ke {$selectedAccount->name}",
                    ]);

                    $descBank = mb_substr(
                        $description ? "Penerimaan Setoran Kas Laci: {$description}" : "Setor Kas Laci ke {$selectedAccount->name} #{$capitalDeposit->id}",
                        0,
                        255
                    );
                    $descKas = mb_substr(
                        $description ? "Penyetoran Kas ke {$selectedAccount->name}: {$description}" : "Setor Kas ke {$selectedAccount->name} #{$capitalDeposit->id}",
                        0,
                        255
                    );

                    // Rekening Bank/Tabungan BERTAMBAH (DEBIT Aset)
                    JournalEntry::create([
                        'store_id' => $storeId,
                        'account_id' => $selectedAccount->id,
                        'date' => now(),
                        'debit' => $amount,
                        'credit' => 0,
                        'description' => $descBank,
                        'journalable_id' => $capitalDeposit->id,
                        'journalable_type' => CapitalDeposit::class,
                    ]);

                    // Kas Fisik BERKURANG (KREDIT Aset)
                    JournalEntry::create([
                        'store_id' => $storeId,
                        'account_id' => $kasFisik->id,
                        'date' => now(),
                        'debit' => 0,
                        'credit' => $amount,
                        'description' => $descKas,
                        'journalable_id' => $capitalDeposit->id,
                        'journalable_type' => CapitalDeposit::class,
                    ]);
                }
            }

            return $capitalDeposit;
        }, 3);

        StoreBroadcaster::dispatch(
            $deposit->store_id,
            StoreBroadcaster::EVENT_FINANCE_UPDATED,
            'capital_deposits',
            'created',
            $deposit->id
        );

        return (new CapitalDepositResource($deposit))->response()->setStatusCode(Response::HTTP_CREATED);
    }
}
