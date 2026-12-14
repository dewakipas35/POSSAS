<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Account;
use App\Models\JournalEntry;
use App\Models\ProductPlanning;
use App\Support\CashDrawerGuard;
use App\Support\StoreBroadcaster;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class PaymentController extends Controller
{
    public function payPurchase(Request $request, ProductPlanning $productPlanning)
    {
        // Wajib gunakan store_id dari PO (bukan user, sehingga Developer tidak dapat mengkredit kas toko lain)
        $targetStoreId = $productPlanning->store_id;
        if (empty($targetStoreId)) {
            abort(422, 'PO tidak memiliki konteks toko yang valid.');
        }

        $accountExists = Rule::exists('accounts', 'id')->where(function ($q) use ($targetStoreId) {
            $q->where('store_id', $targetStoreId);
            (new Account())->scopeLiquidCashOrBank($q);
        });

        $validated = $request->validate([
            'account_id' => ['required', 'integer', $accountExists], // Akun kas/bank untuk membayar
            'amount' => ['sometimes', 'nullable', 'numeric', 'min:0', 'max:999999999999'],
        ]);

        return DB::transaction(function () use ($validated, $productPlanning) {
            // Gunakan lockForUpdate untuk mencegah race condition pembayaran ganda
            $plan = ProductPlanning::lockForUpdate()->findOrFail($productPlanning->id);

            if ($plan->payment_status === 'paid') {
                abort(400, 'Pembelian ini sudah dilunasi sebelumnya.');
            }

            if ($plan->status !== 'completed') {
                abort(422, 'Barang belum diterima. Tidak bisa membayar pembelian yang belum selesai diterima.');
            }

            // Hitung total retur yang sudah dilakukan pada PO ini
            $totalReturned = round((float) ($plan->returns()->sum('total_amount') ?? 0), 2);
            $netAmountToPay = round(max(0.0, (float) $plan->total_amount - $totalReturned), 2);
            if ($netAmountToPay < 0.01) {
                $netAmountToPay = 0.0;
            }

            if (array_key_exists('amount', $validated) && $validated['amount'] !== null) {
                $requestedAmount = round((float) $validated['amount'], 2);
                if (abs($requestedAmount - $netAmountToPay) >= 0.01) {
                    abort(422, 'Pembayaran parsial belum didukung; nominal pembayaran harus sama dengan sisa tagihan bersih.');
                }
            }

            if ($netAmountToPay <= 0) {
                // Jika semua barang dalam PO telah diretur sebelum dibayar, otomatis lunas tanpa potong kas
                $plan->payment_status = 'paid';
                $plan->save();

                StoreBroadcaster::dispatch(
                    $plan->store_id,
                    StoreBroadcaster::EVENT_FINANCE_UPDATED,
                    'payments',
                    'paid',
                    $plan->id
                );

                return response()->json([
                    'message' => 'PO telah diretur penuh, tidak ada sisa tagihan yang perlu dibayar.',
                    'paid_amount' => 0,
                    'returned_amount' => $totalReturned
                ]);
            }

            $paymentAccountCodePreCheck = Account::withoutGlobalScopes()
                ->where('store_id', $plan->store_id)
                ->where('id', $validated['account_id'])
                ->value('code');

            if ($paymentAccountCodePreCheck === '1101') {
                CashDrawerGuard::ensureNoOpenSessionForCashOutflow(
                    (int) $plan->store_id,
                    'pembayaran PO supplier dari Kas Fisik (1101)',
                    'account_id'
                );
            }

            // 1. Ambil dan kunci akun kas/bank milik toko yang sama dengan PO untuk mencegah jurnal lintas toko & race saldo
            $cashAccount = Account::withoutGlobalScopes()
                ->where('store_id', $plan->store_id)
                ->lockForUpdate()
                ->find($validated['account_id']);

            if (!$cashAccount) {
                abort(422, 'Akun pembayaran harus berasal dari toko yang sama dengan PO ini.');
            }

            if (!$cashAccount->isLiquidCashOrBank()) {
                abort(422, "Akun pembayaran harus merupakan akun Kas atau Bank yang cair (bukan persediaan, piutang, atau aset tetap).");
            }

            // Validasi saldo terhadap NOMINAL BERSIH setelah retur
            if (round((float) $cashAccount->balance, 2) < $netAmountToPay) {
                abort(400, "Saldo akun '{$cashAccount->name}' tidak mencukupi untuk melakukan pembayaran sebesar Rp " . number_format($netAmountToPay, 0, ',', '.'));
            }

            // Update status pembayaran
            $plan->payment_status = 'paid';
            $plan->save();

            $payableAccount = Account::withoutGlobalScopes()
                ->where('store_id', $plan->store_id)
                ->where('code', '2101')
                ->firstOrFail();

            $descSuffix = $totalReturned > 0
                ? " (Setelah dipotong retur Rp " . number_format($totalReturned, 0, ',', '.') . ")"
                : "";

            // 2. Buat Jurnal Debit (Hutang Berkurang sebesar tagihan bersih)
            JournalEntry::create([
                'store_id' => $plan->store_id,
                'account_id' => $payableAccount->id,
                'date' => now(),
                'debit' => $netAmountToPay,
                'credit' => 0,
                'description' => mb_substr("Pelunasan Pembelian #{$plan->planning_number}{$descSuffix}", 0, 255),
                'journalable_id' => $plan->id,
                'journalable_type' => ProductPlanning::class,
            ]);

            // 3. Buat Jurnal Kredit (Kas Berkurang sebesar tagihan bersih)
            JournalEntry::create([
                'store_id' => $plan->store_id,
                'account_id' => $cashAccount->id,
                'date' => now(),
                'debit' => 0,
                'credit' => $netAmountToPay,
                'description' => mb_substr("Pembayaran Pembelian #{$plan->planning_number}{$descSuffix}", 0, 255),
                'journalable_id' => $plan->id,
                'journalable_type' => ProductPlanning::class,
            ]);

            StoreBroadcaster::dispatch(
                $plan->store_id,
                StoreBroadcaster::EVENT_FINANCE_UPDATED,
                'payments',
                'paid',
                $plan->id
            );

            return response()->json([
                'message' => 'Pembayaran berhasil dicatat.',
                'paid_amount' => $netAmountToPay,
                'returned_amount' => $totalReturned
            ]);
        });
    }
}
