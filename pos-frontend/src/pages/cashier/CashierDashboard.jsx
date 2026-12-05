import toast from 'react-hot-toast';
import React, { useEffect, useState } from 'react';
import { useAuth } from '../../AuthContext';
import { useNavigate } from 'react-router-dom';
import api from '../../api';
import { 
  LogOut, ShoppingCart, Trash2, RotateCcw, Home, Banknote, Sun, Moon, Lock, 
  Loader2, Check, Search, Plus, Minus, Tag, X, Coffee, Menu 
} from 'lucide-react';
import SessionModal from './SessionModal';
import ExpenseModal from './ExpenseModal';
import CloseSessionModal from './CloseSessionModal';
import ReceiptModal from './ReceiptModal';
import MidtransPayModal from '../../components/MidtransPayModal';
import CustomSelect from '../../components/CustomSelect';
import ConfirmModal from '../../components/ConfirmModal';
import { useTheme } from '../../ThemeContext';
import { useSettings } from '../../SettingsContext';
import useAutoRefresh from '../../hooks/useAutoRefresh';

const Dashboard = () => {
  const { user, logout } = useAuth();
  const [isNavDrawerOpen, setIsNavDrawerOpen] = useState(false);
  const { theme, toggleTheme } = useTheme();
  const { settings } = useSettings();
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [activeCategory, setActiveCategory] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [paymentMethods, setPaymentMethods] = useState([]);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState('');
  const [cart, setCart] = useState([]);
  const [voucherCode, setVoucherCode] = useState('');
  const [appliedVoucher, setAppliedVoucher] = useState(null);
  const [isApplyingVoucher, setIsApplyingVoucher] = useState(false);
  const [cashReceived, setCashReceived] = useState('');
  const [isSessionModalOpen, setIsSessionModalOpen] = useState(false);
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [isCloseSessionModalOpen, setIsCloseSessionModalOpen] = useState(false);
  const [receiptData, setReceiptData] = useState(null);
  const [isMidtransModalOpen, setIsMidtransModalOpen] = useState(false);
  const [midtransSnapData, setMidtransSnapData] = useState(null);
  const [midtransPendingSale, setMidtransPendingSale] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [logoutHasActiveSession, setLogoutHasActiveSession] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [isClearCartModalOpen, setIsClearCartModalOpen] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isNavDrawerOpen) {
        setIsNavDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isNavDrawerOpen]);

  const fetchProducts = async (silent = false) => {
    try {
      const prodRes = await api.get('/products');
      setProducts(prodRes.data?.data || prodRes.data || []);
    } catch (e) {
      console.error("Failed to fetch products", e);
    }
  };

  const fetchPaymentMethods = async (silent = false) => {
    try {
      const payRes = await api.get('/payment-methods');
      const methods = payRes.data?.data || payRes.data || [];
      setPaymentMethods(methods);
    } catch (e) {
      console.error("Failed to fetch payment methods", e);
    }
  };

  const fetchCategories = async (silent = false) => {
    try {
      const catRes = await api.get('/categories');
      setCategories(catRes.data?.data || catRes.data || []);
    } catch (e) {
      console.error("Failed to fetch categories", e);
    }
  };

  const fetchAllCashierData = async (silent = false) => {
    await Promise.all([fetchProducts(), fetchPaymentMethods(), fetchCategories()]);
  };

  useEffect(() => {
    const initCashier = async () => {
      try {
        // Cek sesi aktif terlebih dahulu
        try {
          await api.get('/cashier-sessions/current');
        } catch (sessionError) {
          if (sessionError.response?.status === 404) {
            setIsSessionModalOpen(true);
          }
        }

        const [payRes, catRes] = await Promise.all([
          api.get('/payment-methods'),
          api.get('/categories')
        ]);
        await fetchProducts();
        
        setPaymentMethods(payRes.data?.data || payRes.data || []);
        setCategories(catRes.data?.data || catRes.data || []);
        if (payRes.data?.data?.length > 0) {
          setSelectedPaymentMethod(payRes.data.data[0].id);
        }
      } catch (e) {
        if (e.response?.status === 401) {
          navigate('/login');
        } else {
          console.error("Failed to fetch dashboard data", e);
        }
      }
    };
    initCashier();
  }, [navigate]);

  useAutoRefresh(fetchAllCashierData, 5000);

  const addToCart = (product) => {
    if (product.stock <= 0) {
      toast.error('Stok produk habis!');
      return;
    }
    
    setCart((prev) => {
      const existing = prev.find(item => item.id === product.id);
      if (existing) {
        if (existing.qty >= product.stock) {
          toast.error(`Maksimal stok ${product.name} adalah ${product.stock}`);
          return prev;
        }
        return prev.map(item => item.id === product.id ? { ...item, qty: item.qty + 1 } : item);
      }
      return [...prev, { ...product, qty: 1 }];
    });
  };

  const removeFromCart = (id) => {
    setCart((prev) => prev.filter(item => item.id !== id));
  };

  const updateQuantity = (idx, amount) => {
    setCart((prev) => {
      const newCart = [...prev];
      const product = products.find(p => p.id === newCart[idx].id);
      
      if (amount > 0 && product && newCart[idx].qty >= product.stock) {
        toast.error(`Maksimal stok ${product.name} adalah ${product.stock}`);
        return prev;
      }
      
      newCart[idx].qty += amount;
      if (newCart[idx].qty <= 0) {
        return newCart.filter((_, i) => i !== idx);
      }
      return newCart;
    });
  };

  const subTotal = cart.reduce((sum, item) => sum + (item.price * item.qty), 0);
  let discountAmount = 0;
  if (appliedVoucher) {
    if (appliedVoucher.type === 'percent') {
      discountAmount = (subTotal * appliedVoucher.value) / 100;
    } else {
      discountAmount = appliedVoucher.value;
    }
    if (discountAmount > subTotal) discountAmount = subTotal;
  }
  const finalTotal = subTotal - discountAmount;

  const handleApplyVoucher = async () => {
    if (!voucherCode) return;
    setIsApplyingVoucher(true);
    try {
      const res = await api.get(`/vouchers/check/${voucherCode}`);
      setAppliedVoucher(res.data.data);
      toast.success('Voucher berhasil diterapkan!');
    } catch (e) {
      setAppliedVoucher(null);
      if (e.response && e.response.status === 404) {
        toast.error('Kode voucher tidak ditemukan atau salah!');
      } else {
        toast.error(e.response?.data?.message || 'Kode voucher tidak valid!');
      }
    } finally {
      setIsApplyingVoucher(false);
    }
  };

  const handleCheckout = () => {
    if (isSubmitting) return;
    toast.dismiss();
    if (cart.length === 0) return;

    if (voucherCode && (!appliedVoucher || appliedVoucher.code !== voucherCode)) {
      toast.error("Anda telah mengetik kode voucher tetapi belum menekan tombol 'Terapkan'. Silakan klik terapkan dulu atau hapus kodenya.");
      return;
    }

    if (!selectedPaymentMethod) {
      toast.error("Silakan pilih metode pembayaran terlebih dahulu!");
      return;
    }

    const paymentMethod = paymentMethods.find(p => p.id === parseInt(selectedPaymentMethod));
    const isTunai = paymentMethod && (paymentMethod.name.toLowerCase().includes('tunai') || paymentMethod.name.toLowerCase().includes('cas'));

    let cashAmount = finalTotal; // Default to exact amount for non-tunai
    if (isTunai) {
      if (cashReceived === '') {
        toast.error("Silakan masukkan nominal uang fisik yang diterima dari pelanggan!");
        return;
      }
      cashAmount = parseFloat(cashReceived);
      if (isNaN(cashAmount) || cashAmount < finalTotal) {
        toast.error("Nominal uang yang diterima tidak valid atau kurang dari total belanja!");
        return;
      }
    }
    const changeAmount = cashAmount - finalTotal;
    executeCheckout(cashAmount, changeAmount);
  };

  const executeCheckout = async (cashAmount, changeAmount) => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    toast.dismiss();
    try {
      const res = await api.post('/sales', {
        details: cart.map(c => ({ product_id: c.id, quantity: c.qty })),
        payment_method_id: parseInt(selectedPaymentMethod),
        voucher_code: voucherCode || undefined
      });
      
      const saleData = res.data.data || res.data;

      // Jika metode pembayaran adalah Midtrans dan mengembalikan snap_data
      if (saleData?.snap_data) {
        setMidtransSnapData(saleData.snap_data);
        setMidtransPendingSale(saleData);
        setIsMidtransModalOpen(true);
        return;
      }
      
      setReceiptData({
        sale: saleData,
        cart: [...cart],
        total: finalTotal,
        cash_received: cashAmount,
        change: changeAmount
      });
      
      setCart([]);
      setVoucherCode('');
      setAppliedVoucher(null);
      setCashReceived('');
      setSelectedPaymentMethod('');
      await fetchProducts(); // Refresh stock immediately after checkout
    } catch (e) {
      toast.error(e.response?.data?.message || 'Checkout gagal! Pastikan Sesi Kasir sudah dibuka.');
      if (e.response?.status === 403 || e.response?.data?.message?.includes('session')) {
        setIsSessionModalOpen(true);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleMidtransSuccess = async (confirmedSale) => {
    setIsMidtransModalOpen(false);
    setReceiptData({
      sale: confirmedSale,
      cart: [...cart],
      total: finalTotal,
      cash_received: finalTotal,
      change: 0
    });
    setCart([]);
    setVoucherCode('');
    setAppliedVoucher(null);
    setCashReceived('');
    setSelectedPaymentMethod('');
    setMidtransSnapData(null);
    setMidtransPendingSale(null);
    await fetchProducts();
  };

  const handleCloseSessionClick = () => {
    setIsCloseSessionModalOpen(true);
  };

  const handleLogoutClick = async () => {
    try {
      const res = await api.get('/cashier-sessions/current');
      if (res.data?.data || res.data) {
        setLogoutHasActiveSession(true);
      } else {
        setLogoutHasActiveSession(false);
      }
    } catch (e) {
      setLogoutHasActiveSession(false);
    }
    setIsLogoutModalOpen(true);
  };

  const handleConfirmLogout = async () => {
    setIsLoggingOut(true);
    try {
      await logout();
    } catch (e) {
      console.error('Logout error:', e);
    } finally {
      localStorage.removeItem('token');
      setIsLogoutModalOpen(false);
      setIsLoggingOut(false);
      navigate('/login', { replace: true });
    }
  };

  return (
    <div className="app-container">
      <ConfirmModal 
        isOpen={isLogoutModalOpen}
        title={logoutHasActiveSession ? "Perhatian: Sesi Kasir Masih Aktif" : "Konfirmasi Keluar"}
        message={
          logoutHasActiveSession ? (
            <span>
              Anda masih memiliki sesi kasir yang sedang aktif.
              <br /><br />
              <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                Apakah Anda ingin tetap keluar sekarang? Anda dapat menutup sesi terlebih dahulu dengan tombol <strong>Tutup Sesi</strong> di sidebar, atau tetap keluar dan melanjutkannya nanti.
              </span>
            </span>
          ) : (
            "Apakah Anda yakin ingin keluar dari akun kasir?"
          )
        }
        confirmText="Ya, Tetap Keluar"
        cancelText="Batal"
        confirmVariant="danger"
        loading={isLoggingOut}
        onConfirm={handleConfirmLogout}
        onCancel={() => !isLoggingOut && setIsLogoutModalOpen(false)}
      />
      <ConfirmModal 
        isOpen={isClearCartModalOpen}
        title="Bersihkan Keranjang Belanja?"
        message="Batalkan transaksi saat ini dan hapus semua produk yang ada di keranjang?"
        confirmText="Ya, Bersihkan Keranjang"
        cancelText="Kembali"
        confirmVariant="danger"
        onConfirm={() => {
          setCart([]);
          setVoucherCode('');
          setAppliedVoucher(null);
          setCashReceived('');
          setSelectedPaymentMethod('');
          setIsClearCartModalOpen(false);
          toast.success('Keranjang berhasil dibersihkan');
        }}
        onCancel={() => setIsClearCartModalOpen(false)}
      />
      <SessionModal 
        isOpen={isSessionModalOpen} 
        onClose={() => setIsSessionModalOpen(false)} 
        onSessionOpened={() => setIsSessionModalOpen(false)} 
      />
      <ExpenseModal 
        isOpen={isExpenseModalOpen} 
        onClose={() => setIsExpenseModalOpen(false)} 
      />
      <CloseSessionModal 
        isOpen={isCloseSessionModalOpen}
        onClose={() => setIsCloseSessionModalOpen(false)}
        onSessionClosed={async () => {
          setIsCloseSessionModalOpen(false);
          try {
            await logout();
          } catch (e) {
            console.error(e);
          } finally {
            localStorage.removeItem('token');
            navigate('/login', { replace: true });
          }
        }}
      />
      <ReceiptModal 
        isOpen={!!receiptData} 
        onClose={() => setReceiptData(null)}
        sale={receiptData?.sale}
        cart={receiptData?.cart || []}
        total={receiptData?.total || 0}
        cashReceived={receiptData?.cash_received || 0}
        changeAmount={receiptData?.change || 0}
      />
      <MidtransPayModal 
        isOpen={isMidtransModalOpen}
        onClose={async () => {
          setIsMidtransModalOpen(false);
          setMidtransSnapData(null);
          setMidtransPendingSale(null);
          await fetchProducts();
        }}
        snapData={midtransSnapData}
        sale={midtransPendingSale}
        cart={cart}
        finalTotal={finalTotal}
        onPaymentSuccess={handleMidtransSuccess}
      />
      
      {/* 1. Off-Canvas Slide-over Navigation Drawer */}
      {isNavDrawerOpen && (
        <div 
          className="drawer-backdrop"
          onClick={() => setIsNavDrawerOpen(false)}
        />
      )}
      
      <aside className={`nav-drawer ${isNavDrawerOpen ? 'open' : ''}`}>
        {/* Drawer Header */}
        <div style={{ 
          padding: '1.25rem 1.5rem', 
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: 'var(--bg-panel)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div style={{
              width: '40px',
              height: '40px',
              borderRadius: '10px',
              background: 'var(--accent-gradient)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'white',
              fontWeight: '800',
              overflow: 'hidden',
              boxShadow: 'var(--shadow-accent)'
            }}>
              {settings?.store_logo ? (
                <img src={settings.store_logo} alt="Logo" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
              ) : (
                <span>{settings?.store_name ? settings.store_name.slice(0, 3).toUpperCase() : 'POS'}</span>
              )}
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: '800', color: 'var(--text-main)', lineHeight: '1.2' }}>
                {settings?.store_name || 'Aplikasi POS'}
              </h3>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                {user?.name ? `${user.name} (Kasir)` : 'Kasir Aktif'}
              </span>
            </div>
          </div>

          <button 
            type="button"
            onClick={() => setIsNavDrawerOpen(false)}
            style={{
              background: 'none',
              border: 'none',
              padding: '6px',
              borderRadius: '8px',
              cursor: 'pointer',
              color: 'var(--text-muted)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'background 0.15s ease'
            }}
            title="Tutup Menu"
          >
            <X size={20} />
          </button>
        </div>

        {/* Drawer Menu Items */}
        <div style={{ padding: '1.25rem 1rem', display: 'flex', flexDirection: 'column', gap: '0.4rem', flex: 1, overflowY: 'auto' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.5px', color: 'var(--text-muted)', padding: '0 0.5rem 0.5rem 0.5rem' }}>
            Menu Kasir
          </div>

          {/* Reset / Sync */}
          <button
            type="button"
            className="drawer-item active"
            onClick={() => {
              setIsNavDrawerOpen(false);
              if (cart.length === 0) {
                fetchProducts();
                toast.success('Katalog produk berhasil disinkronisasi', { duration: 2000 });
                return;
              }
              setIsClearCartModalOpen(true);
            }}
          >
            <Home size={19} />
            <div style={{ textAlign: 'left' }}>
              <div style={{ fontWeight: '700', fontSize: '0.9rem' }}>Katalog & Reset</div>
              <div style={{ fontSize: '0.75rem', opacity: 0.8 }}>Sinkronisasi produk & kasir</div>
            </div>
          </button>

          {/* Retur Penjualan */}
          <button
            type="button"
            className="drawer-item"
            onClick={() => {
              setIsNavDrawerOpen(false);
              navigate('/cashier/returns');
            }}
          >
            <RotateCcw size={19} />
            <div style={{ textAlign: 'left' }}>
              <div style={{ fontWeight: '700', fontSize: '0.9rem' }}>Retur Penjualan</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Proses retur nota barang</div>
            </div>
          </button>

          {/* Catat Pengeluaran */}
          <button
            type="button"
            className="drawer-item"
            onClick={() => {
              setIsNavDrawerOpen(false);
              setIsExpenseModalOpen(true);
            }}
          >
            <Banknote size={19} />
            <div style={{ textAlign: 'left' }}>
              <div style={{ fontWeight: '700', fontSize: '0.9rem' }}>Biaya Operasional</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Catat pengeluaran kas toko</div>
            </div>
          </button>

          <div style={{ height: '1px', background: 'var(--border)', margin: '0.75rem 0.5rem' }} />

          <div style={{ fontSize: '0.72rem', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.5px', color: 'var(--text-muted)', padding: '0 0.5rem 0.5rem 0.5rem' }}>
            Pengaturan & Tampilan
          </div>

          {/* Ganti Tema */}
          <button
            type="button"
            className="drawer-item"
            onClick={toggleTheme}
          >
            {theme === 'light' ? <Moon size={19} /> : <Sun size={19} />}
            <div style={{ textAlign: 'left' }}>
              <div style={{ fontWeight: '700', fontSize: '0.9rem' }}>Mode {theme === 'light' ? 'Gelap' : 'Terang'}</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Ganti tema tampilan sistem</div>
            </div>
          </button>
        </div>

        {/* Drawer Footer Actions */}
        <div style={{ padding: '1rem 1.25rem', borderTop: '1px solid var(--border)', background: 'var(--bg-panel)', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
          <button
            type="button"
            className="drawer-action-btn session"
            onClick={() => {
              setIsNavDrawerOpen(false);
              handleCloseSessionClick();
            }}
          >
            <Lock size={18} />
            <span>Tutup Sesi Kasir</span>
          </button>

          <button
            type="button"
            className="drawer-action-btn logout"
            onClick={() => {
              setIsNavDrawerOpen(false);
              handleLogoutClick();
            }}
          >
            <LogOut size={18} />
            <span>Keluar (Logout)</span>
          </button>
        </div>
      </aside>

      {/* 2. Main Content Area */}
      <main className="main-area">
        {/* Header */}
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', gap: '1rem', flexWrap: 'wrap' }}>
          <div className="animate-slide-up" style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            {/* Hamburger Menu Button */}
            <button
              type="button"
              className="drawer-toggle-btn"
              onClick={() => setIsNavDrawerOpen(true)}
              title="Buka Menu Kasir"
            >
              <Menu size={22} />
            </button>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '0.2rem' }}>
                <h1 style={{ fontSize: '1.45rem', fontWeight: '800', margin: 0, letterSpacing: '-0.5px' }}>
                  Katalog Kasir
                </h1>
                <span style={{ 
                  display: 'inline-flex', 
                  alignItems: 'center', 
                  gap: '0.35rem', 
                  padding: '0.2rem 0.65rem', 
                  borderRadius: '20px', 
                  fontSize: '0.75rem', 
                  fontWeight: '700', 
                  background: 'rgba(16, 185, 129, 0.12)', 
                  color: 'var(--success)' 
                }}>
                  <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--success)', display: 'inline-block' }} />
                  Sesi Aktif
                </span>
              </div>
              <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                {settings?.store_name || 'POS'} • Klik produk untuk menambahkan ke keranjang pesanan
              </p>
            </div>
          </div>

          <div className="search-bar animate-slide-up" style={{ width: '320px', position: 'relative' }}>
            <Search size={18} color="var(--text-muted)" />
            <input 
              type="text" 
              placeholder="Cari nama produk..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button 
                type="button"
                onClick={() => setSearchQuery('')}
                style={{ background: 'none', border: 'none', padding: '2px', cursor: 'pointer', color: 'var(--text-muted)', display: 'flex' }}
                title="Hapus pencarian"
              >
                <X size={16} />
              </button>
            )}
          </div>
        </header>

        {/* Categories */}
        <div className="category-pills animate-slide-up" style={{ margin: '0 0 1.25rem 0', overflowX: 'auto', paddingBottom: '4px' }}>
          <div 
            className={`pill ${activeCategory === null ? 'active' : ''}`}
            onClick={() => setActiveCategory(null)}
          >
            Semua Produk <span style={{ opacity: 0.7, fontSize: '0.75rem', marginLeft: '4px' }}>({products.length})</span>
          </div>
          {categories.map(cat => {
            const count = products.filter(p => p.category_id === cat.id).length;
            return (
              <div 
                key={cat.id} 
                className={`pill ${activeCategory === cat.id ? 'active' : ''}`}
                onClick={() => setActiveCategory(cat.id)}
              >
                {cat.name} <span style={{ opacity: 0.7, fontSize: '0.75rem', marginLeft: '4px' }}>({count})</span>
              </div>
            );
          })}
        </div>

        {/* Product Grid */}
        {(() => {
          const filteredProducts = products
            .filter(p => activeCategory === null || p.category_id === activeCategory)
            .filter(p => p.name.toLowerCase().includes(searchQuery.toLowerCase()));
          
          if (filteredProducts.length === 0) {
            return (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '4rem 2rem', color: 'var(--text-muted)', background: 'var(--bg-panel)', borderRadius: '24px', border: '1px solid var(--border)', borderStyle: 'dashed' }}>
                <Search size={44} opacity={0.3} style={{ marginBottom: '1rem' }} />
                <h3 style={{ margin: '0 0 0.5rem 0', fontWeight: '700' }}>Produk tidak ditemukan</h3>
                <p style={{ margin: 0, fontSize: '0.9rem' }}>Coba ubah kata kunci pencarian atau pilih kategori lain.</p>
              </div>
            );
          }

          return (
            <div className="product-grid">
              {filteredProducts.map((p, i) => {
                const inCart = cart.find(c => c.id === p.id);
                const isOutOfStock = p.stock <= 0;

                return (
                  <div 
                    key={p.id} 
                    className={`product-card animate-slide-up ${isOutOfStock ? 'out-of-stock' : ''}`}
                    style={{ 
                      animationDelay: `${Math.min(0.15 + (i * 0.03), 0.45)}s`,
                      opacity: isOutOfStock ? 0.6 : 1,
                      filter: isOutOfStock ? 'grayscale(100%)' : 'none',
                      cursor: isOutOfStock ? 'not-allowed' : 'pointer'
                    }}
                    onClick={() => addToCart(p)}
                  >
                    <div className="product-image">
                      {p.image ? (
                        <img 
                          src={p.image} 
                          alt={p.name} 
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }} 
                        />
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '0.25rem', color: 'var(--text-muted)' }}>
                          <Coffee size={36} opacity={0.55} />
                          <span style={{ fontSize: '0.72rem', fontWeight: '600', opacity: 0.7 }}>Produk Toko</span>
                        </div>
                      )}

                      {/* In Cart Indicator Badge */}
                      {inCart && inCart.qty > 0 && (
                        <div style={{
                          position: 'absolute',
                          top: '8px',
                          left: '8px',
                          background: 'var(--accent)',
                          color: 'white',
                          borderRadius: '8px',
                          padding: '2px 8px',
                          fontSize: '0.75rem',
                          fontWeight: '800',
                          boxShadow: '0 2px 6px rgba(0,0,0,0.25)'
                        }}>
                          {inCart.qty}x
                        </div>
                      )}

                      {/* Stock Badge */}
                      <div style={{
                        position: 'absolute',
                        top: '8px',
                        right: '8px',
                        fontSize: '0.7rem',
                        fontWeight: '700',
                        borderRadius: '8px',
                        padding: '2px 8px',
                        backdropFilter: 'blur(4px)',
                        ...(isOutOfStock ? {
                          background: '#fee2e2',
                          color: '#dc2626',
                          border: '1px solid #fca5a5'
                        } : p.stock <= 5 ? {
                          background: '#fef3c7',
                          color: '#b45309',
                          border: '1px solid #fde68a'
                        } : {
                          background: 'rgba(15, 23, 42, 0.65)',
                          color: 'white'
                        })
                      }}>
                        {isOutOfStock ? 'Habis' : `Stok: ${p.stock}`}
                      </div>
                    </div>

                    <h3 style={{ 
                      margin: '0 0 0.35rem 0', 
                      fontSize: '0.95rem', 
                      fontWeight: '700',
                      color: 'var(--text-main)',
                      lineHeight: '1.3',
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                      minHeight: '2.5rem'
                    }}>
                      {p.name}
                    </h3>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto', paddingTop: '0.25rem' }}>
                      <div>
                        <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'block', fontWeight: '500' }}>Harga</span>
                        <p style={{ margin: 0, fontWeight: '800', fontSize: '1.05rem', color: 'var(--accent)' }}>
                          Rp {Number(p.price).toLocaleString('id-ID')}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          addToCart(p);
                        }}
                        disabled={isOutOfStock}
                        style={{
                          width: '32px',
                          height: '32px',
                          borderRadius: '10px',
                          border: 'none',
                          background: isOutOfStock ? 'var(--bg-hover)' : 'rgba(59, 130, 246, 0.12)',
                          color: isOutOfStock ? 'var(--text-muted)' : 'var(--accent)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: isOutOfStock ? 'not-allowed' : 'pointer',
                          transition: 'all 0.15s ease'
                        }}
                        title="Tambah ke pesanan"
                      >
                        <Plus size={18} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })()}
      </main>

      {/* 3. Right Cart Sidebar */}
      <aside className="cart-sidebar">
        <div style={{ 
          padding: '1.25rem 1.5rem', 
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: '800' }}>
              Pesanan Saat Ini
            </h2>
            <span style={{ 
              background: 'rgba(59, 130, 246, 0.12)', 
              color: 'var(--accent)', 
              borderRadius: '20px', 
              padding: '2px 8px', 
              fontSize: '0.75rem', 
              fontWeight: '800' 
            }}>
              {cart.reduce((sum, item) => sum + item.qty, 0)} item
            </span>
          </div>

          {cart.length > 0 && (
            <button 
              type="button"
              onClick={() => setIsClearCartModalOpen(true)}
              style={{ 
                background: 'none', 
                border: 'none', 
                color: 'var(--danger)', 
                fontSize: '0.8rem', 
                fontWeight: '700', 
                cursor: 'pointer', 
                display: 'flex', 
                alignItems: 'center', 
                gap: '0.3rem',
                padding: '4px 8px',
                borderRadius: '6px'
              }}
              title="Kosongkan Keranjang"
            >
              <Trash2 size={14} /> Kosongkan
            </button>
          )}
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: '1rem 1.25rem' }}>
          {cart.length === 0 ? (
            <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', textAlign: 'center', padding: '2rem 1rem' }}>
              <div style={{ width: 72, height: 72, background: 'var(--bg-hover)', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '1rem' }}>
                <ShoppingCart size={34} opacity={0.4} />
              </div>
              <p style={{ fontWeight: '700', fontSize: '1rem', margin: '0 0 0.35rem 0', color: 'var(--text-main)' }}>Keranjang Anda Kosong</p>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: 0 }}>Klik produk pada katalog di sebelah kiri untuk menambahkan pesanan.</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {cart.map((item, idx) => (
                <div key={item.id || idx} className="cart-item animate-slide-up" style={{ animationDelay: `${idx * 0.03}s` }}>
                  <div style={{ flex: 1, paddingRight: '0.5rem' }}>
                    <h4 style={{ margin: '0 0 0.2rem 0', fontSize: '0.92rem', fontWeight: '700', color: 'var(--text-main)', lineHeight: '1.3' }}>
                      {item.name}
                    </h4>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      <span>Rp {Number(item.price).toLocaleString('id-ID')}</span>
                      <span>•</span>
                      <strong style={{ color: 'var(--text-main)' }}>Rp {(item.price * item.qty).toLocaleString('id-ID')}</strong>
                    </div>
                  </div>
                  <div className="qty-control">
                    <button 
                      className="qty-btn" 
                      onClick={(e) => { e.stopPropagation(); updateQuantity(idx, -1); }}
                      title={item.qty === 1 ? "Hapus produk" : "Kurangi 1"}
                    >
                      {item.qty === 1 ? <Trash2 size={13} color="var(--danger)" /> : <Minus size={13} />}
                    </button>
                    <span style={{ fontWeight: '800', minWidth: '18px', textAlign: 'center', fontSize: '0.85rem' }}>
                      {item.qty}
                    </span>
                    <button 
                      className="qty-btn" 
                      onClick={(e) => { e.stopPropagation(); updateQuantity(idx, 1); }}
                      title="Tambah 1"
                    >
                      <Plus size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ padding: '1.25rem 1.5rem', borderTop: '1px solid var(--border)', background: 'var(--bg-panel)' }}>
          <div style={{ marginBottom: '1rem' }}>
            {/* Voucher Section */}
            <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.5rem' }}>
              <div style={{ position: 'relative', flex: 1 }}>
                <input 
                  type="text" 
                  placeholder="Kode Voucher..." 
                  value={voucherCode} 
                  onChange={e => {
                    setVoucherCode(e.target.value);
                    setAppliedVoucher(null);
                  }}
                  style={{ width: '100%', textTransform: 'uppercase', paddingLeft: '2.2rem' }}
                  disabled={isSubmitting}
                />
                <Tag size={15} color="var(--text-muted)" style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)' }} />
              </div>
              <button 
                onClick={handleApplyVoucher}
                disabled={isSubmitting || !voucherCode || isApplyingVoucher || (appliedVoucher && appliedVoucher.code === voucherCode)}
                style={{ 
                  background: (appliedVoucher && appliedVoucher.code === voucherCode) ? 'var(--success)' : 'var(--accent)', 
                  color: 'white', 
                  border: 'none', 
                  padding: '0 1rem', 
                  borderRadius: '10px', 
                  fontWeight: '700', 
                  cursor: (isSubmitting || !voucherCode || isApplyingVoucher || (appliedVoucher && appliedVoucher.code === voucherCode)) ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.4rem',
                  minWidth: '100px',
                  transition: 'all 0.2s'
                }}
              >
                {isApplyingVoucher ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (appliedVoucher && appliedVoucher.code === voucherCode) ? (
                  <><Check size={16} /> Aktif</>
                ) : (
                  'Terapkan'
                )}
              </button>
            </div>

            {appliedVoucher && (
              <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                background: 'rgba(16, 185, 129, 0.1)',
                border: '1px solid rgba(16, 185, 129, 0.3)',
                borderRadius: '8px',
                padding: '6px 10px',
                marginBottom: '0.65rem',
                fontSize: '0.8rem',
                color: '#16a34a'
              }}>
                <span style={{ fontWeight: '600' }}>✓ Voucher: <strong>{appliedVoucher.code}</strong> (-Rp {discountAmount.toLocaleString('id-ID')})</span>
                <button
                  type="button"
                  onClick={() => {
                    setAppliedVoucher(null);
                    setVoucherCode('');
                  }}
                  style={{ background: 'none', border: 'none', color: 'var(--danger)', cursor: 'pointer', display: 'flex', padding: 0 }}
                  title="Hapus voucher"
                >
                  <X size={14} />
                </button>
              </div>
            )}
            
            <CustomSelect 
              value={selectedPaymentMethod} 
              onChange={e => setSelectedPaymentMethod(e.target.value)}
              options={paymentMethods.map(pm => ({ value: pm.id, label: pm.name }))}
              placeholder="Pilih Metode Pembayaran..."
              disabled={isSubmitting}
            />
          </div>
          
          {(() => {
            const pm = paymentMethods.find(p => p.id === parseInt(selectedPaymentMethod));
            const isTunai = pm && (pm.name.toLowerCase().includes('tunai') || pm.name.toLowerCase().includes('cas'));
            
            if (!isTunai && selectedPaymentMethod) return null; // Sembunyikan untuk non-tunai
            
            return (
              <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', marginBottom: '0.35rem', fontSize: '0.85rem', fontWeight: '700', color: 'var(--text-muted)' }}>
                  Uang Fisik Diterima (Rp)
                </label>
                <input 
                  type="text" 
                  value={cashReceived ? Number(cashReceived).toLocaleString('id-ID') : ''} 
                  onChange={e => {
                    const rawValue = e.target.value.replace(/\D/g, '');
                    setCashReceived(rawValue);
                  }} 
                  placeholder="Masukkan nominal uang pelanggan"
                  disabled={isSubmitting || (!isTunai && selectedPaymentMethod)}
                  onKeyDown={(e) => ['e', 'E', '+', '-'].includes(e.key) && e.preventDefault()}
                />

                {/* Quick Cash Presets */}
                {finalTotal > 0 && (
                  <div className="cash-presets-container">
                    <button
                      type="button"
                      className={`cash-preset-chip ${cashReceived == finalTotal ? 'active' : ''}`}
                      onClick={() => setCashReceived(String(finalTotal))}
                    >
                      Uang Pas
                    </button>
                    {[10000, 20000, 50000, 100000].map(amount => {
                      if (finalTotal > 100000 && amount < 50000) return null;
                      return (
                        <button
                          key={amount}
                          type="button"
                          className={`cash-preset-chip ${cashReceived == amount ? 'active' : ''}`}
                          onClick={() => setCashReceived(String(amount))}
                        >
                          Rp {amount.toLocaleString('id-ID')}
                        </button>
                      );
                    })}
                  </div>
                )}

                {isTunai && cashReceived && parseFloat(cashReceived) >= finalTotal && finalTotal > 0 && (
                  <div style={{ 
                    marginTop: '8px', 
                    padding: '8px 12px', 
                    backgroundColor: 'rgba(34, 197, 94, 0.1)', 
                    border: '1px solid rgba(34, 197, 94, 0.3)', 
                    borderRadius: '10px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center'
                  }}>
                    <span style={{ fontSize: '0.85rem', fontWeight: '600', color: 'var(--success)' }}>Kembalian:</span>
                    <span style={{ fontSize: '1.1rem', fontWeight: '800', color: 'var(--success)' }}>Rp {(parseFloat(cashReceived) - finalTotal).toLocaleString('id-ID')}</span>
                  </div>
                )}
                {isTunai && cashReceived && parseFloat(cashReceived) < finalTotal && finalTotal > 0 && (
                  <div style={{ 
                    marginTop: '8px', 
                    padding: '8px 12px', 
                    backgroundColor: 'rgba(239, 68, 68, 0.1)', 
                    border: '1px solid rgba(239, 68, 68, 0.3)', 
                    borderRadius: '10px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center'
                  }}>
                    <span style={{ fontSize: '0.85rem', fontWeight: '600', color: 'var(--danger)' }}>Kurang:</span>
                    <span style={{ fontSize: '1.1rem', fontWeight: '800', color: 'var(--danger)' }}>Rp {(finalTotal - parseFloat(cashReceived)).toLocaleString('id-ID')}</span>
                  </div>
                )}
              </div>
            );
          })()}

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', marginBottom: '1.1rem' }}>
            {appliedVoucher && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--success)', fontSize: '0.85rem' }}>
                <span style={{ fontWeight: '600' }}>Diskon Voucher ({appliedVoucher.code})</span>
                <span style={{ fontWeight: '700' }}>- Rp {discountAmount.toLocaleString('id-ID')}</span>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <span style={{ fontSize: '0.95rem', fontWeight: '700', color: 'var(--text-muted)' }}>Total Akhir</span>
              <span style={{ fontSize: '1.5rem', fontWeight: '800', color: 'var(--text-main)', letterSpacing: '-0.5px' }}>
                Rp {finalTotal.toLocaleString('id-ID')}
              </span>
            </div>
          </div>

          <button 
            className="checkout-btn" 
            onClick={handleCheckout} 
            disabled={cart.length === 0 || isSubmitting}
          >
            {isSubmitting ? (
              <>
                <Loader2 size={18} className="animate-spin" />
                <span>Memproses...</span>
              </>
            ) : (
              <span>Proses Pembayaran • Rp {finalTotal.toLocaleString('id-ID')}</span>
            )}
          </button>
        </div>
      </aside>
    </div>
  );
};

export default Dashboard;
