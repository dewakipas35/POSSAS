<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\ProductController;
use App\Http\Controllers\Api\CategoryController;
use App\Http\Controllers\Api\SupplierController;
use App\Http\Controllers\Api\ProductPlanningController;
use App\Http\Controllers\Api\ProductionPlanningController;
use App\Http\Controllers\Api\MaterialController;
use App\Http\Controllers\Api\AccountController;
use App\Http\Controllers\Api\CapitalDepositController;
use App\Http\Controllers\Api\CashierSessionController;
use App\Http\Controllers\Api\SaleController;
use App\Http\Controllers\Api\SaleReturnController;
use App\Http\Controllers\Api\VoucherController;
use App\Http\Controllers\Api\ExpenseCategoryController;
use App\Http\Controllers\Api\ExpenseController;
use App\Http\Controllers\Api\UserController;
use App\Http\Controllers\Api\SettingController;
use App\Http\Controllers\Api\ReportController;
use App\Http\Controllers\Api\AuditTrailController;
use App\Http\Controllers\Api\PaymentController;
use App\Http\Controllers\Api\PaymentMethodController;
use App\Http\Controllers\Api\PayoutController;
use App\Http\Controllers\Api\ProfitAllocationController;
use App\Http\Controllers\Api\ChatbotController;
use App\Http\Controllers\Api\MidtransController;
use App\Http\Controllers\Api\DeveloperController;
use App\Http\Controllers\Api\TaxPaymentController;
use App\Http\Controllers\Api\StoreRegistrationController;
use App\Http\Controllers\Api\PurchaseReturnController;
use App\Http\Middleware\EnsureStoreIsActive;

// Rute Publik
Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:login');
// Legacy direct registration dinonaktifkan (410 Gone) agar tidak melewati verifikasi OTP & rate limiting
Route::post('/register-store', [StoreRegistrationController::class, 'register'])->middleware('throttle:register-store-legacy');
Route::post('/register-store/check-availability', [StoreRegistrationController::class, 'checkAvailability'])->middleware('throttle:register-store-check');
Route::post('/register-store/request-otp', [StoreRegistrationController::class, 'requestOtp'])->middleware('throttle:register-store-request-otp');
Route::post('/register-store/resend-otp', [StoreRegistrationController::class, 'resendOtp'])->middleware('throttle:register-store-resend-otp');
Route::post('/register-store/verify-otp', [StoreRegistrationController::class, 'verifyAndRegister'])->middleware('throttle:register-store-verify-otp');
Route::post('/auth/forgot-password', [AuthController::class, 'sendResetOtp'])->middleware('throttle:forgot-password');
Route::post('/auth/verify-reset-otp', [AuthController::class, 'verifyResetOtp'])->middleware('throttle:otp-verify');
Route::post('/auth/reset-password', [AuthController::class, 'resetPassword'])->middleware('throttle:otp-verify');
Route::get('/settings', [SettingController::class, 'index']);
Route::post('/midtrans/callback', [MidtransController::class, 'handleCallback']);

