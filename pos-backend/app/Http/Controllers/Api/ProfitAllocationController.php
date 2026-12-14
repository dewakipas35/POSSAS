<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\AllocateProfitRequest;
use App\Models\Account;
use App\Models\JournalEntry;
use App\Support\StoreBroadcaster;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class ProfitAllocationController extends Controller
{
    public function allocate(AllocateProfitRequest $request)
    {
        $storeId = $request->user()?->store_id;
        if (empty($storeId)) {
            abort(403, 'Endpoint alokasi keuntungan hanya tersedia untuk akun toko.');
        }

        $validated = $request->validated();

        DB::transaction(function () use ($validated, $request, $storeId) {
            $retainedEarningsAccount = Account::where('code', '3102')->where('store_id', $storeId)->lockForUpdate()->firstOrFail();
            $kasFisik = Account::where('code', '1101')->where('store_id', $storeId)->lockForUpdate()->firstOrFail();
            $equityAccount = Account::where('code', '3101')->where('store_id', $storeId)->lockForUpdate()->firstOrFail();

            // 1. Hitung laba ditahan saat ini secara Net (Pendapatan Net - Biaya Net - Alokasi Sebelumnya)
            $netRevenue = JournalEntry::where('store_id', $storeId)
                ->whereHas('account', fn($q) => $q->where('type', 'Pendapatan'))
                ->selectRaw('COALESCE(SUM(credit), 0) - COALESCE(SUM(debit), 0) as net')
                ->value('net') ?? 0;
            $netExpense = JournalEntry::where('store_id', $storeId)
                ->whereHas('account', fn($q) => $q->where('type', 'Biaya'))
                ->selectRaw('COALESCE(SUM(debit), 0) - COALESCE(SUM(credit), 0) as net')
                ->value('net') ?? 0;
            $priorAllocations = JournalEntry::where('store_id', $storeId)
                ->where('account_id', $retainedEarningsAccount->id)
                ->selectRaw('COALESCE(SUM(debit), 0) - COALESCE(SUM(credit), 0) as net')
                ->value('net') ?? 0;
            $retainedEarnings = ($netRevenue - $netExpense) - $priorAllocations;

            $actionType = $validated['action_type'] ?? null;

            // JIKA MENGGUNAKAN MODE BARU (action_type)
            if ($actionType) {
                $amount = (float) ($validated['amount'] ?? 0);
                $desc = trim($validated['description'] ?? '');

                if ($amount <= 0) {
                    throw ValidationException::withMessages(['amount' => 'Nominal alokasi harus lebih dari Rp 0.']);
                }

                if ($actionType !== 'tarik_bank' && $amount > $retainedEarnings) {
                    throw ValidationException::withMessages([
                        'amount' => 'Nominal (Rp ' . number_format($amount, 0, ',', '.') . ') melebihi laba bersih toko yang tersedia (Rp ' . number_format($retainedEarnings, 0, ',', '.') . ').'
                    ]);
                }

                if ($actionType === 'tarik_tunai') {
                    // AMBIL LABA TUNAI KE DOMPET BOS (DIVIDEN)
                    if ($kasFisik->balance < $amount) {
                        throw ValidationException::withMessages([
                            'amount' => 'Uang tunai di laci kasir tidak mencukupi (Tersedia: Rp ' . number_format($kasFisik->balance, 0, ',', '.') . ').'
                        ]);
                    }

                    $finalDesc = $desc === ''
                        ? 'Ambil Laba Tunai dari Kasir (Dividen Pemilik)'
                        : (str_starts_with(strtolower($desc), 'ambil laba tunai') ? $desc : "Ambil Laba Tunai: {$desc}");

                    // Debit Laba Ditahan (Laba berkurang)
                    JournalEntry::create([
                        'store_id' => $storeId,
                        'account_id' => $retainedEarningsAccount->id,
                        'date' => now(),
                        'debit' => $amount,
                        'credit' => 0,
                        'description' => $finalDesc,
                        'journalable_id' => $retainedEarningsAccount->id,
                        'journalable_type' => Account::class,
                    ]);

                    // Kredit Kas Fisik (Uang laci berkurang ke dompet pribadi)
                    JournalEntry::create([
                        'store_id' => $storeId,
                        'account_id' => $kasFisik->id,
                        'date' => now(),
                        'debit' => 0,
                        'credit' => $amount,
                        'description' => $finalDesc,
                        'journalable_id' => $kasFisik->id,
                        'journalable_type' => Account::class,
                    ]);

                } elseif ($actionType === 'tarik_bank') {
                    // CAIRKAN UANG DARI BANK TOKO KE REKENING PRIBADI BOS
                    $bankAccount = Account::where('store_id', $storeId)->lockForUpdate()->findOrFail($validated['account_id']);
                    if (!$bankAccount->isLiquidCashOrBank()) {
                        throw ValidationException::withMessages([
                            'account_id' => "Akun '{$bankAccount->name}' bukan akun kas atau bank yang valid untuk pencairan."
                        ]);
                    }
                    if ($bankAccount->balance < $amount) {
                        throw ValidationException::withMessages([
                            'amount' => "Saldo di {$bankAccount->name} tidak mencukupi (Tersedia: Rp " . number_format($bankAccount->balance, 0, ',', '.') . ')'
                        ]);
                    }

                    $fromRetained = min(max(0, $retainedEarnings), $amount);
                    $fromEquity = $amount - $fromRetained;

                    if ($fromEquity > $equityAccount->balance) {
                        throw ValidationException::withMessages([
                            'amount' => 'Nominal pencairan melebihi total modal dan laba yang tersedia di toko.'
                        ]);
                    }

                    $finalDesc = $desc === ''
                        ? "Cairkan Uang dari {$bankAccount->name} ke Rekening Pribadi"
                        : (str_starts_with(strtolower($desc), 'cairkan') ? $desc : "Cairkan Laba Bank ({$bankAccount->name}): {$desc}");

                    // 1. Porsi dari Laba Ditahan (jika ada sisa laba)
                    if ($fromRetained > 0) {
                        JournalEntry::create([
                            'store_id' => $storeId,
                            'account_id' => $retainedEarningsAccount->id,
                            'date' => now(),
                            'debit' => $fromRetained,
                            'credit' => 0,
                            'description' => $finalDesc . ' (Potong Laba)',
                            'journalable_id' => $retainedEarningsAccount->id,
                            'journalable_type' => Account::class,
                        ]);
                    }

                    // 2. Porsi dari Modal Pokok Pemilik (jika laba habis / sudah disetor ke modal)
                    if ($fromEquity > 0) {
                        JournalEntry::create([
                            'store_id' => $storeId,
                            'account_id' => $equityAccount->id,
                            'date' => now(),
                            'debit' => $fromEquity,
                            'credit' => 0,
                            'description' => $finalDesc . ' (Potong Modal Pokok)',
                            'journalable_id' => $equityAccount->id,
                            'journalable_type' => Account::class,
                        ]);
                    }

                    // 3. Kredit Bank Toko (Saldo bank toko keluar ke rekening pribadi)
                    JournalEntry::create([
                        'store_id' => $storeId,
                        'account_id' => $bankAccount->id,
                        'date' => now(),
                        'debit' => 0,
                        'credit' => $amount,
                        'description' => $finalDesc,
                        'journalable_id' => $bankAccount->id,
                        'journalable_type' => Account::class,
                    ]);

                } elseif ($actionType === 'tabung_bank') {
                    // TABUNG LABA DARI LACI KASIR KE BANK TOKO SEBAGAI MODAL RESMI USAHA
                    $bankAccount = Account::where('store_id', $storeId)->lockForUpdate()->findOrFail($validated['account_id']);
                    if (!$bankAccount->isLiquidCashOrBank()) {
                        throw ValidationException::withMessages([
                            'account_id' => "Akun '{$bankAccount->name}' bukan akun kas atau bank yang valid untuk penyetoran tabungan laba."
                        ]);
                    }
                    if ($bankAccount->id === $kasFisik->id || $bankAccount->code === '1101') {
                        throw ValidationException::withMessages([
                            'account_id' => 'Akun tujuan tabungan tidak boleh sama dengan akun sumber (Kas Tunai 1101).'
                        ]);
                    }
                    if ($kasFisik->balance < $amount) {
                        throw ValidationException::withMessages([
                            'amount' => 'Uang tunai di laci kasir tidak mencukupi untuk disetor ke bank (Tersedia: Rp ' . number_format($kasFisik->balance, 0, ',', '.') . ').'
                        ]);
                    }

                    $finalDesc = $desc === ''
                        ? "Penyetoran Tabungan Laba Kasir ke {$bankAccount->name} (Modal Usaha)"
                        : ((str_starts_with(strtolower($desc), 'penyetoran tabungan') || str_starts_with(strtolower($desc), 'tabung'))
                            ? $desc
                            : "Penyetoran Tabungan Laba ({$bankAccount->name}): {$desc}");

                    // 1. Pindahkan Fisik Uang: Kas Laci (Kredit) -> Bank Toko (Debit)
                    JournalEntry::create([
                        'store_id' => $storeId,
                        'account_id' => $kasFisik->id,
                        'date' => now(),
                        'debit' => 0,
                        'credit' => $amount,
                        'description' => $finalDesc,
                        'journalable_id' => $kasFisik->id,
                        'journalable_type' => Account::class,
                    ]);

                    JournalEntry::create([
                        'store_id' => $storeId,
                        'account_id' => $bankAccount->id,
                        'date' => now(),
                        'debit' => $amount,
                        'credit' => 0,
                        'description' => $finalDesc,
                        'journalable_id' => $bankAccount->id,
                        'journalable_type' => Account::class,
                    ]);

                    // 2. Alokasikan Status Laba: Laba Ditahan (Debit) -> Modal Pokok Pemilik (Kredit)
                    JournalEntry::create([
                        'store_id' => $storeId,
                        'account_id' => $retainedEarningsAccount->id,
                        'date' => now(),
                        'debit' => $amount,
                        'credit' => 0,
                        'description' => $finalDesc,
                        'journalable_id' => $retainedEarningsAccount->id,
                        'journalable_type' => Account::class,
                    ]);

                    JournalEntry::create([
                        'store_id' => $storeId,
                        'account_id' => $equityAccount->id,
                        'date' => now(),
                        'debit' => 0,
                        'credit' => $amount,
                        'description' => $finalDesc,
                        'journalable_id' => $equityAccount->id,
                        'journalable_type' => Account::class,
                    ]);

                } elseif ($actionType === 'reinvestasi') {
                    // REINVESTASI LABA JADI MODAL RESMI USAHA TOKO
                    $finalDesc = $desc === ''
                        ? 'Reinvestasi Laba menjadi Modal Usaha Toko'
                        : (str_starts_with(strtolower($desc), 'reinvestasi') ? $desc : "Reinvestasi Laba: {$desc}");

                    // Debit Laba Ditahan (Laba berkurang)
                    JournalEntry::create([
                        'store_id' => $storeId,
                        'account_id' => $retainedEarningsAccount->id,
                        'date' => now(),
                        'debit' => $amount,
                        'credit' => 0,
                        'description' => $finalDesc,
                        'journalable_id' => $retainedEarningsAccount->id,
                        'journalable_type' => Account::class,
                    ]);

                    // Kredit Modal Pemilik (Modal Usaha bertambah)
                    JournalEntry::create([
                        'store_id' => $storeId,
                        'account_id' => $equityAccount->id,
                        'date' => now(),
                        'debit' => 0,
                        'credit' => $amount,
                        'description' => $finalDesc,
                        'journalable_id' => $equityAccount->id,
                        'journalable_type' => Account::class,
                    ]);
                }

                return;
            }

            // JIKA MENGGUNAKAN MODE LAMA (allocations array)
            $totalAllocation = collect($validated['allocations'] ?? [])->sum('amount');
            if ($totalAllocation > $retainedEarnings) {
                throw ValidationException::withMessages([
                    'allocations' => 'Total alokasi (Rp ' . number_format($totalAllocation, 0, ',', '.') . ') melebihi laba ditahan yang tersedia (Rp ' . number_format($retainedEarnings, 0, ',', '.') . ').',
                ]);
            }

            foreach ($validated['allocations'] as $allocation) {
                $targetAccount = Account::where('store_id', $storeId)->lockForUpdate()->findOrFail($allocation['account_id']);
                $amount = (float) $allocation['amount'];
                $desc = $validated['description'] ?? 'Alokasi Laba';

                if ($targetAccount->code === '3101') {
                    // Reinvestasi ke modal
                    JournalEntry::create([
                        'store_id' => $storeId,
                        'account_id' => $retainedEarningsAccount->id,
                        'date' => now(),
                        'debit' => $amount,
                        'credit' => 0,
                        'description' => $desc,
                        'journalable_id' => $retainedEarningsAccount->id,
                        'journalable_type' => Account::class,
                    ]);
                    JournalEntry::create([
                        'store_id' => $storeId,
                        'account_id' => $targetAccount->id,
                        'date' => now(),
                        'debit' => 0,
                        'credit' => $amount,
                        'description' => $desc,
                        'journalable_id' => $targetAccount->id,
                        'journalable_type' => Account::class,
                    ]);
                } elseif ($targetAccount->code === '1101') {
                    // Tarik tunai dari laci
                    if ($kasFisik->balance < $amount) {
                        throw ValidationException::withMessages(['allocations' => 'Uang tunai di laci kasir tidak mencukupi.']);
                    }
                    JournalEntry::create([
                        'store_id' => $storeId,
                        'account_id' => $retainedEarningsAccount->id,
                        'date' => now(),
                        'debit' => $amount,
                        'credit' => 0,
                        'description' => $desc,
                        'journalable_id' => $retainedEarningsAccount->id,
                        'journalable_type' => Account::class,
                    ]);
                    JournalEntry::create([
                        'store_id' => $storeId,
                        'account_id' => $targetAccount->id,
                        'date' => now(),
                        'debit' => 0,
                        'credit' => $amount,
                        'description' => $desc,
                        'journalable_id' => $targetAccount->id,
                        'journalable_type' => Account::class,
                    ]);
                } else {
                    // Setor ke bank: validasi akun tujuan adalah akun Aset kas/bank likuid (whitelist)
                    if (!$targetAccount->isLiquidCashOrBank()) {
                        throw ValidationException::withMessages([
                            'allocations' => "Akun '{$targetAccount->name}' bukan akun kas atau bank yang valid untuk alokasi laba."
                        ]);
                    }
                    if ($targetAccount->id === $kasFisik->id || $targetAccount->code === '1101') {
                        throw ValidationException::withMessages([
                            'allocations' => 'Akun tujuan tidak boleh sama dengan akun sumber (Kas Tunai 1101).'
                        ]);
                    }
                    if ($kasFisik->balance < $amount) {
                        throw ValidationException::withMessages(['allocations' => 'Uang tunai di laci kasir tidak mencukupi untuk disetor ke bank.']);
                    }

                    // 1. Pindahkan Fisik Uang: Kas Laci (Kredit) -> Bank Toko (Debit)
                    JournalEntry::create([
                        'store_id' => $storeId,
                        'account_id' => $kasFisik->id,
                        'date' => now(),
                        'debit' => 0,
                        'credit' => $amount,
                        'description' => "Penyetoran Tabungan Laba: {$desc}",
                        'journalable_id' => $kasFisik->id,
                        'journalable_type' => Account::class,
                    ]);
                    JournalEntry::create([
                        'store_id' => $storeId,
                        'account_id' => $targetAccount->id,
                        'date' => now(),
                        'debit' => $amount,
                        'credit' => 0,
                        'description' => "Penerimaan Tabungan Laba: {$desc}",
                        'journalable_id' => $targetAccount->id,
                        'journalable_type' => Account::class,
                    ]);

                    // 2. Alokasikan Status Laba: Laba Ditahan 3102 (Debit) -> Modal Pokok Pemilik 3101 (Kredit)
                    JournalEntry::create([
                        'store_id' => $storeId,
                        'account_id' => $retainedEarningsAccount->id,
                        'date' => now(),
                        'debit' => $amount,
                        'credit' => 0,
                        'description' => "Penyetoran Tabungan Laba: {$desc}",
                        'journalable_id' => $retainedEarningsAccount->id,
                        'journalable_type' => Account::class,
                    ]);
                    JournalEntry::create([
                        'store_id' => $storeId,
                        'account_id' => $equityAccount->id,
                        'date' => now(),
                        'debit' => 0,
                        'credit' => $amount,
                        'description' => "Penyetoran Tabungan Laba: {$desc}",
                        'journalable_id' => $equityAccount->id,
                        'journalable_type' => Account::class,
                    ]);
                }
            }
        });

        StoreBroadcaster::dispatch(
            $request->user()?->store_id,
            StoreBroadcaster::EVENT_FINANCE_UPDATED,
            'profit_allocations',
            'allocated'
        );

        return response()->json(['message' => 'Alokasi keuntungan berhasil diproses.']);
    }

    public function history(Request $request)
    {
        $storeId = $request->user()?->store_id;
        if (empty($storeId)) {
            abort(403, 'Endpoint riwayat alokasi keuntungan hanya tersedia untuk akun toko.');
        }

        $retainedEarningsAccount = Account::where('code', '3102')->where('store_id', $storeId)->first();

        if (!$retainedEarningsAccount) {
            return response()->json([]);
        }

        $entries = JournalEntry::where('store_id', $storeId)
            // Batasi ke jurnal alokasi (journalable_type = Account) sehingga transaksi CapitalDeposit, PayoutRequest, dll tidak ikut tertarik
            ->where('journalable_type', Account::class)
            // Kecualikan transaksi Penyetoran PPN (TaxPayment)
            ->where('description', 'not like', 'Penyetoran PPN%')
            ->where('description', 'not like', '%PPN ke Kas Negara%')
            ->where(function ($q) use ($retainedEarningsAccount) {
                // 1. Tarik Tunai Kasir & Reinvestasi Modal (Debit Laba Ditahan 3102)
                $q->where(function ($sub) use ($retainedEarningsAccount) {
                    $sub->where('account_id', $retainedEarningsAccount->id)
                        ->where('debit', '>', 0)
                        ->where(function ($descFilter) {
                            $descFilter->where('description', 'like', 'Ambil Laba Tunai%')
                                ->orWhere('description', 'like', 'Reinvestasi%')
                                ->orWhere(function ($legacy) {
                                    $legacy->where('description', 'not like', '%Tabung%')
                                        ->where('description', 'not like', '%Penyetoran%')
                                        ->where('description', 'not like', '%Transfer%')
                                        ->where('description', 'not like', '%Cairkan%')
                                        ->where('description', 'not like', '%Potong%');
                                });
                        });
                })
                // 2. Tabung ke Bank Toko (Debit akun Bank Aset likuid, bukan 1101/1103/2102/3102)
                ->orWhere(function ($sub) {
                    $sub->whereHas('account', fn($a) => $a->liquidCashOrBank()->where('code', '!=', '1101'))
                        ->where(function ($s) {
                            $s->where('description', 'like', '%Tabung%')
                              ->orWhere('description', 'like', '%Penyetoran Tabungan%');
                        })
                        ->where('debit', '>', 0);
                })
                // 3. Cairkan dari Bank Toko (Kredit akun Bank Aset likuid, bukan 1101/1103/2102)
                ->orWhere(function ($sub) {
                    $sub->whereHas('account', fn($a) => $a->liquidCashOrBank()->where('code', '!=', '1101'))
                        ->where(function ($s) {
                            $s->where('description', 'like', '%Cairkan%')
                              ->orWhere('description', 'like', '%Transfer%')
                              ->orWhere('description', 'like', '%Ambil via Bank%');
                        })
                        ->where('credit', '>', 0)
                        ->where('description', 'not like', '%Potong%');
                });
            })
            ->with('account')
            ->latest('date')
            ->latest('id')
            ->take(50)
            ->get();

        $formatted = $entries->map(function ($item) {
            $descLower = strtolower((string) $item->description);
            if (str_starts_with($descLower, 'ambil laba tunai')) {
                $type = 'Ambil Tunai';
            } elseif (str_starts_with($descLower, 'reinvestasi')) {
                $type = 'Reinvestasi Modal';
            } elseif (str_starts_with($descLower, 'penyetoran tabungan') || str_starts_with($descLower, 'tabung')) {
                $type = 'Tabung ke Bank';
            } elseif (str_starts_with($descLower, 'cairkan')) {
                $type = 'Cairkan dari Bank';
            } elseif (str_contains($descLower, 'reinvestasi')) {
                $type = 'Reinvestasi Modal';
            } elseif (str_contains($descLower, 'tabung') || str_contains($descLower, 'penyetoran') || str_contains($descLower, 'setor')) {
                $type = 'Tabung ke Bank';
            } elseif (str_contains($descLower, 'cairkan') || str_contains($descLower, 'transfer') || (str_contains($descLower, 'bank') && (str_contains($descLower, 'ambil') || str_contains($descLower, 'cairkan')))) {
                $type = 'Cairkan dari Bank';
            } else {
                $type = 'Ambil Tunai';
            }

            return [
                'id' => $item->id,
                'date' => $item->date,
                'type' => $type,
                'amount' => (float) ($item->debit > 0 ? $item->debit : $item->credit),
                'account_name' => $item->account?->name ?? 'Laba Bersih Toko',
                'description' => $item->description,
            ];
        });

        return response()->json($formatted);
    }
}
