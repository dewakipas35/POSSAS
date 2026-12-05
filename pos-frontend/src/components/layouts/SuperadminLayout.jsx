import React, { useState } from 'react';
import ConfirmModal from '../ConfirmModal';
import ChatbotWidget from '../ChatbotWidget';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { 
  LayoutDashboard, 
  Tags, 
  Package, 
  Users, 
  Settings, 
  LogOut, 
  Menu,
  X,
  Store,
  ChevronRight,
  Truck,
  Box,
  ShoppingCart,
  Factory,
  Sun,
  Moon,
  Ticket,
  Wallet,
  Receipt,
  Landmark,
  BookOpen,
  Briefcase,
  TrendingUp,
  Scale,
  Coins,
  PackageCheck,
  Percent,
  CreditCard,
  Terminal,
  Crown,
  Building2,
  Banknote
} from 'lucide-react';
import { useAuth } from '../../AuthContext';
import { useTheme } from '../../ThemeContext';
import { useSettings } from '../../SettingsContext';
import api from '../../api';
import toast from 'react-hot-toast';

const SuperadminLayout = ({ children }) => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { settings } = useSettings();
  const navigate = useNavigate();
  const location = useLocation();

  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const confirmLogout = () => {
    setShowLogoutModal(true);
  };

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await logout();
      localStorage.removeItem('token');
      navigate('/login', { replace: true });
    } catch (e) {
      toast.error('Gagal logout');
    } finally {
      setIsLoggingOut(false);
      setShowLogoutModal(false);
    }
  };

  const isDeveloper = user?.roles?.some(r => (typeof r === 'string' ? r : r.name) === 'Developer') || user?.role === 'Developer';

  const developerNavItems = [
    { name: 'Developer Portal', icon: <Terminal size={20} />, path: '/superadmin/developer-portal' },
    { name: 'Kelola Toko & Pengguna', icon: <Building2 size={20} />, path: '/superadmin/stores' },
  ];

  const navItems = [
    { name: 'Dashboard', icon: <LayoutDashboard size={20} />, path: '/superadmin/dashboard' },
    { name: 'Kategori', icon: <Tags size={20} />, path: '/superadmin/categories' },
    { name: 'Produk', icon: <Package size={20} />, path: '/superadmin/products' },
    { name: 'Bahan Baku', icon: <Box size={20} />, path: '/superadmin/materials' },
    { name: 'Supplier', icon: <Truck size={20} />, path: '/superadmin/suppliers' },
    { name: 'Pembelian (PO)', icon: <ShoppingCart size={20} />, path: '/superadmin/purchase' },
    { name: 'Produksi', icon: <Factory size={20} />, path: '/superadmin/production' },
    { name: 'Voucher Promo', icon: <Ticket size={20} />, path: '/superadmin/vouchers' },
    { name: 'Pengguna', icon: <Users size={20} />, path: '/superadmin/users' },
    { name: 'Sesi Kasir', icon: <Store size={20} />, path: '/superadmin/cashier-sessions' },
    { name: 'Metode Pembayaran', icon: <CreditCard size={20} />, path: '/superadmin/payment-methods' },
    { name: 'Pengaturan Toko', icon: <Settings size={20} />, path: '/superadmin/settings' },
  ];

  const financeItems = [
    { name: 'Daftar Kas & Akun', icon: <Wallet size={20} />, path: '/superadmin/accounts' },
    { name: 'Setor Pajak (PPN)', icon: <Landmark size={20} />, path: '/superadmin/tax-payments' },
    { name: 'Pencairan Saldo QRIS', icon: <Banknote size={20} />, path: '/superadmin/payouts' },
    { name: 'Kategori Pengeluaran', icon: <Tags size={20} />, path: '/superadmin/expense-categories' },
    { name: 'Pengeluaran', icon: <Receipt size={20} />, path: '/superadmin/expenses' },
    { name: 'Suntik & Tarik Dana', icon: <Briefcase size={20} />, path: '/superadmin/capital-deposits' },
    { name: 'Buku Besar', icon: <BookOpen size={20} />, path: '/superadmin/general-ledger' },
  ];

  const reportItems = [
    { name: 'Laba Rugi', icon: <TrendingUp size={20} />, path: '/superadmin/reports/profit-loss' },
    { name: 'Neraca', icon: <Scale size={20} />, path: '/superadmin/reports/balance-sheet' },
    { name: 'Arus Kas', icon: <Coins size={20} />, path: '/superadmin/reports/cash-flow' },
    { name: 'Laporan Penjualan', icon: <Receipt size={20} />, path: '/superadmin/reports/sales' },
    { name: 'Stok Barang', icon: <PackageCheck size={20} />, path: '/superadmin/reports/stock' },
    { name: 'Tarik Keuntungan', icon: <Percent size={20} />, path: '/superadmin/reports/profit-allocation' },
  ];

  return (
    <div style={{ display: 'flex', height: '100vh', overflow: 'hidden', background: 'var(--bg-main)', color: 'var(--text-main)', transition: 'all 0.3s' }}>
      <ConfirmModal
        isOpen={showLogoutModal}
        title="Konfirmasi Keluar"
        message="Apakah Anda yakin ingin keluar dari sistem Superadmin?"
        confirmText="Ya, Keluar"
        cancelText="Batal"
        confirmVariant="danger"
        loading={isLoggingOut}
        onConfirm={handleLogout}
        onCancel={() => !isLoggingOut && setShowLogoutModal(false)}
      />
      {/* Sidebar */}
      <aside style={{ 
        width: isSidebarOpen ? '260px' : '80px', 
        background: 'var(--bg-panel)', 
        borderRight: '1px solid var(--border-color)', 
        transition: 'width 0.3s ease',
        display: 'flex',
        flexDirection: 'column',
        boxShadow: 'var(--shadow-lg)'
      }}>
        <div style={{ 
          padding: isSidebarOpen ? '1.25rem' : '1.25rem 0', 
          display: 'flex', 
          alignItems: 'center', 
          justifyContent: isSidebarOpen ? 'space-between' : 'center', 
          borderBottom: '1px solid var(--border-color)',
          minHeight: '73px',
          boxSizing: 'border-box'
        }}>
          {isSidebarOpen ? (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', overflow: 'hidden' }}>
                {isDeveloper ? (
                  <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', flexShrink: 0 }}>
                    <Terminal size={18} />
                  </div>
                ) : settings.store_logo ? (
                  <img 
                    src={settings.store_logo} 
                    alt="Logo" 
                    style={{ width: '32px', height: '32px', objectFit: 'contain', borderRadius: '8px', flexShrink: 0 }} 
                  />
                ) : (
                  <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: 'linear-gradient(135deg, var(--accent) 0%, #a855f7 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', flexShrink: 0 }}>
                    <Store size={18} />
                  </div>
                )}
                <h1 style={{ margin: 0, fontSize: '1.15rem', fontWeight: '800', background: isDeveloper ? 'linear-gradient(90deg, #f59e0b 0%, #d97706 100%)' : 'linear-gradient(90deg, var(--accent) 0%, #a855f7 100%)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {isDeveloper ? 'Dev Platform' : (user?.store?.name || settings.store_name || 'POS System')}
                </h1>
              </div>
              <button 
                onClick={() => setIsSidebarOpen(false)} 
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex', flexShrink: 0 }}
                title="Tutup Menu"
              >
                <X size={22} />
              </button>
            </>
          ) : (
            <button 
              onClick={() => setIsSidebarOpen(true)} 
              style={{ background: 'transparent', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', padding: '0', color: 'var(--text-muted)' }}
              title="Buka Menu"
            >
              {isDeveloper ? (
                <div style={{ width: '36px', height: '36px', borderRadius: '8px', background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white' }}>
                  <Terminal size={20} />
                </div>
              ) : settings.store_logo ? (
                <img 
                  src={settings.store_logo} 
                  alt="Logo" 
                  style={{ width: '36px', height: '36px', objectFit: 'contain', borderRadius: '8px' }} 
                />
              ) : (
                <Menu size={24} />
              )}
            </button>
          )}
        </div>

        <nav style={{ flex: 1, padding: '1.5rem 1rem', display: 'flex', flexDirection: 'column', gap: '0.5rem', overflowY: 'auto' }}>
          {isDeveloper ? (
            /* --- TAMPILAN KHUSUS DEVELOPER (PLATFORM OWNER) --- */
            <>
              <div style={{ marginBottom: '0.5rem', paddingLeft: isSidebarOpen ? '1rem' : '0', textAlign: isSidebarOpen ? 'left' : 'center' }}>
                <span style={{ fontSize: '0.75rem', fontWeight: '800', color: '#f59e0b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  {isSidebarOpen ? '👑 Platform Master' : '👑'}
                </span>
              </div>

              {developerNavItems.map((item) => {
                const isActive = location.pathname === item.path;
                return (
                  <button
                    key={item.path}
                    onClick={() => navigate(item.path)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '1rem',
                      padding: '1rem',
                      borderRadius: '12px',
                      background: isActive ? 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)' : 'transparent',
                      color: isActive ? 'white' : 'var(--text-secondary)',
                      border: 'none',
                      cursor: 'pointer',
                      justifyContent: isSidebarOpen ? 'flex-start' : 'center',
                      transition: 'all 0.2s',
                      fontWeight: isActive ? '700' : '500'
                    }}
                    className={!isActive ? 'hover-bg' : ''}
                    title={!isSidebarOpen ? item.name : ''}
                  >
                    {item.icon}
                    {isSidebarOpen && <span>{item.name}</span>}
                  </button>
                );
              })}
            </>
          ) : (
            /* --- TAMPILAN OPERASIONAL SUPERADMIN (PEMILIK TOKO) --- */
            <>
              {navItems.map((item) => {
                const isActive = location.pathname.startsWith(item.path);
                return (
                  <button
                    key={item.path}
                    onClick={() => navigate(item.path)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '1rem',
                      padding: '1rem',
                      borderRadius: '12px',
                      background: isActive ? 'var(--accent)' : 'transparent',
                      color: isActive ? 'white' : 'var(--text-secondary)',
                      border: 'none',
                      cursor: 'pointer',
                      justifyContent: isSidebarOpen ? 'flex-start' : 'center',
                      transition: 'all 0.2s',
                      fontWeight: isActive ? '600' : '500'
                    }}
                    className={!isActive ? 'hover-bg' : ''}
                    title={!isSidebarOpen ? item.name : ''}
                  >
                    {item.icon}
                    {isSidebarOpen && <span>{item.name}</span>}
                  </button>
                );
              })}

              <div style={{ marginTop: '1rem', marginBottom: '0.5rem', paddingLeft: isSidebarOpen ? '1rem' : '0', textAlign: isSidebarOpen ? 'left' : 'center' }}>
                <span style={{ fontSize: '0.75rem', fontWeight: 'bold', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  {isSidebarOpen ? 'Keuangan' : '---'}
                </span>
              </div>

              {financeItems.map((item) => {
                const isActive = location.pathname.startsWith(item.path);
                return (
                  <button
                    key={item.path}
                    onClick={() => navigate(item.path)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '1rem',
                      padding: '1rem',
                      borderRadius: '12px',
                      background: isActive ? 'var(--accent)' : 'transparent',
                      color: isActive ? 'white' : 'var(--text-secondary)',
                      border: 'none',
                      cursor: 'pointer',
                      justifyContent: isSidebarOpen ? 'flex-start' : 'center',
                      transition: 'all 0.2s',
                      fontWeight: isActive ? '600' : '500'
                    }}
                    className={!isActive ? 'hover-bg' : ''}
                    title={!isSidebarOpen ? item.name : ''}
                  >
                    {item.icon}
                    {isSidebarOpen && <span>{item.name}</span>}
                  </button>
                );
              })}

              <div style={{ marginTop: '1rem', marginBottom: '0.5rem', paddingLeft: isSidebarOpen ? '1rem' : '0', textAlign: isSidebarOpen ? 'left' : 'center' }}>
                <span style={{ fontSize: '0.75rem', fontWeight: 'bold', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  {isSidebarOpen ? 'Laporan' : '---'}
                </span>
              </div>

              {reportItems.map((item) => {
                const isActive = location.pathname.startsWith(item.path);
                return (
                  <button
                    key={item.path}
                    onClick={() => navigate(item.path)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '1rem',
                      padding: '1rem',
                      borderRadius: '12px',
                      background: isActive ? 'var(--accent)' : 'transparent',
                      color: isActive ? 'white' : 'var(--text-secondary)',
                      border: 'none',
                      cursor: 'pointer',
                      justifyContent: isSidebarOpen ? 'flex-start' : 'center',
                      transition: 'all 0.2s',
                      fontWeight: isActive ? '600' : '500'
                    }}
                    className={!isActive ? 'hover-bg' : ''}
                    title={!isSidebarOpen ? item.name : ''}
                  >
                    {item.icon}
                    {isSidebarOpen && <span>{item.name}</span>}
                  </button>
                );
              })}
            </>
          )}
        </nav>

        <div style={{ padding: '1.5rem', borderTop: '1px solid var(--border-color)' }}>
          <button
            onClick={confirmLogout}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '1rem',
              padding: '1rem',
              width: '100%',
              borderRadius: '12px',
              background: 'rgba(239, 68, 68, 0.1)',
              color: 'var(--danger)',
              border: 'none',
              cursor: 'pointer',
              justifyContent: isSidebarOpen ? 'flex-start' : 'center',
              fontWeight: 'bold',
              transition: 'all 0.2s'
            }}
            title={!isSidebarOpen ? 'Logout' : ''}
          >
            <LogOut size={20} />
            {isSidebarOpen && <span>Logout</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {/* Topbar */}
        <header style={{ 
          height: '70px', 
          background: 'var(--bg-panel)', 
          borderBottom: '1px solid var(--border-color)', 
          display: 'flex', 
          alignItems: 'center', 
          justifyContent: 'space-between',
          padding: '0 2rem',
          backdropFilter: 'blur(10px)',
          position: 'sticky',
          top: 0,
          zIndex: 10
        }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.1rem', color: 'var(--text-main)', fontWeight: '600' }}>
              {[...navItems, ...financeItems, ...reportItems].find(i => location.pathname.startsWith(i.path))?.name || 'Superadmin Panel'}
            </h2>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem' }}>
            {user?.store?.code && (
              <div 
                onClick={() => {
                  navigator.clipboard.writeText(user.store.code);
                  toast.success(`Kode Toko "${user.store.code}" berhasil disalin!`);
                }}
                style={{
                  background: 'var(--bg-main)',
                  border: '1px solid var(--border-color)',
                  padding: '6px 14px',
                  borderRadius: '20px',
                  fontSize: '0.82rem',
                  fontWeight: '700',
                  color: 'var(--accent)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  boxShadow: 'var(--shadow-sm)'
                }}
                title="Klik untuk salin kode toko kasir"
              >
                <span>🏪 Kode Toko: <strong>{user.store.code}</strong></span>
              </div>
            )}
            <button onClick={toggleTheme} style={{ background: 'var(--bg-main)', border: '1px solid var(--border-color)', width: '40px', height: '40px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: 'var(--text-main)' }}>
              {theme === 'light' ? <Moon size={20} /> : <Sun size={20} />}
            </button>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: 'linear-gradient(135deg, var(--accent) 0%, #a855f7 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', fontWeight: 'bold' }}>
                {user?.name?.charAt(0).toUpperCase()}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <span style={{ fontSize: '0.9rem', fontWeight: 'bold', color: 'var(--text-main)' }}>{user?.name}</span>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{user?.role}</span>
              </div>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <div className="custom-scrollbar" style={{ flex: 1, padding: '2rem', overflowY: 'auto' }}>
          {children}
        </div>
      </main>
      <ChatbotWidget />
    </div>
  );
};

export default SuperadminLayout;
