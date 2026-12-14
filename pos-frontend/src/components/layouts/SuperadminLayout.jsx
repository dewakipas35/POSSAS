import React, { useState, useEffect, useMemo } from 'react';
import ConfirmModal from '../ConfirmModal';
import ChatbotWidget from '../ChatbotWidget';
import AccentPicker from '../AccentPicker';
import CommandMenu from '../CommandMenu';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Tags,
  Package,
  Users,
  Settings,
  LogOut,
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
  Building2,
  Banknote,
  Search,
  PanelLeftClose,
  PanelLeftOpen,
  Copy,
} from 'lucide-react';
import { useAuth } from '../../AuthContext';
import { useTheme } from '../../ThemeContext';
import { useSettings } from '../../SettingsContext';
import { copyTextToClipboard } from '../../utils/clipboard';
import toast from 'react-hot-toast';

const SuperadminLayout = ({ children }) => {
  const [isCollapsed, setIsCollapsed] = useState(() => {
    return localStorage.getItem('sa_sidebar_collapsed') === 'true';
  });
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [isCommandOpen, setIsCommandOpen] = useState(false);

  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { settings } = useSettings();
  const navigate = useNavigate();
  const location = useLocation();

  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  useEffect(() => {
    localStorage.setItem('sa_sidebar_collapsed', String(isCollapsed));
  }, [isCollapsed]);

  // Close mobile drawer on route change
  useEffect(() => {
    setIsMobileOpen(false);
  }, [location.pathname]);

  // Global Ctrl+K / Cmd+K shortcut for CommandMenu
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const confirmLogout = () => {
    setShowLogoutModal(true);
  };

  const isDeveloper =
    user?.roles?.some((r) => (typeof r === 'string' ? r : r.name) === 'Developer') ||
    user?.role === 'Developer';

  const handleLogout = async () => {
    setIsLoggingOut(true);
    const targetLogin = isDeveloper ? '/developer/login' : '/login';
    try {
      await logout();
      localStorage.removeItem('token');
      navigate(targetLogin, { replace: true });
    } catch (e) {
      toast.error('Gagal logout');
    } finally {
      setIsLoggingOut(false);
      setShowLogoutModal(false);
    }
  };

  const menuGroups = useMemo(() => {
    if (isDeveloper) {
      return [
        {
          label: 'Platform Master',
          items: [
            { name: 'Developer Portal', icon: <Terminal size={17} />, path: '/superadmin/developer-portal', keywords: 'midtrans fee payout' },
            { name: 'Kelola Toko & Pengguna', icon: <Building2 size={17} />, path: '/superadmin/stores', keywords: 'tenant store user' },
          ],
        },
      ];
    }

    return [
      {
        label: 'Utama',
        items: [
          { name: 'Dashboard', icon: <LayoutDashboard size={17} />, path: '/superadmin/dashboard', keywords: 'ringkasan omzet kpi' },
        ],
      },
      {
        label: 'Inventori & Katalog',
        items: [
          { name: 'Produk', icon: <Package size={17} />, path: '/superadmin/products', keywords: 'barang katalog stok harga' },
          { name: 'Kategori', icon: <Tags size={17} />, path: '/superadmin/categories', keywords: 'grup produk' },
          { name: 'Bahan Baku', icon: <Box size={17} />, path: '/superadmin/materials', keywords: 'material ingredient' },
          { name: 'Pembelian (PO)', icon: <ShoppingCart size={17} />, path: '/superadmin/purchase', keywords: 'kulakan restok' },
          { name: 'Produksi', icon: <Factory size={17} />, path: '/superadmin/production', keywords: 'racik manufaktur' },
          { name: 'Supplier', icon: <Truck size={17} />, path: '/superadmin/suppliers', keywords: 'pemasok vendor' },
        ],
      },
      {
        label: 'Penjualan & Operasional',
        items: [
          { name: 'Laporan Penjualan', icon: <Receipt size={17} />, path: '/superadmin/reports/sales', keywords: 'transaksi histori struk' },
          { name: 'Sesi Kasir', icon: <Store size={17} />, path: '/superadmin/cashier-sessions', keywords: 'shift buka tutup laci' },
          { name: 'Metode Pembayaran', icon: <CreditCard size={17} />, path: '/superadmin/payment-methods', keywords: 'tunai qris transfer' },
          { name: 'Voucher Promo', icon: <Ticket size={17} />, path: '/superadmin/vouchers', keywords: 'diskon kupon' },
        ],
      },
      {
        label: 'Keuangan & Akuntansi',
        items: [
          { name: 'Daftar Kas & Akun', icon: <Wallet size={17} />, path: '/superadmin/accounts', keywords: 'coa bank saldo' },
          { name: 'Pengeluaran', icon: <Receipt size={17} />, path: '/superadmin/expenses', keywords: 'biaya operasional' },
          { name: 'Kategori Pengeluaran', icon: <Tags size={17} />, path: '/superadmin/expense-categories', keywords: 'pos biaya' },
          { name: 'Suntik & Tarik Dana', icon: <Briefcase size={17} />, path: '/superadmin/capital-deposits', keywords: 'modal prive' },
          { name: 'Setor Pajak (PPN)', icon: <Landmark size={17} />, path: '/superadmin/tax-payments', keywords: 'pajak tax' },
          { name: 'Pencairan Saldo QRIS', icon: <Banknote size={17} />, path: '/superadmin/payouts', keywords: 'withdraw settlement' },
          { name: 'Buku Besar', icon: <BookOpen size={17} />, path: '/superadmin/general-ledger', keywords: 'jurnal akuntansi' },
        ],
      },
      {
        label: 'Laporan',
        items: [
          { name: 'Laba Rugi', icon: <TrendingUp size={17} />, path: '/superadmin/reports/profit-loss', keywords: 'profit loss income' },
          { name: 'Neraca', icon: <Scale size={17} />, path: '/superadmin/reports/balance-sheet', keywords: 'balance sheet aset ekuitas' },
          { name: 'Arus Kas', icon: <Coins size={17} />, path: '/superadmin/reports/cash-flow', keywords: 'cash flow' },
          { name: 'Stok Barang', icon: <PackageCheck size={17} />, path: '/superadmin/reports/stock', keywords: 'persediaan mutasi' },
          { name: 'Tarik Keuntungan', icon: <Percent size={17} />, path: '/superadmin/reports/profit-allocation', keywords: 'alokasi profit dividen' },
        ],
      },
      {
        label: 'Sistem',
        items: [
          { name: 'Pengguna', icon: <Users size={17} />, path: '/superadmin/users', keywords: 'kasir staff akun' },
          { name: 'Pengaturan Toko', icon: <Settings size={17} />, path: '/superadmin/settings', keywords: 'profil logo struk' },
        ],
      },
    ];
  }, [isDeveloper]);

  // Determine current breadcrumb (group + active item)
  const activeBreadcrumb = useMemo(() => {
    for (const grp of menuGroups) {
      for (const item of grp.items) {
        if (
          item.path === location.pathname ||
          location.pathname.startsWith(item.path)
        ) {
          return { group: grp.label, name: item.name };
        }
      }
    }
    return { group: isDeveloper ? 'Platform' : 'Backoffice', name: 'Superadmin Panel' };
  }, [menuGroups, location.pathname, isDeveloper]);

  const brandName = isDeveloper
    ? 'Dev Platform'
    : user?.store?.name || settings.store_name || 'POS System';

  const userInitial = (user?.name || 'U').charAt(0).toUpperCase();

  return (
    <div className="sa-shell">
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

      <CommandMenu
        isOpen={isCommandOpen}
        onClose={() => setIsCommandOpen(false)}
        groups={menuGroups}
        onNavigate={(path) => navigate(path)}
      />

      {/* Mobile Backdrop */}
      {isMobileOpen && (
        <div
          className="sa-mobile-backdrop"
          onClick={() => setIsMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`sa-sidebar ${isCollapsed ? 'collapsed' : ''} ${isMobileOpen ? 'mobile-open' : ''}`}
      >
        {/* Brand Header */}
        <div className="sa-sidebar-header">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              minWidth: 0,
              overflow: 'hidden',
            }}
          >
            {isDeveloper ? (
              <div
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '8px',
                  background: '#d97706',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#ffffff',
                  flexShrink: 0,
                }}
              >
                <Terminal size={17} />
              </div>
            ) : settings.store_logo ? (
              <img
                src={settings.store_logo}
                alt="Logo"
                style={{
                  width: '32px',
                  height: '32px',
                  objectFit: 'contain',
                  borderRadius: '8px',
                  border: '1px solid var(--border)',
                  background: 'var(--bg-subtle)',
                  flexShrink: 0,
                }}
              />
            ) : (
              <div
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '8px',
                  background: 'var(--accent)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--accent-foreground)',
                  flexShrink: 0,
                }}
              >
                <Store size={17} />
              </div>
            )}

            {!isCollapsed && (
              <div style={{ minWidth: 0, overflow: 'hidden' }}>
                <div
                  style={{
                    fontSize: '0.92rem',
                    fontWeight: 700,
                    color: 'var(--text-main)',
                    letterSpacing: '-0.015em',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    lineHeight: 1.25,
                  }}
                >
                  {brandName}
                </div>
                <div
                  style={{
                    fontSize: '0.7rem',
                    color: 'var(--text-muted)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {isDeveloper ? 'Master Console' : 'Backoffice POS'}
                </div>
              </div>
            )}
          </div>

          {/* Mobile Close Button */}
          {isMobileOpen && (
            <button
              type="button"
              onClick={() => setIsMobileOpen(false)}
              className="btn-ghost"
              style={{ width: '30px', height: '30px', minHeight: '30px', padding: 0 }}
              aria-label="Tutup Menu"
            >
              <X size={17} />
            </button>
          )}
        </div>

        {/* Navigation Groups */}
        <nav className="sa-nav" aria-label="Menu Navigasi Utama">
          {menuGroups.map((group, gIdx) => (
            <div key={group.label}>
              {isCollapsed ? (
                gIdx > 0 && <div className="sa-nav-divider" />
              ) : (
                <div className="sa-nav-group-label">{group.label}</div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                {group.items.map((item) => {
                  const isActive = isDeveloper
                    ? location.pathname === item.path
                    : location.pathname.startsWith(item.path);

                  return (
                    <button
                      key={item.path}
                      type="button"
                      onClick={() => navigate(item.path)}
                      className={`sa-nav-item ${
                        isActive ? (isDeveloper ? 'dev-active' : 'active') : ''
                      }`}
                      title={isCollapsed ? item.name : undefined}
                    >
                      <span
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                          color: isActive
                            ? isDeveloper
                              ? 'currentColor'
                              : 'var(--accent)'
                            : 'var(--text-muted)',
                        }}
                      >
                        {item.icon}
                      </span>
                      {!isCollapsed && (
                        <span
                          style={{
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {item.name}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Sidebar Footer: User Profile + Logout */}
        <div className="sa-sidebar-footer">
          {!isCollapsed ? (
            <>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '9px',
                  minWidth: 0,
                  flex: 1,
                }}
              >
                <div
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '8px',
                    background: isDeveloper ? '#d97706' : 'var(--accent)',
                    color: isDeveloper ? '#ffffff' : 'var(--accent-foreground)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 700,
                    fontSize: '0.82rem',
                    flexShrink: 0,
                  }}
                >
                  {userInitial}
                </div>
                <div style={{ minWidth: 0, overflow: 'hidden' }}>
                  <div
                    style={{
                      fontSize: '0.82rem',
                      fontWeight: 600,
                      color: 'var(--text-main)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      lineHeight: 1.25,
                    }}
                  >
                    {user?.name}
                  </div>
                  <div
                    style={{
                      fontSize: '0.72rem',
                      color: 'var(--text-muted)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {user?.role}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={confirmLogout}
                title="Keluar (Logout)"
                aria-label="Keluar"
                className="table-action-btn delete"
                style={{ flexShrink: 0 }}
              >
                <LogOut size={16} />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={confirmLogout}
              title={`Keluar (${user?.name || 'User'})`}
              aria-label="Keluar"
              className="table-action-btn delete"
              style={{ margin: '0 auto' }}
            >
              <LogOut size={16} />
            </button>
          )}
        </div>
      </aside>

      {/* Main Column */}
      <div className="sa-main">
        {/* Sticky Top Header Bar (56px) */}
        <header className="sa-topbar">
          {/* Left: Collapse Toggle + Breadcrumb */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            {/* Desktop Collapse Button */}
            <button
              type="button"
              onClick={() => {
                if (window.innerWidth <= 960) {
                  setIsMobileOpen((prev) => !prev);
                } else {
                  setIsCollapsed((prev) => !prev);
                }
              }}
              className="btn-icon"
              title={isCollapsed ? 'Perluas Sidebar' : 'Ciutkan Sidebar'}
              aria-label="Toggle Sidebar"
            >
              {isMobileOpen ? (
                <X size={16} />
              ) : isCollapsed ? (
                <PanelLeftOpen size={16} />
              ) : (
                <PanelLeftClose size={16} />
              )}
            </button>

            <div
              style={{
                width: '1px',
                height: '18px',
                background: 'var(--border)',
                flexShrink: 0,
              }}
            />

            {/* Breadcrumb */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                minWidth: 0,
                overflow: 'hidden',
              }}
            >
              <span
                className="sa-store-badge-label"
                style={{
                  fontSize: '0.82rem',
                  color: 'var(--text-muted)',
                  fontWeight: 500,
                  whiteSpace: 'nowrap',
                }}
              >
                {activeBreadcrumb.group}
              </span>
              <ChevronRight
                size={14}
                className="sa-store-badge-label"
                style={{ color: 'var(--text-muted)', flexShrink: 0 }}
              />
              <h2
                style={{
                  margin: 0,
                  fontSize: '0.9rem',
                  fontWeight: 600,
                  color: 'var(--text-main)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {activeBreadcrumb.name}
              </h2>
            </div>
          </div>

          {/* Right: Command Search + Store Code + Accent + Theme */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
            <button
              type="button"
              onClick={() => setIsCommandOpen(true)}
              className="sa-cmd-trigger"
              title="Pencarian Menu Cepat (Ctrl+K)"
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px' }}>
                <Search size={14} />
                <span className="sa-cmd-label">Cari menu...</span>
              </span>
              <kbd className="ui-kbd sa-cmd-kbd">Ctrl K</kbd>
            </button>

            {user?.store?.code && (
              <button
                type="button"
                onClick={async () => {
                  const ok = await copyTextToClipboard(user.store.code);
                  if (ok) {
                    toast.success(`Kode Toko "${user.store.code}" berhasil disalin!`);
                  } else {
                    toast.error('Gagal menyalin Kode Toko.');
                  }
                }}
                className="btn-outline"
                style={{
                  height: '36px',
                  padding: '0 10px',
                  fontSize: '0.78rem',
                  gap: '6px',
                }}
                title="Klik untuk menyalin Kode Toko Kasir"
              >
                <Store size={14} style={{ color: 'var(--accent)' }} />
                <span className="sa-store-badge-label" style={{ color: 'var(--text-muted)', fontWeight: 500 }}>
                  Kode:
                </span>
                <strong style={{ color: 'var(--text-main)', letterSpacing: '0.03em' }}>
                  {user.store.code}
                </strong>
                <Copy size={12} style={{ color: 'var(--text-muted)' }} />
              </button>
            )}

            <AccentPicker />

            <button
              type="button"
              onClick={toggleTheme}
              className="btn-icon"
              title={theme === 'light' ? 'Mode Gelap' : 'Mode Terang'}
              aria-label="Ganti Mode Tema"
            >
              {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
            </button>
          </div>
        </header>

        {/* Main Page Content */}
        <main className="sa-content custom-scrollbar">{children}</main>
      </div>

      {!isDeveloper && <ChatbotWidget />}
    </div>
  );
};

export default SuperadminLayout;
