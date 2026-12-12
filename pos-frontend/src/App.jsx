import React, { Suspense, lazy, useEffect, useRef } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import SuperadminLayout from './components/layouts/SuperadminLayout';
import toast, { Toaster, ToastBar } from 'react-hot-toast';
import { Loader2 } from 'lucide-react';

// Route-level code splitting for faster initial paint & smaller bundles
const Login = lazy(() => import('./Login'));
const CashierDashboard = lazy(() => import('./pages/cashier/CashierDashboard'));
const SaleReturns = lazy(() => import('./pages/cashier/SaleReturns'));
const SuperadminDashboard = lazy(() => import('./pages/superadmin/SuperadminDashboard'));
const Categories = lazy(() => import('./pages/superadmin/Categories'));
const Products = lazy(() => import('./pages/superadmin/Products'));
const Suppliers = lazy(() => import('./pages/superadmin/Suppliers'));
const Materials = lazy(() => import('./pages/superadmin/Materials'));
const ProductPlannings = lazy(() => import('./pages/superadmin/ProductPlannings'));
const ProductionPlannings = lazy(() => import('./pages/superadmin/ProductionPlannings'));
const Users = lazy(() => import('./pages/superadmin/Users'));
const CashierSessions = lazy(() => import('./pages/superadmin/CashierSessions'));
const Settings = lazy(() => import('./pages/superadmin/Settings'));
const Vouchers = lazy(() => import('./pages/superadmin/Vouchers'));
const Accounts = lazy(() => import('./pages/superadmin/Accounts'));
const ExpenseCategories = lazy(() => import('./pages/superadmin/ExpenseCategories'));
const Expenses = lazy(() => import('./pages/superadmin/Expenses'));
const CapitalDeposits = lazy(() => import('./pages/superadmin/CapitalDeposits'));
const GeneralLedger = lazy(() => import('./pages/superadmin/GeneralLedger'));
const PaymentMethods = lazy(() => import('./pages/superadmin/PaymentMethods'));
const ProfitLoss = lazy(() => import('./pages/superadmin/reports/ProfitLoss'));
const BalanceSheet = lazy(() => import('./pages/superadmin/reports/BalanceSheet'));
const CashFlow = lazy(() => import('./pages/superadmin/reports/CashFlow'));
const SalesHistory = lazy(() => import('./pages/superadmin/reports/SalesHistory'));
const StockReports = lazy(() => import('./pages/superadmin/reports/StockReports'));
const ProfitAllocation = lazy(() => import('./pages/superadmin/reports/ProfitAllocation'));
const DeveloperPortal = lazy(() => import('./pages/developer/DeveloperPortal'));
const DeveloperLogin = lazy(() => import('./pages/developer/DeveloperLogin'));
const Stores = lazy(() => import('./pages/developer/Stores'));
const RegisterStore = lazy(() => import('./pages/RegisterStore'));
const Payouts = lazy(() => import('./pages/superadmin/Payouts'));
const TaxPayments = lazy(() => import('./pages/superadmin/TaxPayments'));

const RouteFallback = () => (
  <div
    style={{
      minHeight: '50vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '0.6rem',
      color: 'var(--text-muted)',
      fontSize: '0.875rem',
      fontWeight: 500,
    }}
  >
    <Loader2 size={18} className="animate-spin" style={{ color: 'var(--accent)' }} />
    <span>Memuat halaman...</span>
  </div>
);

const RouteChangeTracker = () => {
  const location = useLocation();
  const prevPathRef = useRef(location.pathname);
  useEffect(() => {
    // Lewati dismiss pada initial mount agar toast "Sesi berakhir" di halaman login tidak langsung terhapus
    if (prevPathRef.current !== location.pathname) {
      prevPathRef.current = location.pathname;
      toast.dismiss();
    }
  }, [location.pathname]);
  return null;
};

const consumePostLoginRedirect = (isDeveloper, isSuperadmin, fallback) => {
  try {
    const saved = sessionStorage.getItem('post_login_redirect');
    if (!saved) return fallback;
    sessionStorage.removeItem('post_login_redirect');
    if (!saved.startsWith('/') || saved.startsWith('//')) return fallback;
    if (saved === '/login' || saved === '/developer/login' || saved === '/register-store') return fallback;

    const isDevPath =
      saved.startsWith('/superadmin/developer-portal') || saved.startsWith('/superadmin/stores');
    if (isDeveloper) {
      return isDevPath ? saved : fallback;
    }
    if (isSuperadmin) {
      return saved.startsWith('/superadmin/') && !isDevPath ? saved : fallback;
    }
    return saved.startsWith('/cashier') ? saved : fallback;
  } catch {
    return fallback;
  }
};