// Rute yang Memerlukan Login
Route::middleware('auth:sanctum')->group(function () {
    // Logout tetap diizinkan walau toko ditangguhkan agar pengguna dapat keluar dengan bersih
    Route::post('/logout', [AuthController::class, 'logout']);

    Route::middleware(EnsureStoreIsActive::class)->group(function () {
        Route::get('/profile', [AuthController::class, 'profile']);

        // --- RUTE KHUSUS DEVELOPER (PLATFORM OWNER) ---
        Route::middleware('role:Developer')->group(function () {
            Route::get('/developer/settings', [DeveloperController::class, 'getSettings']);
            Route::post('/developer/settings', [DeveloperController::class, 'updateSettings']);
            Route::get('/developer/platform-stats', [DeveloperController::class, 'getPlatformStats']);
            Route::get('/developer/stores', [DeveloperController::class, 'getStores']);
            Route::post('/developer/stores', [DeveloperController::class, 'storeNewStore']);
            Route::put('/developer/stores/{store}', [DeveloperController::class, 'updateStore'])->whereNumber('store');
            Route::get('/developer/payouts', [PayoutController::class, 'getDeveloperPayouts']);
            Route::post('/developer/payouts/{id}/process', [PayoutController::class, 'processDeveloperPayout'])->whereNumber('id');
            Route::post('/developer/payouts/{id}/disburse-iris', [PayoutController::class, 'disburseIrisPayout'])->whereNumber('id');
            Route::post('/developer/payouts/{id}/sync-iris', [PayoutController::class, 'syncIrisPayout'])->whereNumber('id');
            Route::post('/developer/payouts/{id}/resolve', [PayoutController::class, 'resolveReconciliation'])->whereNumber('id');
        });

        // --- RUTE KHUSUS SUPERADMIN TOKO (WAJIB BER-STORE) ---
        Route::middleware('role:Superadmin')->group(function () {
            Route::post('/chatbot', [ChatbotController::class, 'ask'])->middleware('throttle:chatbot');
        });

        // --- RUTE KHUSUS SUPERADMIN & DEVELOPER ---
        Route::middleware('role:Superadmin|Developer')->group(function () {
            Route::post('/users/request-contact-otp', [UserController::class, 'requestContactOtp'])->middleware('throttle:request-contact-otp');
            Route::post('/sales/{sale}/resolve-reconciliation', [MidtransController::class, 'resolveSaleReconciliation'])->whereNumber('sale');

            // Manajemen Data Master
            Route::apiResource('users', UserController::class)->except(['update']);
            Route::match(['put', 'patch'], 'users/{user}', [UserController::class, 'update'])
                ->whereNumber('user')
                ->middleware('throttle:users-update')
                ->name('users.update');
            Route::apiResource('categories', CategoryController::class)->except(['index'])->withTrashed(['show']);
            Route::apiResource('suppliers', SupplierController::class);
            Route::apiResource('products', ProductController::class)->except(['index']);
            Route::apiResource('materials', MaterialController::class);
            Route::apiResource('vouchers', VoucherController::class);
            Route::apiResource('expense-categories', ExpenseCategoryController::class)->except(['index']);
            Route::get('/accounts/{account}/transactions', [AccountController::class, 'getTransactions'])->whereNumber('account');
            Route::apiResource('accounts', AccountController::class)->except(['index']);
            Route::apiResource('payment-methods', PaymentMethodController::class)->except(['index', 'show']);

            // Keuangan (Level Admin)
            Route::post('/payments/purchase/{productPlanning}', [PaymentController::class, 'payPurchase'])->whereNumber('productPlanning');
            Route::get('/tax-payments', [TaxPaymentController::class, 'index']);
            Route::post('/tax-payments', [TaxPaymentController::class, 'store']);
            Route::post('/profits/allocate', [ProfitAllocationController::class, 'allocate']);
            Route::get('/profits/history', [ProfitAllocationController::class, 'history']);
            Route::apiResource('capital-deposits', CapitalDepositController::class)->only(['index', 'store']);
            Route::get('/payouts/summary', [PayoutController::class, 'getSummary']);
            Route::get('/payouts/history', [PayoutController::class, 'getHistory']);
            Route::post('/payouts/request', [PayoutController::class, 'requestPayout']);
            Route::post('/payouts/direct-custom', [PayoutController::class, 'directCustomPayout']);
            Route::post('/settings', [SettingController::class, 'update']);
            Route::post('/settings/reset-store', [SettingController::class, 'resetStoreData'])
                ->middleware('throttle:reset-store');

            // Pembelian & Produksi
            Route::apiResource('product-plannings', ProductPlanningController::class)->except(['update']);
            Route::post('/product-plannings/{productPlanning}/receive', [ProductPlanningController::class, 'receive'])->whereNumber('productPlanning');
            Route::get('/product-plannings/{id}/returns', [PurchaseReturnController::class, 'index'])->whereNumber('id');
            Route::post('/product-plannings/{id}/returns', [PurchaseReturnController::class, 'store'])->whereNumber('id');
            Route::apiResource('production-plannings', ProductionPlanningController::class)->except(['update']);
            Route::post('/production-plannings/{production}/complete', [ProductionPlanningController::class, 'complete'])->whereNumber('production');
            Route::post('/products/{product}/adjust-stock', [ProductController::class, 'adjustStock'])->whereNumber('product');
            Route::post('/materials/{material}/adjust-stock', [MaterialController::class, 'adjustStock'])->whereNumber('material');

            // Laporan & Analitik
            Route::get('/reports/profit-loss', [ReportController::class, 'profitLoss']);
            Route::get('/reports/stock-summary', [ReportController::class, 'stockSummary']);
            Route::get('/reports/stock-history', [ReportController::class, 'stockHistory']);
            Route::get('/reports/sales', [ReportController::class, 'salesReport']);
            Route::get('/reports/cash-flow', [ReportController::class, 'cashFlow']);
            Route::get('/reports/finished-goods-inflow', [ReportController::class, 'finishedGoodsInflow']);
            Route::get('/reports/productions', [ReportController::class, 'productionsReport']);
            Route::get('/reports/balance-sheet', [ReportController::class, 'balanceSheet']);
            Route::get('/dashboard', [ReportController::class, 'dashboard']);
            Route::get('/cashier-sessions', [CashierSessionController::class, 'index']);
            Route::get('/audit-trail', [AuditTrailController::class, 'index']);
            Route::get('/reports/general-ledger', [ReportController::class, 'generalLedger']);

            // Hapus pengeluaran (hanya Superadmin / Developer)
            Route::delete('/expenses/{expense}', [ExpenseController::class, 'destroy'])->whereNumber('expense');
        });

        // --- RUTE OPERASIONAL KASIR (Kasir, Superadmin) ---
        Route::middleware('role:Kasir|Superadmin')->group(function () {
            Route::get('/cashier-sessions/available-cash', [CashierSessionController::class, 'availableCash']);
            Route::get('/cashier-sessions/current', [CashierSessionController::class, 'current']);
            Route::post('/cashier-sessions/open', [CashierSessionController::class, 'open']);
            Route::post('/cashier-sessions/close', [CashierSessionController::class, 'close']);
            Route::apiResource('sales', SaleController::class)->only(['index', 'show', 'store']);
            Route::post('/sales/{sale}/returns', [SaleReturnController::class, 'store'])->whereNumber('sale');
            Route::post('/expenses', [ExpenseController::class, 'store']);
        });

        // --- RUTE GABUNGAN: Superadmin, Kasir, ATAU Developer ---
        Route::middleware('role:Superadmin|Kasir|Developer')->group(function () {
            Route::get('/products', [ProductController::class, 'index']);
            Route::get('/payment-methods', [PaymentMethodController::class, 'index']);
            Route::get('/categories', [CategoryController::class, 'index']);
            Route::get('/accounts', [AccountController::class, 'index']);
            Route::get('/vouchers/check/{code}', [VoucherController::class, 'checkVoucher']);
            Route::get('/sales/{sale}/status', [MidtransController::class, 'checkStatus'])->whereNumber('sale');
            Route::post('/sales/{sale}/simulate-mock-pay', [MidtransController::class, 'simulateMockPayment'])->whereNumber('sale');
            Route::post('/sales/{sale}/cancel', [MidtransController::class, 'cancelPendingPayment'])->whereNumber('sale');
            Route::get('/expenses', [ExpenseController::class, 'index']);
            Route::get('/expense-categories', [ExpenseCategoryController::class, 'index']);
        });
    });
});
