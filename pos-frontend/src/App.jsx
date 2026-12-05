import React, { useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext';
import { useTheme } from './ThemeContext';
import Login from './Login';
import CashierDashboard from './pages/cashier/CashierDashboard';
import SaleReturns from './pages/cashier/SaleReturns';
import ProtectedRoute from './components/ProtectedRoute';
import SuperadminLayout from './components/layouts/SuperadminLayout';
import SuperadminDashboard from './pages/superadmin/SuperadminDashboard';
import Categories from './pages/superadmin/Categories';
import Products from './pages/superadmin/Products';
import Suppliers from './pages/superadmin/Suppliers';
import Materials from './pages/superadmin/Materials';
import ProductPlannings from './pages/superadmin/ProductPlannings';
import ProductionPlannings from './pages/superadmin/ProductionPlannings';
import Users from './pages/superadmin/Users';
import CashierSessions from './pages/superadmin/CashierSessions';
import Settings from './pages/superadmin/Settings';
import Vouchers from './pages/superadmin/Vouchers';
import Accounts from './pages/superadmin/Accounts';
import ExpenseCategories from './pages/superadmin/ExpenseCategories';
import Expenses from './pages/superadmin/Expenses';
import CapitalDeposits from './pages/superadmin/CapitalDeposits';
import GeneralLedger from './pages/superadmin/GeneralLedger';
import PaymentMethods from './pages/superadmin/PaymentMethods';
import ProfitLoss from './pages/superadmin/reports/ProfitLoss';
import BalanceSheet from './pages/superadmin/reports/BalanceSheet';
import CashFlow from './pages/superadmin/reports/CashFlow';
import SalesHistory from './pages/superadmin/reports/SalesHistory';
import StockReports from './pages/superadmin/reports/StockReports';
import ProfitAllocation from './pages/superadmin/reports/ProfitAllocation';
import DeveloperPortal from './pages/developer/DeveloperPortal';
import DeveloperLogin from './pages/developer/DeveloperLogin';
import Stores from './pages/developer/Stores';
import RegisterStore from './pages/RegisterStore';
import Payouts from './pages/superadmin/Payouts';
import TaxPayments from './pages/superadmin/TaxPayments';
import { Moon, Sun } from 'lucide-react';
import toast, { Toaster, ToastBar } from 'react-hot-toast';

const RouteChangeTracker = () => {
  const location = useLocation();
  useEffect(() => {
    toast.dismiss();
  }, [location]);
  return null;
};

const App = () => {
  const { user, loading } = useAuth();
  const { theme, toggleTheme } = useTheme();

  if (loading) {
    return <div style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>Loading...</div>;
  }

  const isDeveloper = user && (
    user.role === 'Developer' || 
    (Array.isArray(user.roles) && user.roles.some(r => (typeof r === 'string' ? r : r.name) === 'Developer'))
  );

  const isSuperadmin = user && (
    user.role === 'Superadmin' || 
    (Array.isArray(user.roles) && user.roles.some(r => (typeof r === 'string' ? r : r.name) === 'Superadmin'))
  );

  const defaultLanding = isDeveloper ? '/superadmin/developer-portal' : (isSuperadmin ? '/superadmin/dashboard' : '/cashier');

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
            borderRadius: '12px',
            boxShadow: 'var(--shadow-lg)',
            padding: '12px 16px',
            fontWeight: '600',
            fontSize: '0.9rem',
            cursor: 'pointer'
          } 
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
                      marginLeft: '12px',
                      cursor: 'pointer',
                      opacity: 0.5,
                      fontSize: '14px',
                      fontWeight: 'bold',
                      lineHeight: 1,
                      padding: '2px 4px',
                      borderRadius: '4px',
                      transition: 'opacity 0.2s'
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
      <Routes>
        <Route path="/login" element={user ? <Navigate to={defaultLanding} replace /> : <Login />} />
        <Route path="/developer/login" element={user ? <Navigate to={defaultLanding} replace /> : <DeveloperLogin />} />
        <Route path="/register-store" element={user ? <Navigate to={defaultLanding} replace /> : <RegisterStore />} />
        
        {/* Redirect root to appropriate dashboard */}
        <Route path="/" element={user ? <Navigate to={defaultLanding} replace /> : <Navigate to="/login" replace />} />
        
        {/* Cashier Routes */}
        <Route path="/cashier" element={
          <ProtectedRoute allowedRoles={['Kasir', 'Superadmin', 'Developer']}>
            <CashierDashboard />
          </ProtectedRoute>
        } />
        <Route path="/cashier/returns" element={
          <ProtectedRoute allowedRoles={['Kasir', 'Superadmin', 'Developer']}>
            <SaleReturns />
          </ProtectedRoute>
        } />

        {/* Superadmin & Developer Routes */}
        <Route path="/superadmin/*" element={
          <ProtectedRoute allowedRoles={['Superadmin', 'Developer']}>
            <SuperadminLayout>
              <Routes>
                <Route path="developer-portal" element={<DeveloperPortal />} />
                <Route path="stores" element={<Stores />} />
                <Route path="dashboard" element={isDeveloper ? <Navigate to="/superadmin/developer-portal" replace /> : <SuperadminDashboard />} />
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
                <Route path="*" element={<Navigate to={isDeveloper ? "/superadmin/developer-portal" : "/superadmin/dashboard"} replace />} />
              </Routes>
            </SuperadminLayout>
          </ProtectedRoute>
        } />
        
        {/* Catch All */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Router>
  );
};

export default App;
