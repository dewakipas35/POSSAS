<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreCapitalDepositRequest;
use App\Http\Resources\CapitalDepositResource;
use App\Models\Account;
use App\Models\CapitalDeposit;
use App\Models\JournalEntry;
use App\Support\StoreBroadcaster;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;

class CapitalDepositController extends Controller
{
    public function index()
    {
        $deposits = CapitalDeposit::with(['user', 'account'])->latest()->get();
        return CapitalDepositResource::collection($deposits);
    }

    public function store(StoreCapitalDepositRequest $request)
    {
        $validated = $request->validated();

        $deposit = DB::transaction(function () use ($validated, $request) {
            $description = $validated['description'] ?? $validated['notes'] ?? null;
            $selectedAccount = Account::lockForUpdate()->findOrFail($validated['account_id']);
            $storeId = $selectedAccount->store_id;

            if ($selectedAccount->code === '1103' || !in_array(strtolower($selectedAccount->type), ['aset', 'asset'])) {
                abort(422, "Akun '{$selectedAccount->name}' bukan akun kas atau bank yang valid untuk transaksi modal/mutasi.");
            }

            $amount = abs($validated['amount']);
            $isWithdrawal = $validated['amount'] < 0;
            $type = $validated['type'] ?? null;

            // Tentukan apakah transaksi ini adalah MUTASI KAS (internal transfer antar kas toko)
            // atau TRANSAKSI MODAL (suntik / tarik uang bos ke/dari entitas toko)
            $isTransfer = in_array($type, ['mutasi', 'transfer']);
            if (!$type && $selectedAccount->code !== '1101') {
                $isTransfer = true; // backward compatibility
            }

            if (!$isTransfer) {
                // KASUS 1: SUNTIK / TARIK MODAL PEMILIK (Ekuitas)
                // Wadah uang bisa Kas Fisik Laci (1101) atau Rekening Bank Toko (1104, dll)
                $equityAccount = Account::where('code', '3101')->where('store_id', $storeId)->lockForUpdate()->firstOrFail();

                if ($isWithdrawal) {
                    // Validasi saldo akun sumber (Kas Fisik atau Bank)
                    $sourceBalance = JournalEntry::where('account_id', $selectedAccount->id)
                        ->selectRaw('COALESCE(SUM(debit), 0) - COALESCE(SUM(credit), 0) as balance')
                        ->value('balance') ?? 0;
                    if ($sourceBalance < $amount) {
                        abort(422, "Saldo {$selectedAccount->name} tidak mencukupi untuk penarikan modal. Saldo saat ini: Rp " . number_format($sourceBalance, 0, ',', '.'));
                    }

                    // Validasi saldo Modal Pemilik
                    $equityBalance = JournalEntry::where('account_id', $equityAccount->id)
                        ->selectRaw('COALESCE(SUM(credit), 0) - COALESCE(SUM(debit), 0) as balance')
                        ->value('balance') ?? 0;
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
                    'amount' => $validated['amount'],
                    'type' => 'capital',
                    'description' => $description ?: $defaultDesc,
                ]);

                $desc = $description ?: ($isWithdrawal ? "Penarikan Modal #{$capitalDeposit->id} ({$selectedAccount->name})" : "Setoran Modal #{$capitalDeposit->id} ({$selectedAccount->name})");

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
                $kasFisik = Account::where('code', '1101')->where('store_id', $storeId)->lockForUpdate()->firstOrFail();

                if ($selectedAccount->id === $kasFisik->id || $selectedAccount->code === '1101') {
                    abort(422, 'Tidak dapat melakukan mutasi dana ke akun yang sama (Kas Tunai 1101 ke Kas Tunai 1101). Pilih akun Bank atau Kas tujuan yang berbeda.');
                }

                if (!$isWithdrawal) {
                    // DANA MASUK KE KAS LACI: Tarik dari Bank ke Kas Laci
                    // -> Saldo Bank BERKURANG (Kredit)
                    // -> Saldo Kas Fisik BERTAMBAH (Debit)

                    $bankBalance = JournalEntry::where('account_id', $selectedAccount->id)
                        ->selectRaw('COALESCE(SUM(debit), 0) - COALESCE(SUM(credit), 0) as balance')
                        ->value('balance') ?? 0;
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

                    $descKas = $description ? "Penerimaan Kas dari {$selectedAccount->name}: {$description}" : "Pindah Kas dari {$selectedAccount->name} ke Kas Laci #{$capitalDeposit->id}";
                    $descBank = $description ? "Pengeluaran Dana ke Kas Laci: {$description}" : "Tarik Tunai dari {$selectedAccount->name} ke Kas Laci #{$capitalDeposit->id}";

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

                    $kasBalance = JournalEntry::where('account_id', $kasFisik->id)
                        ->selectRaw('COALESCE(SUM(debit), 0) - COALESCE(SUM(credit), 0) as balance')
                        ->value('balance') ?? 0;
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

                    $descBank = $description ? "Penerimaan Setoran Kas Laci: {$description}" : "Setor Kas Laci ke {$selectedAccount->name} #{$capitalDeposit->id}";
                    $descKas = $description ? "Penyetoran Kas ke {$selectedAccount->name}: {$description}" : "Setor Kas ke {$selectedAccount->name} #{$capitalDeposit->id}";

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
        });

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
