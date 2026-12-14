<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class ChatbotController extends Controller
{
    public function ask(Request $request)
    {
        $validated = $request->validate([
            'message' => 'required|string|max:1000',
            'history' => 'nullable|array|max:20',
            'history.*' => 'required|array',
            'history.*.role' => 'required|string|in:user,model',
            'history.*.text' => 'required|string|max:2000',
        ]);

        $user = Auth::user();
        $storeId = $user?->store_id;
        if (empty($storeId)) {
            abort(403, 'Asisten AI hanya tersedia untuk akun toko.');
        }

        // ==========================================
        // 1. INFORMASI & PENGATURAN TOKO
        // ==========================================
        $store = $user->store;
        $settings = \App\Models\Setting::all()->pluck('value', 'key');
        $storeName = $settings['store_name'] ?? $store?->name ?? 'Toko POS';
        $storeAddress = $settings['store_address'] ?? $store?->address ?? '-';
        $storePhone = $settings['store_phone'] ?? $store?->phone ?? '-';
        $taxRate = ($store && $store->tax_rate_percent !== null)
            ? (float) $store->tax_rate_percent
            : (float) ($settings['tax_rate_percent'] ?? $settings['ppn_percentage'] ?? $settings['tax_rate'] ?? 0);

        // ==========================================
        // 2. BUKU BESAR & LAPORAN LABA RUGI OPERASIONAL
        // ==========================================
        $accounts = \App\Models\Account::all();
        $accountList = "";
        $acc3102 = $accounts->firstWhere('code', '3102');
        $acc3101 = $accounts->firstWhere('code', '3101');
        $acc1101 = $accounts->firstWhere('code', '1101');
        $acc1103 = $accounts->firstWhere('code', '1103');
        $acc2102 = $accounts->firstWhere('code', '2102');

        foreach ($accounts as $acc) {
            $saldo = number_format($acc->balance, 0, ',', '.');
            $accountList .= "- [{$acc->code}] {$acc->name} ({$acc->type}): Saldo Rp {$saldo}\n";
        }

        $totalRevenue = \App\Models\JournalEntry::whereHas('account', fn($q) => $q->where('type', 'Pendapatan'))
            ->selectRaw('COALESCE(SUM(credit), 0) - COALESCE(SUM(debit), 0) as net')
            ->value('net') ?? 0;

        $hpp = \App\Models\JournalEntry::whereHas('account', fn($q) => $q->where('code', '5101'))
            ->selectRaw('COALESCE(SUM(debit), 0) - COALESCE(SUM(credit), 0) as net')
            ->value('net') ?? 0;

        $operationalExpense = \App\Models\JournalEntry::whereHas('account', fn($q) => $q->where('type', 'Biaya')->where('code', '!=', '5101'))
            ->selectRaw('COALESCE(SUM(debit), 0) - COALESCE(SUM(credit), 0) as net')
            ->value('net') ?? 0;

        $grossProfit = $totalRevenue - $hpp;
        $netOperationalProfit = $totalRevenue - ($hpp + $operationalExpense);

        // ==========================================
        // 3. DATA SESI KASIR & UANG DIHARAPKAN (EXPECTED CASH)
        // ==========================================
        $allSessions = \App\Models\CashierSession::with(['user', 'sales.paymentMethod', 'expenses'])->latest('opened_at')->limit(10)->get();
        $sessionsSummaryList = [];

        foreach ($allSessions as $s) {
            $sales = $s->sales()->whereIn('payment_status', ['paid', 'completed'])->with('paymentMethod')->get();
            $totalSales = (float) $sales->sum(fn ($sale) => max(0.0, (float) $sale->final_amount - (float) ($sale->gateway_refunded_amount ?? 0)));
            $totalCashSales = (float) $sales->filter(function ($sale) {
                return $sale->paymentMethod?->isCash() ?? false;
            })->sum(fn ($sale) => max(0.0, (float) $sale->final_amount - (float) ($sale->gateway_refunded_amount ?? 0)));
            $totalNonCashSales = (float) ($totalSales - $totalCashSales);
            $totalExpenses = (float) $s->expenses()->whereHas('account', fn($q) => $q->where('code', '1101'))->sum('amount');
            $totalReturns = (float) \App\Models\SaleReturn::where('user_id', $s->user_id)
                ->where('created_at', '>=', $s->opened_at)
                ->where(function($q) use ($s) {
                    if ($s->closed_at) {
                        $q->where('created_at', '<=', $s->closed_at);
                    }
                })
                ->whereHas('sale.paymentMethod', fn($q) => $q->where('type', 'cash'))
                ->sum('total_refund_amount');
            $expectedCash = (float) ($s->opening_balance + $totalCashSales - $totalExpenses - $totalReturns);
            
            $statusLabel = $s->status === 'open' ? 'SEDANG AKTIF / ONLINE (BUKA)' : 'SUDAH DITUTUP (CLOSED)';
            $kasirName = $s->user->name ?? 'Kasir';
            $openedTime = $s->opened_at ? $s->opened_at->format('d/m/Y H:i') : '-';
            
            $str = "- [Sesi #{$s->id} - {$statusLabel}]\n" .
                   "  * Kasir: {$kasirName} (Dibuka: {$openedTime})\n" .
                   "  * Modal Awal di Laci: Rp " . number_format($s->opening_balance, 0, ',', '.') . "\n" .
                   "  * Total Penjualan di Sesi: Rp " . number_format($totalSales, 0, ',', '.') . " ({$sales->count()} trx | Tunai: Rp " . number_format($totalCashSales, 0, ',', '.') . ", Non-Tunai: Rp " . number_format($totalNonCashSales, 0, ',', '.') . ")\n" .
                   "  * Total Retur (Refund Kasir Tunai): Rp " . number_format($totalReturns, 0, ',', '.') . "\n" .
                   "  * Total Pengeluaran Kasir: Rp " . number_format($totalExpenses, 0, ',', '.') . "\n" .
                   "  * 👉 UANG DIHARAPKAN DI LACI KASIR (Expected Cash): Rp " . number_format($expectedCash, 0, ',', '.') . " (Rumus: Modal Awal + Penjualan Tunai - Retur Tunai - Pengeluaran Kasir)";
                   
            if ($s->status === 'closed') {
                $closingFmt = number_format((float) ($s->closing_balance ?? 0), 0, ',', '.');
                $diff = $s->closing_balance !== null ? round((float) $s->closing_balance - $expectedCash, 2) : 0.0;
                if (abs($diff) < 0.01) {
                    $diff = 0.0;
                }
                $diffText = $diff == 0.0 ? "Pas (Rp 0)" : ($diff < 0 ? "Kurang Rp " . number_format(abs($diff), 0, ',', '.') : "Lebih Rp " . number_format($diff, 0, ',', '.'));
                $str .= "\n  * Uang Fisik Aktual Saat Tutup: Rp {$closingFmt} | Status Selisih: {$diffText}";
            }
            
            $sessionsSummaryList[] = $str;
        }
        $cashierSessionsReport = count($sessionsSummaryList) > 0 ? implode("\n\n", $sessionsSummaryList) : "- Belum ada data sesi kasir.";

        // ==========================================
        // 4. HISTORI TARIK KEUNTUNGAN (DIVIDEN)
        // ==========================================
        $totalProfitWithdrawn = 0;
        $profitAllocationsList = "- Belum ada catatan penarikan keuntungan.";
        if ($acc3102) {
            $totalProfitWithdrawn = (float) \App\Models\JournalEntry::where('account_id', $acc3102->id)->where('debit', '>', 0)->sum('debit');
            $allocs = \App\Models\JournalEntry::where('account_id', $acc3102->id)
                ->where('debit', '>', 0)
                ->orderBy('id', 'asc')
                ->get();
            if ($allocs->count() > 0) {
                $profitAllocationsList = $allocs->map(function($j) {
                    $amt = number_format($j->debit, 0, ',', '.');
                    $date = $j->date ? substr($j->date, 0, 10) : ($j->created_at ? $j->created_at->format('d/m/Y') : '');
                    return "- ({$date}) Tarik Keuntungan: Rp {$amt} (Keterangan: {$j->description})";
                })->implode("\n");
            }
        }
        $retainedEarningsAvailable = $netOperationalProfit - $totalProfitWithdrawn;

        // ==========================================
        // 5. HISTORI SUNTIK & TARIK MODAL PEMILIK
        // ==========================================
        $capitalScope = fn($q) => $q->where('type', 'capital')->orWhereNull('type');
        $totalCapitalInjected = (float) \App\Models\CapitalDeposit::where($capitalScope)->where('amount', '>', 0)->sum('amount');
        $totalCapitalWithdrawn = (float) abs(\App\Models\CapitalDeposit::where($capitalScope)->where('amount', '<', 0)->sum('amount'));
        $capitalHistoryList = "- Belum ada catatan suntik/tarik modal.";
        $caps = \App\Models\CapitalDeposit::where($capitalScope)->orderBy('id', 'asc')->get();
        if ($caps->count() > 0) {
            $capitalHistoryList = $caps->map(function($cd) {
                $type = $cd->amount < 0 ? "PENARIKAN MODAL" : "SUNTIK/SETORAN MODAL";
                $amt = number_format(abs($cd->amount), 0, ',', '.');
                $date = $cd->created_at ? $cd->created_at->format('d/m/Y H:i') : '';
                return "- ({$date}) {$type}: Rp {$amt} (Keterangan: {$cd->description})";
            })->implode("\n");
        }

        // ==========================================
        // 6. PRODUK JADI, KATEGORI & STOK
        // ==========================================
        $products = \App\Models\Product::with('category')->get();
        $totalProductsCount = $products->count();
        $totalProductsUnits = $products->sum('stock');
        
        $categoriesList = \App\Models\Category::withCount('products')->get()->map(function($c) {
            return "- {$c->name} ({$c->products_count} produk)";
        })->implode("\n");

        $topProducts = DB::table('sale_details')
            ->join('products', 'sale_details.product_id', '=', 'products.id')
            ->join('sales', 'sale_details.sale_id', '=', 'sales.id')
            ->when($storeId, fn ($q) => $q->where('sales.store_id', $storeId))
            ->whereIn('sales.payment_status', ['paid', 'completed'])
            ->select('products.name', DB::raw('SUM(sale_details.quantity) as total_qty'), DB::raw('SUM(sale_details.subtotal) as total_amount'))
            ->groupBy('products.id', 'products.name')
            ->orderBy('total_qty', 'desc')
            ->limit(5)
            ->get();
        $topProductsList = $topProducts->count() > 0 ? $topProducts->map(function($p, $i) {
            $omzet = number_format($p->total_amount, 0, ',', '.');
            $num = $i + 1;
            return "{$num}. {$p->name}: Terjual {$p->total_qty} item (Omzet: Rp {$omzet})";
        })->implode("\n") : "- Belum ada data penjualan produk.";

        $lowProducts = $products->where('stock', '<=', 5);
        $lowStockList = $lowProducts->count() > 0 ? $lowProducts->map(function($lp) {
            $status = $lp->stock == 0 ? "HABIS (0 unit)" : "Sisa {$lp->stock} unit";
            $priceFmt = number_format($lp->price, 0, ',', '.');
            $catName = $lp->category ? $lp->category->name : 'Umum';
            return "- {$lp->name} ({$catName}): {$status} (Harga Jual: Rp {$priceFmt})";
        })->implode("\n") : "- Semua stok produk aman (> 5 unit).";

        // ==========================================
        // 7. BAHAN BAKU & GUDANG MATERIAL
        // ==========================================
        $materials = \App\Models\Material::all();
        $materialsList = $materials->count() > 0 ? $materials->map(function($m) {
            $costFmt = number_format($m->cost, 0, ',', '.');
            return "- {$m->name}: Sisa {$m->stock} {$m->unit} (Harga/Cost: Rp {$costFmt} per {$m->unit})";
        })->implode("\n") : "- Belum ada data bahan baku di sistem.";

        // ==========================================
        // 8. RENCANA PEMBELIAN (PO) & PRODUKSI
        // ==========================================
        $pos = \App\Models\ProductPlanning::with('supplier')->latest()->limit(5)->get();
        $poList = $pos->count() > 0 ? $pos->map(function($p) {
            $sup = $p->supplier->name ?? '-';
            $amt = number_format($p->total_amount, 0, ',', '.');
            $date = $p->created_at ? $p->created_at->format('d/m/Y') : '-';
            return "- PO #{$p->planning_number} ({$date}) | Supplier: {$sup} | Total: Rp {$amt} | Status Barang: {$p->status} | Pembayaran: {$p->payment_status}";
        })->implode("\n") : "- Belum ada data rencana pembelian (PO).";

        $productions = \App\Models\Production::with(['product'])->latest()->limit(5)->get();
        $productionList = $productions->count() > 0 ? $productions->map(function($pr) {
            $prodName = $pr->product->name ?? 'Produk';
            $cost = number_format($pr->total_cost, 0, ',', '.');
            return "- Produksi #{$pr->id}: {$prodName} (Target: {$pr->quantity_target} unit) | Biaya: Rp {$cost} | Status: {$pr->status}";
        })->implode("\n") : "- Belum ada aktivitas rencana produksi.";

        // ==========================================
        // 9. RETUR PENJUALAN
        // ==========================================
        $returns = \App\Models\SaleReturn::with(['sale', 'details.product'])->latest()->limit(5)->get();
        $totalReturnsAmount = (float) \App\Models\SaleReturn::sum('total_refund_amount');
        $totalReturnsCount = \App\Models\SaleReturn::count();
        $returnsList = $returns->count() > 0 ? $returns->map(function($r) {
            $ref = number_format($r->total_refund_amount, 0, ',', '.');
            $date = $r->created_at ? $r->created_at->format('d/m/Y H:i') : '-';
            $items = $r->details->map(fn($d) => ($d->product->name ?? 'Item') . " (" . $d->quantity . " pcs)")->implode(', ');
            $reason = $r->notes ?: '-';
            return "- ({$date}) Retur TRX #{$r->sale_id} | Refund: Rp {$ref} | Barang: {$items} | Alasan: {$reason}";
        })->implode("\n") : "- Belum ada riwayat retur penjualan.";

        // ==========================================
        // 10. VOUCHER PROMOSI & DISKON
        // ==========================================
        $vouchers = \App\Models\Voucher::all();
        $voucherCodes = $vouchers->pluck('code')->filter()->values()->all();
        $voucherUsageMap = empty($voucherCodes)
            ? collect()
            : \App\Models\Sale::whereIn('voucher_code', $voucherCodes)
                ->whereNotIn('payment_status', ['expired', 'cancelled'])
                ->selectRaw('voucher_code, COUNT(*) as used_count')
                ->groupBy('voucher_code')
                ->pluck('used_count', 'voucher_code');
        $voucherList = $vouchers->count() > 0 ? $vouchers->map(function($v) use ($voucherUsageMap) {
            $val = $v->type === 'percent' ? "{$v->value}%" : "Rp " . number_format($v->value, 0, ',', '.');
            $usedCount = (int) ($voucherUsageMap->get($v->code, 0));
            $quota = $v->max_uses ? "{$usedCount}/{$v->max_uses}" : "{$usedCount}/Tak Terbatas";
            $status = $v->is_active ? "Aktif" : "Nonaktif";
            return "- Kode: {$v->code} (Potongan: {$val}) | Penggunaan: {$quota} | Status: {$status}";
        })->implode("\n") : "- Belum ada voucher diskon yang dibuat.";

        // ==========================================
        // 11. SUPPLIER & MITRA PEMASOK
        // ==========================================
        $suppliers = \App\Models\Supplier::all();
        $supplierList = $suppliers->count() > 0 ? $suppliers->map(function($sup) {
            return "- {$sup->name} | Kontak: {$sup->contact_person} | Telp: {$sup->phone} | Alamat: {$sup->address}";
        })->implode("\n") : "- Belum ada data supplier.";

        // ==========================================
        // 12. PENGGUNA & TIM KASIR
        // ==========================================
        $users = \App\Models\User::with('roles')
            ->when($storeId, fn ($q) => $q->where('store_id', $storeId))
            ->get();
        $userList = $users->map(function($u) {
            $roles = $u->roles->pluck('name')->implode(', ');
            return "- {$u->name} ({$u->email}) - Role: {$roles}";
        })->implode("\n");

        // ==========================================
        // 13. MUTASI JURNAL & ARUS KAS FISIK TOKO (1101)
        // ==========================================
        $acc1101 = $accounts->firstWhere('code', '1101');
        $cashJournals = $acc1101 ? \App\Models\JournalEntry::where('account_id', $acc1101->id)->orderBy('id', 'asc')->get() : collect();
        $totalCashIn = (float) $cashJournals->sum('debit');
        $totalCashOut = (float) $cashJournals->sum('credit');
        $poPaymentsCash = (float) $cashJournals->filter(fn($j) => str_contains(strtolower($j->description), 'pembelian') || str_contains(strtolower($j->description), 'plan-'))->sum('credit');
        $capitalWithdrawalsCash = (float) $cashJournals->filter(fn($j) => str_contains(strtolower($j->description), 'tarik modal'))->sum('credit');
        $profitWithdrawalsCash = (float) $cashJournals->filter(fn($j) => str_contains(strtolower($j->description), 'tarik') && !str_contains(strtolower($j->description), 'tarik modal'))->sum('credit');
        $returnRefundsCash = (float) $cashJournals->filter(fn($j) => str_contains(strtolower($j->description), 'retur'))->sum('credit');

        $cashFlowReport = "- Total Uang Fisik Masuk ke Kas (Debit): Rp " . number_format($totalCashIn, 0, ',', '.') . "\n" .
                          "- Total Uang Fisik Keluar dari Kas (Credit): Rp " . number_format($totalCashOut, 0, ',', '.') . "\n" .
                          "  * 📦 Belanja Stok / Bayar PO ke Supplier: Rp " . number_format($poPaymentsCash, 0, ',', '.') . "\n" .
                          "  * 💰 Tarik Keuntungan Tunai oleh Pemilik: Rp " . number_format($profitWithdrawalsCash, 0, ',', '.') . "\n" .
                          "  * 🏦 Tarik Modal Pokok Tunai oleh Pemilik: Rp " . number_format($capitalWithdrawalsCash, 0, ',', '.') . "\n" .
                          "  * 🔄 Pengembalian Uang Refund (Retur Penjualan): Rp " . number_format($returnRefundsCash, 0, ',', '.') . "\n" .
                          "- Saldo Kas Fisik Akhir: Rp " . number_format($acc1101 ? $acc1101->balance : 0, 0, ',', '.');

        $recentJournals = \App\Models\JournalEntry::with('account')
            ->latest('id')
            ->limit(30)
            ->get()
            ->map(function($j) {
                $acc = $j->account ? "[{$j->account->code}] {$j->account->name}" : "Akun #{$j->account_id}";
                $debit = $j->debit > 0 ? "Debit Rp " . number_format($j->debit, 0, ',', '.') : "";
                $credit = $j->credit > 0 ? "Credit Rp " . number_format($j->credit, 0, ',', '.') : "";
                $amount = trim("{$debit} {$credit}");
                $date = $j->date ? substr($j->date, 0, 10) : ($j->created_at ? $j->created_at->format('Y-m-d H:i') : '');
                return "- ({$date}) {$acc} | {$amount} | Keterangan: {$j->description}";
            })->implode("\n");

        // Format angka ringkasan
        $grossMarginPct = ($totalRevenue > 0) ? round(($grossProfit / $totalRevenue) * 100, 1) : 0;
        $netMarginPct = ($totalRevenue > 0) ? round(($netOperationalProfit / $totalRevenue) * 100, 1) : 0;
        $totalSalesCount = \App\Models\Sale::whereIn('payment_status', ['paid', 'completed'])->count();

        $fmtRevenue = number_format($totalRevenue, 0, ',', '.');
        $fmtHpp = number_format($hpp, 0, ',', '.');
        $fmtGrossProfit = number_format($grossProfit, 0, ',', '.');
        $fmtExpense = number_format($operationalExpense, 0, ',', '.');
        $fmtNetProfit = number_format($netOperationalProfit, 0, ',', '.');
        $fmtProfitWithdrawn = number_format($totalProfitWithdrawn, 0, ',', '.');
        $fmtRetainedEarnings = number_format($retainedEarningsAvailable, 0, ',', '.');
        $fmtCapInjected = number_format($totalCapitalInjected, 0, ',', '.');
        $fmtCapWithdrawn = number_format($totalCapitalWithdrawn, 0, ',', '.');
        $fmtCash = number_format($acc1101 ? $acc1101->balance : 0, 0, ',', '.');
        $fmtStock = number_format($acc1103 ? $acc1103->balance : 0, 0, ',', '.');
        $fmtModal = number_format($acc3101 ? $acc3101->balance : 0, 0, ',', '.');
        $fmtPpn = number_format($acc2102 ? $acc2102->balance : 0, 0, ',', '.');
        $fmtReturns = number_format($totalReturnsAmount, 0, ',', '.');

        // ==========================================
        // 14. INTEGRASI GEMINI DENGAN SELURUH KNOWLEDGE
        // ==========================================
        $apiKey = config('services.gemini.api_key');
        
        if ($apiKey) {
            try {
                $systemPrompt = "Anda adalah Senior Chief Financial Officer (CFO), Chief Operating Officer (COO), & Konsultan Bisnis AI Cerdas untuk sistem POS '{$storeName}'.
Anda memiliki akses data menyeluruh (360-degree real-time visibility) atas seluruh database toko: profil toko, transaksi kasir, sesi kasir & laci kasir, buku besar akuntansi, aliran arus kas fisik, katalog produk & stok, bahan baku, pembelian (PO), produksi, retur, voucher diskon, supplier, dan pengguna sistem.

======================================================================
KNOWLEDGE BASE MENYELURUH TOKO '{$storeName}' (REAL-TIME DATABASE):
======================================================================

1. 🏪 PROFIL & PENGATURAN TOKO:
   - Nama Toko: {$storeName}
   - Alamat: {$storeAddress}
   - No. Telepon: {$storePhone}
   - Pajak PPN: {$taxRate}%

2. 📊 KINERJA KEUANGAN & LABA RUGI OPERASIONAL REAL-TIME:
   - Total Transaksi Penjualan: {$totalSalesCount} transaksi
   - Total Omzet Penjualan Kotor: Rp {$fmtRevenue}
   - Modal Pokok Barang Terjual (HPP): Rp {$fmtHpp}
   - Laba Kotor (Gross Profit): Rp {$fmtGrossProfit} (Gross Margin: {$grossMarginPct}%)
   - Total Biaya Operasional Toko: Rp {$fmtExpense}
   - Total Laba Bersih Operasional Jualan (Net Profit): Rp {$fmtNetProfit} (Net Margin: {$netMarginPct}%)

3. 💵 ARUS KAS FISIK TOKO (CASH FLOW 1101):
{$cashFlowReport}

4. 🧾 DATA SESI KASIR & UANG DIHARAPKAN DI LACI (CASHIER SESSIONS & EXPECTED CASH):
{$cashierSessionsReport}

5. 💰 HISTORI TARIK KEUNTUNGAN / BAGI HASIL DIVIDEN (LAPORAN -> TARIK KEUNTUNGAN):
   - Total Keuntungan yang Sudah Ditarik/Dialokasikan: Rp {$fmtProfitWithdrawn}
   - Sisa Keuntungan yang Masih Tersimpan di Toko: Rp {$fmtRetainedEarnings}
   Daftar Transaksi Tarik Keuntungan:
{$profitAllocationsList}

6. 🏦 HISTORI SUNTIK & TARIK MODAL PEMILIK (FITUR: SUNTIK & TARIK DANA):
   - Total Modal yang Pernah Disuntikkan: Rp {$fmtCapInjected}
   - Total Modal Pokok yang Ditarik Keluar: Rp {$fmtCapWithdrawn}
   - Saldo Modal Tercatat Saat Ini: Rp {$fmtModal}
   Daftar Transaksi Modal:
{$capitalHistoryList}

7. 📦 KATALOG PRODUK, KATEGORI & STATUS STOK BARANG JADI:
   - Total Macam Produk: {$totalProductsCount} produk ({$totalProductsUnits} unit total stok fisik)
   - Kategori Produk:
{$categoriesList}
   - 🏆 Produk Paling Laris (Top 5 Best Sellers):
{$topProductsList}
   - ⚠️ Produk Menipis / Perlu Restock Segera (Stok <= 5):
{$lowStockList}

8. 🧪 BAHAN BAKU & INVENTARIS GUDANG:
{$materialsList}

9. 🏭 AKTIVITAS RENCANA PEMBELIAN (PO) & PRODUKSI:
   - Rencana Pembelian (PO ke Supplier):
{$poList}
   - Rencana Produksi (Bahan Baku -> Produk Jadi):
{$productionList}

10. 🔄 RIWAYAT RETUR PENJUALAN:
   - Total Kasus Retur: {$totalReturnsCount} kali (Total Nilai Refund: Rp {$fmtReturns})
   Daftar Retur Terkini:
{$returnsList}

11. 🏷️ VOUCHER DISKON & PROMOSI:
{$voucherList}

12. 🚚 MITRA SUPPLIER / PEMASOK:
{$supplierList}

13. 👥 PENGGUNA & TIM KASIR:
{$userList}

14. 💵 POSISI KAS & HARTA DI BUKU BESAR AKUNTANSI:
   - Saldo Kas Akuntansi Toko (1101): Rp {$fmtCash}
   - Nilai Fisik Persediaan Stok di Rak/Gudang (1103): Rp {$fmtStock}
   - Hutang Titipan PPN (2102): Rp {$fmtPpn}
   - Modal Pemilik (3101): Rp {$fmtModal}
   - Laba Ditahan / Sisa Keuntungan Tersimpan (3102): Rp {$fmtRetainedEarnings}
   Daftar Saldo Seluruh Akun Buku Besar:
{$accountList}

15. 📜 30 REKAM JEJAK JURNAL TRANSAKSI TERAKHIR DI BUKU BESAR:
{$recentJournals}

======================================================================
PEDOMAN ANALISIS & KONSULTASI BISNIS EKSEKUTIF (EXECUTIVE INTELLIGENCE):
======================================================================
1. GUNAKAN HANYA DATA NYATA TOKO DI ATAS:
   - Jangan pernah mengarang angka, nama produk, atau transaksi yang tidak ada di knowledge base di atas.
   - Bedakan dengan jelas antara Laba Bersih Operasional dari jualan (Rp {$fmtNetProfit}), Penarikan Keuntungan (Rp {$fmtProfitWithdrawn}), dan Tarik/Suntik Modal Pokok (Suntik Rp {$fmtCapInjected}, Tarik Rp {$fmtCapWithdrawn}).
2. GAYA KOMUNIKASI:
   - Sajikan rincian secara terstruktur rapi dengan nomor, sub-judul, dan kalkulasi matematika berdasarkan data aktual toko.
   - Santun, profesional, solutif, dan mudah dipahami.
   - JANGAN PERNAH menyuruh user melakukan 'tutup buku akhir periode' karena sistem POS ini menghitung secara real-time.
   - Dilarang membocorkan detail teknis kodingan (seperti PHP, Laravel, database queries, API key, port).";

                // Susun riwayat chat
                $history = $validated['history'] ?? [];
                $contents = [];
                
                foreach ($history as $msg) {
                    if (!empty($msg['text'])) {
                        $contents[] = [
                            'role' => $msg['role'] === 'model' ? 'model' : 'user',
                            'parts' => [['text' => $msg['text']]]
                        ];
                    }
                }
                
                // Masukkan pertanyaan asli saat ini (tanpa lowercase)
                $contents[] = [
                    'role' => 'user',
                    'parts' => [['text' => $validated['message']]]
                ];

                $modelsToTry = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.6-flash', 'gemini-3.7-flash'];
                $aiText = null;

                foreach ($modelsToTry as $modelName) {
                    $response = Http::timeout(15)
                        ->withHeaders(['x-goog-api-key' => $apiKey])
                        ->post("https://generativelanguage.googleapis.com/v1beta/models/{$modelName}:generateContent", [
                            'system_instruction' => [
                                'parts' => [['text' => $systemPrompt]],
                            ],
                            'contents' => $contents,
                        ]);

                    if ($response->successful()) {
                        $aiText = $response->json('candidates.0.content.parts.0.text');
                        if (!empty($aiText)) {
                            return response()->json(['reply' => $aiText]);
                        }
                    } else {
                        Log::warning("Gemini model {$modelName} returned status " . $response->status());
                    }
                }

                return response()->json([
                    'reply' => 'Mohon maaf, layanan AI sedang tidak tersedia saat ini. Silakan coba beberapa saat lagi.'
                ]);
            } catch (\Throwable $e) {
                Log::error('Gemini API Exception: ' . $e->getMessage());
                return response()->json([
                    'reply' => 'Mohon maaf, layanan AI sedang tidak tersedia saat ini. Silakan coba beberapa saat lagi.'
                ]);
            }
        }

        // ==========================================
        // 15. FALLBACK JIKA LAYANAN AI BELUM DIKONFIGURASI
        // ==========================================
        return response()->json([
            'reply' => 'Mohon maaf, layanan AI sedang tidak tersedia saat ini. Silakan periksa data keuangan dan operasional langsung pada menu Laporan.'
        ]);
    }
}
