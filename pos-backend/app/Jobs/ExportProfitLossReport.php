<?php

namespace App\Jobs;

use App\Models\Expense;
use App\Models\Sale;
use App\Models\User;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class ExportProfitLossReport implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    protected $startDate;
    protected $endDate;
    protected $user;

    public function __construct(Carbon $startDate, Carbon $endDate, User $user)
    {
        $this->startDate = $startDate;
        $this->endDate = $endDate;
        $this->user = $user;
    }

    public function handle(): void
    {
        // Logika perhitungan yang sama persis seperti di ReportController
        $grossRevenue = Sale::whereBetween('created_at', [$this->startDate, $this->endDate])->sum('final_amount');
        $cogs = DB::table('sale_details')->join('sales', 'sale_details.sale_id', '=', 'sales.id')->whereBetween('sales.created_at', [$this->startDate, $this->endDate])->sum(DB::raw('sale_details.cost_per_unit * sale_details.quantity'));
        $grossProfit = $grossRevenue - $cogs;
        $totalExpenses = Expense::whereBetween('created_at', [$this->startDate, $this->endDate])->sum('amount');
        $netProfit = $grossProfit - $totalExpenses;

        // Untuk saat ini, kita hanya akan mencatat hasilnya di log
        // Nantinya, di sini kita bisa membuat file Excel dan mengirim email
        Log::info("Laporan untuk {$this->user->name} telah selesai diproses.");
        Log::info("Laba Bersih dari {$this->startDate} hingga {$this->endDate}: {$netProfit}");
    }
}