const App = () => {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div
        style={{
          height: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '0.6rem',
          background: 'var(--bg-app)',
          color: 'var(--text-muted)',
          fontWeight: 500,
        }}
      >
        <Loader2 size={20} className="animate-spin" style={{ color: 'var(--accent)' }} />
        <span>Memuat aplikasi...</span>
      </div>
    );
  }

  const isDeveloper = user && (
    user.role === 'Developer' ||
    (Array.isArray(user.roles) && user.roles.some((r) => (typeof r === 'string' ? r : r.name) === 'Developer'))
  );

  const isSuperadmin = user && (
    user.role === 'Superadmin' ||
    (Array.isArray(user.roles) && user.roles.some((r) => (typeof r === 'string' ? r : r.name) === 'Superadmin'))
  );

  const defaultLanding = isDeveloper ? '/superadmin/developer-portal' : (isSuperadmin ? '/superadmin/dashboard' : '/cashier');
  const postLoginTarget = user ? consumePostLoginRedirect(isDeveloper, isSuperadmin, defaultLanding) : defaultLanding;

  return (
    <Router>
      <RouteChangeTracker />
      <Toaster
        position="top-center"
        containerStyle={{ zIndex: 999999 }}
        toastOptions={{
          duration: 3000,
          style: {
            background: 'var(--bg-panel)',
            color: 'var(--text-main)',
            border: '1px solid var(--border)',
            borderRadius: '10px',
            boxShadow: 'var(--shadow-lg)',
            padding: '10px 14px',
            fontWeight: 600,
            fontSize: '0.85rem',
            cursor: 'pointer',
          },
        }}
      >
        {(t) => (
          <ToastBar toast={t}>
            {({ icon, message }) => (
              <div
                onClick={() => toast.dismiss(t.id)}
                style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', width: '100%' }}
              >
                {icon}
                {message}
                {t.type !== 'loading' && (
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      toast.dismiss(t.id);
                    }}
                    style={{
                      marginLeft: '10px',
                      cursor: 'pointer',
                      opacity: 0.5,
                      fontSize: '13px',
                      fontWeight: 'bold',
                      lineHeight: 1,
                      padding: '2px 4px',
                      borderRadius: '4px',
                    }}
                  >
                    ✕
                  </span>
                )}
              </div>
            )}
          </ToastBar>
        )}
      </Toaster>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/login" element={user ? <Navigate to={postLoginTarget} replace /> : <Login />} />
          <Route path="/developer/login" element={user ? <Navigate to={postLoginTarget} replace /> : <DeveloperLogin />} />
          <Route path="/register-store" element={user ? <Navigate to={postLoginTarget} replace /> : <RegisterStore />} />

          {/* Redirect root to appropriate dashboard */}
          <Route path="/" element={user ? <Navigate to={defaultLanding} replace /> : <Navigate to="/login" replace />} />

          {/* Cashier Routes (Strict Kasir-only isolation) */}
          <Route
            path="/cashier"
            element={
              <ProtectedRoute allowedRoles={['Kasir']}>
                <CashierDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/cashier/returns"
            element={
              <ProtectedRoute allowedRoles={['Kasir']}>
                <SaleReturns />
              </ProtectedRoute>
            }
          />

          {/* Superadmin & Developer Routes */}
          <Route
            path="/superadmin/*"
            element={
              <ProtectedRoute allowedRoles={['Superadmin', 'Developer']}>
                <SuperadminLayout>
                  <Suspense fallback={<RouteFallback />}>
                    <Routes>
                      <Route
                        path="developer-portal"
                        element={
                          <ProtectedRoute allowedRoles={['Developer']}>
                            <DeveloperPortal />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="stores"
                        element={
                          <ProtectedRoute allowedRoles={['Developer']}>
                            <Stores />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        element={
                          <ProtectedRoute allowedRoles={['Superadmin']}>
                            <Outlet />
                          </ProtectedRoute>
                        }
                      >
                        <Route path="dashboard" element={<SuperadminDashboard />} />
                        <Route path="categories" element={<Categories />} />
                        <Route path="products" element={<Products />} />
                        <Route path="suppliers" element={<Suppliers />} />
                        <Route path="materials" element={<Materials />} />
                        <Route path="purchase" element={<ProductPlannings />} />
                        <Route path="production" element={<ProductionPlannings />} />
                        <Route path="users" element={<Users />} />
                        <Route path="cashier-sessions" element={<CashierSessions />} />
                        <Route path="vouchers" element={<Vouchers />} />
                        <Route path="settings" element={<Settings />} />
                        <Route path="accounts" element={<Accounts />} />
                        <Route path="tax-payments" element={<TaxPayments />} />
                        <Route path="payouts" element={<Payouts />} />
                        <Route path="expense-categories" element={<ExpenseCategories />} />
                        <Route path="expenses" element={<Expenses />} />
                        <Route path="capital-deposits" element={<CapitalDeposits />} />
                        <Route path="general-ledger" element={<GeneralLedger />} />
                        <Route path="payment-methods" element={<PaymentMethods />} />
                        <Route path="reports/profit-loss" element={<ProfitLoss />} />
                        <Route path="reports/balance-sheet" element={<BalanceSheet />} />
                        <Route path="reports/cash-flow" element={<CashFlow />} />
                        <Route path="reports/stock" element={<StockReports />} />
                        <Route path="reports/sales" element={<SalesHistory />} />
                        <Route path="reports/profit-allocation" element={<ProfitAllocation />} />
                      </Route>
                      <Route path="*" element={<Navigate to={isDeveloper ? '/superadmin/developer-portal' : '/superadmin/dashboard'} replace />} />
                    </Routes>
                  </Suspense>
                </SuperadminLayout>
              </ProtectedRoute>
            }
          />

          {/* Catch All */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </Router>
  );
};

export default App;
