import toast from 'react-hot-toast';
import React, { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../AuthContext';
import { useNavigate } from 'react-router-dom';
import api from '../../api';
import {
  LogOut,
  ShoppingCart,
  Trash2,
  RotateCcw,
  Banknote,
  Sun,
  Moon,
  Lock,
  Loader2,
  Check,
  Search,
  Plus,
  Minus,
  Tag,
  X,
  Store,
  RefreshCw,
  CreditCard,
  QrCode,
  Wallet,
  ChevronRight,
  ChevronDown,
} from 'lucide-react';
import SessionModal from './SessionModal';
import ExpenseModal from './ExpenseModal';
import CloseSessionModal from './CloseSessionModal';
import ReceiptModal from './ReceiptModal';
import ProductCard from './ProductCard';
import MidtransPayModal from '../../components/MidtransPayModal';
import ConfirmModal from '../../components/ConfirmModal';
import AccentPicker from '../../components/AccentPicker';
import { useTheme } from '../../ThemeContext';
import { useSettings } from '../../SettingsContext';
import useAutoRefresh from '../../hooks/useAutoRefresh';
import { emitRealtimeSync } from '../../lib/realtime';

const getPaymentMethodIcon = (pm) => {
  if (pm && typeof pm === 'object') {
    if (pm.is_gateway) return <QrCode size={15} />;
    if (pm.type === 'cash') return <Banknote size={15} />;
  }
  const lower = (typeof pm === 'string' ? pm : pm?.name || '').toLowerCase();
  if (lower.includes('qris') || lower.includes('midtrans')) return <QrCode size={15} />;
  if (lower.includes('tunai') || lower === 'cash') return <Banknote size={15} />;
  if (lower.includes('transfer') || lower.includes('debit') || lower.includes('kartu') || lower.includes('bank')) {
    return <CreditCard size={15} />;
  }
  return <Wallet size={15} />;
};

const CashierDashboard = () => {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { settings } = useSettings();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const searchInputRef = useRef(null);

  const [activeCategory, setActiveCategory] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState('');
  const [cart, setCart] = useState([]);
  const cartRef = useRef(cart);
  cartRef.current = cart;
  const [cartHydrated, setCartHydrated] = useState(false);
  const cartHydratedRef = useRef(false);
  const cartStorageKey = user?.id ? `pos_cashier_cart_user_${user.id}` : null;

  // Pulihkan keranjang kasir dari sessionStorage per user saat mount
  useEffect(() => {
    if (!cartStorageKey || cartHydratedRef.current) return;
    cartHydratedRef.current = true;
    try {
      const saved = sessionStorage.getItem(cartStorageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setCart(parsed);
        }
      }
    } catch {
      // ignore corrupted sessionStorage
    } finally {
      setCartHydrated(true);
    }
  }, [cartStorageKey]);

  // Sinkronkan keranjang kasir ke sessionStorage; hapus saat kosong / setelah checkout sukses
  useEffect(() => {
    if (!cartStorageKey || !cartHydratedRef.current) return;
    try {
      if (cart.length === 0) {
        sessionStorage.removeItem(cartStorageKey);
      } else {
        sessionStorage.setItem(cartStorageKey, JSON.stringify(cart));
      }
    } catch {
      // ignore storage quota errors
    }
  }, [cart, cartStorageKey]);
  const [voucherCode, setVoucherCode] = useState('');
  const [appliedVoucher, setAppliedVoucher] = useState(null);
  const [isApplyingVoucher, setIsApplyingVoucher] = useState(false);
  const [showVoucherInput, setShowVoucherInput] = useState(false);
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
  const [isMobileCartOpen, setIsMobileCartOpen] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);

  // Parallel TanStack Query data loading with instant cache rehydration
  const { data: products = [], refetch: refetchProducts } = useQuery({
    queryKey: ['products'],
    queryFn: async () => {
      const res = await api.get('/products');
      return res.data?.data || res.data || [];
    },
  });

  const { data: categories = [], refetch: refetchCategories } = useQuery({
    queryKey: ['categories'],
    queryFn: async () => {
      const res = await api.get('/categories');
      return res.data?.data || res.data || [];
    },
  });

  const { data: rawPaymentMethods = [], refetch: refetchPaymentMethods } = useQuery({
    queryKey: ['payment-methods'],
    queryFn: async () => {
      const res = await api.get('/payment-methods');
      return res.data?.data || res.data || [];
    },
  });

  // Hanya tampilkan metode pembayaran yang aktif di kasir
  const paymentMethods = useMemo(
    () => rawPaymentMethods.filter((pm) => pm.is_active !== false && pm.is_active !== 0),
    [rawPaymentMethods]
  );

  const effectivePaymentMethod = useMemo(() => {
    if (selectedPaymentMethod && paymentMethods.some((pm) => String(pm.id) === String(selectedPaymentMethod))) {
      return selectedPaymentMethod;
    }
    return paymentMethods[0]?.id ?? '';
  }, [selectedPaymentMethod, paymentMethods]);

  // Rekonsiliasi keranjang (termasuk hasil pemulihan sessionStorage) terhadap katalog produk terbaru:
  // sinkronkan harga & nama, clamp stok, dan buang produk yang telah dihapus/habis.
  useEffect(() => {
    if (isMidtransModalOpen) return;
    if (!products || products.length === 0 || cart.length === 0) return;

    const productMap = new Map(products.map((p) => [p.id, p]));
    let changed = false;
    const removedNames = [];
    const adjustedNames = [];

    const reconciled = [];
    for (const item of cart) {
      const live = productMap.get(item.id);
      if (!live || Number(live.stock) <= 0) {
        changed = true;
        removedNames.push(item.name || `#${item.id}`);
        continue;
      }

      const livePrice = Number(live.price);
      const liveStock = Number(live.stock);
      const clampedQty = Math.min(Number(item.qty) || 1, liveStock);

      if (
        livePrice !== Number(item.price) ||
        live.name !== item.name ||
        liveStock !== Number(item.stock) ||
        clampedQty !== Number(item.qty)
      ) {
        changed = true;
        if (livePrice !== Number(item.price) || clampedQty !== Number(item.qty)) {
          adjustedNames.push(live.name);
        }
        reconciled.push({
          ...item,
          name: live.name,
          price: livePrice,
          stock: liveStock,
          qty: clampedQty,
        });
      } else {
        reconciled.push(item);
      }
    }

    if (changed) {
      setCart(reconciled);
      if (removedNames.length > 0) {
        toast(`Item dihapus dari keranjang karena stok habis/tidak tersedia: ${removedNames.join(', ')}`, { icon: '⚠️' });
      } else if (adjustedNames.length > 0) {
        toast(`Harga/stok keranjang disinkronkan dengan katalog terbaru (${adjustedNames.join(', ')})`, { icon: 'ℹ️' });
      }
    }
  }, [products, cartHydrated, isMidtransModalOpen]);

  // Check active cashier session on mount
  useEffect(() => {
    const checkSession = async () => {
      try {
        await api.get('/cashier-sessions/current');
      } catch (sessionError) {
        if (sessionError.response?.status === 404) {
          setIsSessionModalOpen(true);
        } else if (sessionError.response?.status === 401) {
          navigate('/login');
        }
      }
    };
    checkSession();
  }, [navigate]);

  // Keyboard shortcut `/` to focus search & `Escape` to close mobile cart
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isMobileCartOpen) {
        setIsMobileCartOpen(false);
      }
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMobileCartOpen]);

  const fetchAllCashierData = useCallback(async () => {
    await Promise.all([refetchProducts(), refetchPaymentMethods(), refetchCategories()]);
  }, [refetchProducts, refetchPaymentMethods, refetchCategories]);

  useAutoRefresh(fetchAllCashierData, 5000, {
    resource: ['products', 'categories', 'payment-methods', 'sales'],
  });

  const handleManualSync = async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    try {
      await fetchAllCashierData();
      toast.success('Katalog & stok berhasil disinkronisasi', { duration: 1800 });
    } finally {
      setIsSyncing(false);
    }
  };

  const addToCart = useCallback((product) => {
    if (product.stock <= 0) {
      toast.error('Stok produk habis!');
      return;
    }

    const currentExisting = cartRef.current.find((item) => item.id === product.id);
    if (currentExisting && currentExisting.qty >= product.stock) {
      toast.error(`Maksimal stok ${product.name} adalah ${product.stock}`);
      return;
    }

    setCart((prev) => {
      const existing = prev.find((item) => item.id === product.id);
      if (existing) {
        if (existing.qty >= product.stock) {
          return prev;
        }
        return prev.map((item) =>
          item.id === product.id ? { ...item, qty: item.qty + 1 } : item
        );
      }
      return [...prev, { ...product, qty: 1 }];
    });
  }, []);

  const removeFromCart = useCallback((id) => {
    setCart((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const updateQuantity = useCallback(
    (idx, amount) => {
      const currentTarget = cartRef.current[idx];
      if (!currentTarget) return;
      const liveProduct = products.find((p) => p.id === currentTarget.id);

      if (amount > 0 && liveProduct && currentTarget.qty >= liveProduct.stock) {
        toast.error(`Maksimal stok ${liveProduct.name} adalah ${liveProduct.stock}`);
        return;
      }

      setCart((prev) => {
        const newCart = [...prev];
        const target = newCart[idx];
        if (!target) return prev;
        const product = products.find((p) => p.id === target.id);

        if (amount > 0 && product && target.qty >= product.stock) {
          return prev;
        }

        const nextQty = target.qty + amount;
        if (nextQty <= 0) {
          return newCart.filter((_, i) => i !== idx);
        }
        newCart[idx] = { ...target, qty: nextQty };
        return newCart;
      });
    },
    [products]
  );

  // Fast Lookup Maps & Memoized Lists
  const categoryNameMap = useMemo(() => {
    const map = new Map();
    categories.forEach((c) => map.set(c.id, c.name));
    return map;
  }, [categories]);

  const categoryCounts = useMemo(() => {
    const counts = new Map();
    products.forEach((p) => {
      counts.set(p.category_id, (counts.get(p.category_id) || 0) + 1);
    });
    return counts;
  }, [products]);

  const cartQtyMap = useMemo(() => {
    const map = new Map();
    cart.forEach((c) => map.set(c.id, c.qty));
    return map;
  }, [cart]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (activeCategory !== null && p.category_id !== activeCategory) return false;
      if (!q) return true;
      return (
        p.name?.toLowerCase().includes(q) ||
        (p.sku && String(p.sku).toLowerCase().includes(q)) ||
        (p.barcode && String(p.barcode).toLowerCase().includes(q))
      );
    });
  }, [products, activeCategory, searchQuery]);

  // Barcode / Enter-to-add support on search bar
  const handleSearchKeyDown = (e) => {
    if (e.key === 'Enter' && searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const exactMatch = products.find(
        (p) =>
          (p.barcode && String(p.barcode).toLowerCase() === q) ||
          (p.sku && String(p.sku).toLowerCase() === q)
      );
      if (exactMatch) {
        addToCart(exactMatch);
        setSearchQuery('');
      } else if (filteredProducts.length === 1) {
        addToCart(filteredProducts[0]);
        setSearchQuery('');
      }
    }
  };

  // Totals (exact same business formula)
  const totalCartItems = useMemo(() => cart.reduce((sum, item) => sum + item.qty, 0), [cart]);
  const subTotal = useMemo(() => cart.reduce((sum, item) => sum + item.price * item.qty, 0), [cart]);

  let discountAmount = 0;
  if (appliedVoucher) {
    if (appliedVoucher.type === 'percent') {
      // Selaraskan pembulatan diskon ke rupiah penuh dengan backend (PHP_ROUND_HALF_UP)
      discountAmount = Math.round((subTotal * Number(appliedVoucher.value || 0)) / 100);
    } else {
      discountAmount = Math.round(Number(appliedVoucher.value || 0));
    }
    if (discountAmount > subTotal) discountAmount = subTotal;
  }
  const finalTotal = Math.max(0, subTotal - discountAmount);

  const selectedPMObj = useMemo(
    () => paymentMethods.find((p) => p.id === parseInt(effectivePaymentMethod, 10)),
    [paymentMethods, effectivePaymentMethod]
  );

  // Deteksi tunai HANYA dari tipe eksplisit 'cash' (bukan substring nama seperti 'Cashless')
  const isTunaiSelected = useMemo(() => {
    if (!selectedPMObj) return false;
    return selectedPMObj.type === 'cash';
  }, [selectedPMObj]);

  // Optimistic Stock Deduction directly on TanStack Query ['products'] cache
  const applyOptimisticStockDeduction = useCallback(
    (soldCart) => {
      const qtyById = new Map();
      soldCart.forEach((item) => qtyById.set(item.id, (qtyById.get(item.id) || 0) + item.qty));
      queryClient.setQueryData(['products'], (prev = []) =>
        prev.map((p) => {
          const deducted = qtyById.get(p.id);
          if (!deducted) return p;
          return { ...p, stock: Math.max(0, Number(p.stock) - deducted) };
        })
      );
    },
    [queryClient]
  );

  const handleApplyVoucher = async () => {
    const code = voucherCode.trim().toUpperCase();
    if (!code) return;
    setIsApplyingVoucher(true);
    try {
      const res = await api.get(`/vouchers/check/${encodeURIComponent(code)}`);
      setAppliedVoucher(res.data.data);
      setVoucherCode(res.data.data?.code || code);
      toast.success('Voucher berhasil diterapkan!');
    } catch (e) {
      setAppliedVoucher(null);
      const status = e.response?.status;
      const serverMsg =
        e.response?.data?.message ||
        (e.response?.data?.errors
          ? Object.values(e.response.data.errors).flat()[0]
          : null);
      if (status === 422) {
        toast.error(serverMsg || 'Kode voucher tidak valid atau tidak dapat digunakan!');
      } else if (status === 404) {
        toast.error(serverMsg || 'Kode voucher tidak ditemukan atau salah!');
      } else {
        toast.error(serverMsg || 'Kode voucher tidak valid!');
      }
    } finally {
      setIsApplyingVoucher(false);
    }
  };

  const handleCheckout = () => {
    if (isSubmitting) return;
    toast.dismiss();
    if (cart.length === 0) return;

    const trimmedVoucher = voucherCode.trim().toUpperCase();
    if (trimmedVoucher && (!appliedVoucher || String(appliedVoucher.code || '').toUpperCase() !== trimmedVoucher)) {
      toast.error(
        "Anda telah mengetik kode voucher tetapi belum menekan tombol 'Terapkan'. Silakan klik terapkan dulu atau hapus kodenya."
      );
      return;
    }

    if (!effectivePaymentMethod) {
      toast.error('Silakan pilih metode pembayaran terlebih dahulu!');
      return;
    }

    let cashAmount = finalTotal;
    if (isTunaiSelected) {
      if (finalTotal === 0 && cashReceived === '') {
        cashAmount = 0;
      } else {
        if (cashReceived === '') {
          toast.error('Silakan masukkan nominal uang fisik yang diterima dari pelanggan!');
          return;
        }
        cashAmount = parseFloat(cashReceived);
        if (isNaN(cashAmount) || cashAmount < finalTotal) {
          toast.error('Nominal uang yang diterima tidak valid atau kurang dari total belanja!');
          return;
        }
      }
    }
    const changeAmount = cashAmount - finalTotal;
    executeCheckout(cashAmount, changeAmount);
  };

  const executeCheckout = async (cashAmount, changeAmount) => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    toast.dismiss();
    const soldCartSnapshot = [...cart];
    try {
      const res = await api.post('/sales', {
        details: soldCartSnapshot.map((c) => ({ product_id: c.id, quantity: c.qty })),
        payment_method_id: parseInt(effectivePaymentMethod, 10),
        voucher_code: appliedVoucher?.code || undefined,
      });

      const saleData = res.data.data || res.data;

      if (saleData?.snap_data) {
        setMidtransSnapData(saleData.snap_data);
        setMidtransPendingSale(saleData);
        setIsMidtransModalOpen(true);
        return;
      }

      // Optimistic stock deduction immediately after sale confirmed
      applyOptimisticStockDeduction(soldCartSnapshot);
      emitRealtimeSync('sales');
      emitRealtimeSync('products');

      const serverTotal = Number(saleData?.final_amount ?? finalTotal);
      const serverCart =
        Array.isArray(saleData?.details) && saleData.details.length > 0
          ? saleData.details.map((d) => ({
              id: d.product_id,
              name:
                d.product?.name ||
                soldCartSnapshot.find((i) => i.id === d.product_id)?.name ||
                'Produk',
              price: Number(d.price_per_unit ?? 0),
              qty: Number(d.quantity ?? 0),
            }))
          : soldCartSnapshot;
      const authoritativeCash = isTunaiSelected ? cashAmount : serverTotal;
      const authoritativeChange = isTunaiSelected ? Math.max(0, authoritativeCash - serverTotal) : 0;

      setReceiptData({
        sale: saleData,
        cart: serverCart,
        total: serverTotal,
        cash_received: authoritativeCash,
        change: authoritativeChange,
        is_cash: isTunaiSelected,
      });

      setCart([]);
      setVoucherCode('');
      setAppliedVoucher(null);
      setShowVoucherInput(false);
      setCashReceived('');
      setIsMobileCartOpen(false);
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
    const soldCartSnapshot = [...cart];
    applyOptimisticStockDeduction(soldCartSnapshot);
    emitRealtimeSync('sales');
    emitRealtimeSync('products');

    const serverTotal = Number(confirmedSale?.final_amount ?? finalTotal);
    const serverCart =
      Array.isArray(confirmedSale?.details) && confirmedSale.details.length > 0
        ? confirmedSale.details.map((d) => ({
            id: d.product_id,
            name:
              d.product?.name ||
              soldCartSnapshot.find((i) => i.id === d.product_id)?.name ||
              'Produk',
            price: Number(d.price_per_unit ?? 0),
            qty: Number(d.quantity ?? 0),
          }))
        : soldCartSnapshot;

    setIsMidtransModalOpen(false);
    setReceiptData({
      sale: confirmedSale,
      cart: serverCart,
      total: serverTotal,
      cash_received: serverTotal,
      change: 0,
      is_cash: false,
    });
    setCart([]);
    setVoucherCode('');
    setAppliedVoucher(null);
    setShowVoucherInput(false);
    setCashReceived('');
    setMidtransSnapData(null);
    setMidtransPendingSale(null);
    setIsMobileCartOpen(false);
  };

  const handleLogoutClick = async () => {
    try {
      const res = await api.get('/cashier-sessions/current');
      setLogoutHasActiveSession(Boolean(res.data?.data || res.data));
    } catch {
      setLogoutHasActiveSession(false);
    }
    setIsLogoutModalOpen(true);
  };

  const handleConfirmLogout = async () => {
    setIsLoggingOut(true);
    try {
      if (cartStorageKey) {
        try {
          sessionStorage.removeItem(cartStorageKey);
        } catch {
          // ignore
        }
      }
      setCart([]);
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

  const cashNumeric = cashReceived ? parseFloat(cashReceived) : 0;

  return (
    <div className="pos-shell">
      {/* Modals */}
      <ConfirmModal
        isOpen={isLogoutModalOpen}
        title={logoutHasActiveSession ? 'Perhatian: Sesi Kasir Masih Aktif' : 'Konfirmasi Keluar'}
        message={
          logoutHasActiveSession ? (
            <span>
              Anda masih memiliki sesi kasir yang sedang aktif.
              <br />
              <br />
              <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                Anda dapat menutup sesi terlebih dahulu melalui tombol <strong>Tutup Sesi</strong> di bar atas, atau tetap keluar dan melanjutkannya nanti.
              </span>
            </span>
          ) : (
            'Apakah Anda yakin ingin keluar dari akun kasir?'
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
        title="Kosongkan Keranjang Belanja?"
        message="Semua item di pesanan aktif akan dihapus dan transaksi saat ini dibatalkan."
        confirmText="Ya, Kosongkan"
        cancelText="Batal"
        confirmVariant="danger"
        onConfirm={() => {
          setCart([]);
          setVoucherCode('');
          setAppliedVoucher(null);
          setCashReceived('');
          setIsClearCartModalOpen(false);
          toast.success('Keranjang berhasil dikosongkan');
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
          if (cartStorageKey) {
            try {
              sessionStorage.removeItem(cartStorageKey);
            } catch {
              // ignore
            }
          }
          setCart([]);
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
        isCash={Boolean(receiptData?.is_cash)}
      />

      <MidtransPayModal
        isOpen={isMidtransModalOpen}
        onClose={async () => {
          setIsMidtransModalOpen(false);
          setMidtransSnapData(null);
          setMidtransPendingSale(null);
          await refetchProducts();
        }}
        snapData={midtransSnapData}
        sale={midtransPendingSale}
        cart={cart}
        finalTotal={Number(midtransPendingSale?.final_amount ?? midtransSnapData?.gross_amount ?? finalTotal)}
        onPaymentSuccess={handleMidtransSuccess}
      />

      {/* 1. POSplus Slim Top Header Bar */}
      <header className="pos-topbar">
        {/* Left: Store Identity + Shift Badge + Cashier Name */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flexShrink: 0 }}>
          {settings?.store_logo ? (
            <img
              src={settings.store_logo}
              alt="Logo"
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '8px',
                objectFit: 'contain',
                border: '1px solid var(--border)',
                background: 'var(--bg-subtle)',
                flexShrink: 0,
              }}
            />
          ) : (
            <div
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '8px',
                background: 'var(--accent)',
                color: 'var(--accent-foreground)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Store size={18} />
            </div>
          )}

          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
              <span
                style={{
                  fontSize: '0.94rem',
                  fontWeight: 700,
                  color: 'var(--text-main)',
                  letterSpacing: '-0.015em',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  maxWidth: '170px',
                }}
              >
                {settings?.store_name || user?.store?.name || 'POS Terminal'}
              </span>
              <span className="badge badge-success" style={{ padding: '1px 7px', fontSize: '0.7rem' }}>
                <span
                  style={{
                    width: '6px',
                    height: '6px',
                    borderRadius: '9999px',
                    background: 'var(--success)',
                  }}
                />
                Sesi Aktif
              </span>
            </div>
            <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', lineHeight: 1.2 }}>
              Kasir: <strong style={{ color: 'var(--text-secondary)' }}>{user?.name || 'Aktif'}</strong>
            </div>
          </div>
        </div>

        {/* Center: Prominent Search & Barcode Scanner Input */}
        <div className="pos-search-wrap">
          <Search size={16} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
          <input
            ref={searchInputRef}
            type="text"
            placeholder="Cari produk atau scan barcode..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={handleSearchKeyDown}
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              style={{
                background: 'none',
                border: 'none',
                padding: '2px',
                cursor: 'pointer',
                color: 'var(--text-muted)',
                display: 'flex',
              }}
              title="Hapus pencarian"
            >
              <X size={15} />
            </button>
          ) : (
            <kbd className="ui-kbd" title="Tekan / untuk mencari">/</kbd>
          )}
        </div>

        {/* Right: Quick Action Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
          <button
            type="button"
            onClick={handleManualSync}
            className="btn-icon"
            style={{ width: '34px', height: '34px' }}
            title="Sinkronisasi Katalog & Stok"
            aria-label="Sinkronisasi Katalog"
          >
            <RefreshCw size={15} className={isSyncing ? 'animate-spin' : ''} />
          </button>

          <button
            type="button"
            onClick={() => navigate('/cashier/returns')}
            className="btn-outline"
            style={{ height: '34px', minHeight: '34px', padding: '0 10px', fontSize: '0.78rem' }}
            title="Riwayat & Retur Penjualan"
          >
            <RotateCcw size={15} />
            <span className="pos-topbar-action-label">Retur</span>
          </button>

          <button
            type="button"
            onClick={() => setIsExpenseModalOpen(true)}
            className="btn-outline"
            style={{ height: '34px', minHeight: '34px', padding: '0 10px', fontSize: '0.78rem' }}
            title="Catat Biaya Operasional Kas"
          >
            <Banknote size={15} />
            <span className="pos-topbar-action-label">Biaya</span>
          </button>

          <button
            type="button"
            onClick={() => setIsCloseSessionModalOpen(true)}
            className="btn-outline"
            style={{
              height: '34px',
              minHeight: '34px',
              padding: '0 10px',
              fontSize: '0.78rem',
              color: 'var(--warning)',
              borderColor: 'var(--warning-border)',
            }}
            title="Tutup Sesi Shift Kasir"
          >
            <Lock size={14} />
            <span className="pos-topbar-action-label">Tutup Sesi</span>
          </button>

          <AccentPicker compact />

          <button
            type="button"
            onClick={toggleTheme}
            className="btn-icon"
            style={{ width: '34px', height: '34px' }}
            title={theme === 'light' ? 'Mode Gelap' : 'Mode Terang'}
            aria-label="Ganti Tema"
          >
            {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
          </button>

          <button
            type="button"
            onClick={handleLogoutClick}
            className="btn-icon"
            style={{
              width: '34px',
              height: '34px',
              color: 'var(--danger)',
              borderColor: 'var(--danger-border)',
              background: 'var(--danger-bg)',
            }}
            title="Keluar (Logout)"
            aria-label="Keluar"
          >
            <LogOut size={15} />
          </button>
        </div>
      </header>

      {/* 2. Split-Screen Body */}
      <div className="pos-body">
        {/* LEFT PANEL (~65%-68%): Product Catalog */}
        <section className="pos-catalog" aria-label="Katalog Produk">
          {/* Category Pills */}
          <div className="pos-categories">
            <button
              type="button"
              className={`pos-cat-pill ${activeCategory === null ? 'active' : ''}`}
              onClick={() => setActiveCategory(null)}
            >
              <span>Semua</span>
              <span className="pos-cat-count">{products.length}</span>
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                className={`pos-cat-pill ${activeCategory === cat.id ? 'active' : ''}`}
                onClick={() => setActiveCategory(cat.id)}
              >
                <span>{cat.name}</span>
                <span className="pos-cat-count">{categoryCounts.get(cat.id) || 0}</span>
              </button>
            ))}
          </div>

          {/* Product Grid */}
          {filteredProducts.length === 0 ? (
            <div
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '3rem 1.5rem',
                color: 'var(--text-muted)',
                background: 'var(--bg-panel)',
                borderRadius: '12px',
                border: '1px dashed var(--border)',
                marginBottom: '1rem',
                textAlign: 'center',
              }}
            >
              <Search size={36} style={{ opacity: 0.35, marginBottom: '0.75rem' }} />
              <h3 style={{ margin: '0 0 0.25rem 0', fontSize: '1rem', fontWeight: 600, color: 'var(--text-main)' }}>
                Produk tidak ditemukan
              </h3>
              <p style={{ margin: 0, fontSize: '0.85rem' }}>
                Ubah kata kunci pencarian atau pilih kategori lain.
              </p>
              {(searchQuery || activeCategory !== null) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setActiveCategory(null);
                  }}
                  className="btn-outline"
                  style={{ marginTop: '0.85rem' }}
                >
                  Reset Filter
                </button>
              )}
            </div>
          ) : (
            <div className="pos-product-grid">
              {filteredProducts.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  categoryName={categoryNameMap.get(product.category_id)}
                  cartQty={cartQtyMap.get(product.id) || 0}
                  onAdd={addToCart}
                />
              ))}
            </div>
          )}
        </section>

        {/* Mobile Cart Backdrop */}
        {isMobileCartOpen && (
          <div
            className="pos-cart-backdrop"
            onClick={() => setIsMobileCartOpen(false)}
          />
        )}

        {/* RIGHT PANEL (~32%-35%): Sticky Full-Height Cart & Checkout */}
        <aside className={`pos-cart ${isMobileCartOpen ? 'mobile-open' : ''}`} aria-label="Keranjang Pesanan">
          {/* Cart Header */}
          <div className="pos-cart-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <h2 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700, color: 'var(--text-main)' }}>
                Pesanan Aktif
              </h2>
              <span className="badge badge-info tabular-nums">{totalCartItems} item</span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => setIsClearCartModalOpen(true)}
                  className="btn-ghost"
                  style={{
                    minHeight: '30px',
                    padding: '0 8px',
                    fontSize: '0.78rem',
                    color: 'var(--danger)',
                  }}
                  title="Kosongkan Keranjang"
                >
                  <Trash2 size={14} />
                  <span>Kosongkan</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsMobileCartOpen(false)}
                className="btn-icon pos-cart-close-mobile"
                style={{ width: '32px', height: '32px' }}
                aria-label="Tutup Keranjang"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Scrollable Cart Items */}
          <div className="pos-cart-items">
            {cart.length === 0 ? (
              <div
                style={{
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--text-muted)',
                  textAlign: 'center',
                  padding: '2rem 1rem',
                }}
              >
                <div
                  style={{
                    width: '56px',
                    height: '56px',
                    borderRadius: '14px',
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginBottom: '0.85rem',
                  }}
                >
                  <ShoppingCart size={24} style={{ opacity: 0.45 }} />
                </div>
                <p style={{ margin: '0 0 0.25rem 0', fontWeight: 600, fontSize: '0.92rem', color: 'var(--text-main)' }}>
                  Belum ada pesanan
                </p>
                <p style={{ margin: 0, fontSize: '0.8rem', maxWidth: '230px' }}>
                  Klik produk di katalog sebelah kiri atau scan barcode untuk menambahkan item.
                </p>
              </div>
            ) : (
              cart.map((item, idx) => (
                <div key={item.id} className="pos-cart-item">
                  {/* Mini Thumbnail / Initial */}
                  <div
                    style={{
                      width: '38px',
                      height: '38px',
                      borderRadius: '8px',
                      background: 'var(--bg-subtle)',
                      border: '1px solid var(--border)',
                      overflow: 'hidden',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      color: 'var(--text-muted)',
                    }}
                  >
                    {item.image ? (
                      <img
                        src={item.image}
                        alt={item.name}
                        loading="lazy"
                        decoding="async"
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : (
                      item.name?.slice(0, 2).toUpperCase()
                    )}
                  </div>

                  {/* Name & Unit/Subtotal Price */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: '0.84rem',
                        fontWeight: 600,
                        color: 'var(--text-main)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        lineHeight: 1.3,
                      }}
                      title={item.name}
                    >
                      {item.name}
                    </div>
                    <div
                      className="tabular-nums"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        fontSize: '0.76rem',
                        color: 'var(--text-muted)',
                        marginTop: '2px',
                      }}
                    >
                      <span>Rp {Number(item.price).toLocaleString('id-ID')}</span>
                      <span>•</span>
                      <strong style={{ color: 'var(--text-main)' }}>
                        Rp {(item.price * item.qty).toLocaleString('id-ID')}
                      </strong>
                    </div>
                  </div>

                  {/* Touch-Friendly Qty Stepper (32px) */}
                  <div className="pos-qty-stepper">
                    <button
                      type="button"
                      className="pos-qty-btn"
                      onClick={() => updateQuantity(idx, -1)}
                      title="Kurangi"
                      aria-label="Kurangi jumlah"
                    >
                      <Minus size={14} />
                    </button>
                    <span
                      className="tabular-nums"
                      style={{
                        minWidth: '22px',
                        textAlign: 'center',
                        fontSize: '0.84rem',
                        fontWeight: 700,
                        color: 'var(--text-main)',
                      }}
                    >
                      {item.qty}
                    </span>
                    <button
                      type="button"
                      className="pos-qty-btn"
                      onClick={() => updateQuantity(idx, 1)}
                      title="Tambah"
                      aria-label="Tambah jumlah"
                    >
                      <Plus size={14} />
                    </button>
                  </div>

                  {/* Delete Item */}
                  <button
                    type="button"
                    onClick={() => removeFromCart(item.id)}
                    className="table-action-btn delete"
                    title="Hapus item"
                    aria-label={`Hapus ${item.name}`}
                    style={{ width: '28px', height: '28px', flexShrink: 0 }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))
            )}
          </div>

          {/* Sticky Checkout Footer */}
          <div className="pos-cart-footer">
            {/* Compact Collapsible Voucher Row */}
            <div>
              {appliedVoucher ? (
                <div
                  className="tabular-nums"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '6px 10px',
                    borderRadius: '8px',
                    background: 'var(--success-soft)',
                    border: '1px solid var(--success-border)',
                    color: 'var(--success)',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                    <Check size={14} />
                    Voucher <strong>{appliedVoucher.code}</strong> (-Rp {discountAmount.toLocaleString('id-ID')})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setAppliedVoucher(null);
                      setVoucherCode('');
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--danger)',
                      cursor: 'pointer',
                      display: 'flex',
                      padding: '2px',
                    }}
                    title="Hapus voucher"
                  >
                    <X size={14} />
                  </button>
                </div>
              ) : !showVoucherInput ? (
                <button
                  type="button"
                  onClick={() => setShowVoucherInput(true)}
                  className="btn-ghost"
                  style={{
                    width: '100%',
                    justifyContent: 'space-between',
                    minHeight: '32px',
                    padding: '0 8px',
                    fontSize: '0.78rem',
                    border: '1px dashed var(--border)',
                    color: 'var(--text-muted)',
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <Tag size={13} />
                    Punya kode voucher / promo?
                  </span>
                  <ChevronDown size={14} />
                </button>
              ) : (
                <div style={{ display: 'flex', gap: '6px' }}>
                  <div style={{ position: 'relative', flex: 1 }}>
                    <Tag
                      size={14}
                      style={{
                        position: 'absolute',
                        left: '10px',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        color: 'var(--text-muted)',
                      }}
                    />
                    <input
                      type="text"
                      placeholder="Kode voucher..."
                      value={voucherCode}
                      onChange={(e) => {
                        setVoucherCode(e.target.value.toUpperCase());
                        setAppliedVoucher(null);
                      }}
                      className="premium-input"
                      style={{
                        minHeight: '34px',
                        height: '34px',
                        paddingLeft: '30px',
                        fontSize: '0.82rem',
                        textTransform: 'uppercase',
                      }}
                      disabled={isSubmitting}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleApplyVoucher}
                    disabled={isSubmitting || !voucherCode.trim() || isApplyingVoucher}
                    className="btn-primary"
                    style={{ minHeight: '34px', height: '34px', padding: '0 12px', fontSize: '0.78rem' }}
                  >
                    {isApplyingVoucher ? <Loader2 size={14} className="animate-spin" /> : 'Terapkan'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowVoucherInput(false);
                      setVoucherCode('');
                    }}
                    className="btn-icon"
                    style={{ width: '34px', height: '34px' }}
                    title="Tutup input voucher"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}
            </div>

            {/* Payment Method Grid */}
            <div>
              <div
                style={{
                  fontSize: '0.74rem',
                  fontWeight: 600,
                  color: 'var(--text-muted)',
                  marginBottom: '5px',
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                }}
              >
                Metode Pembayaran
              </div>
              <div className="pos-pm-grid">
                {paymentMethods.map((pm) => {
                  const isActive = String(effectivePaymentMethod) === String(pm.id);
                  return (
                    <button
                      key={pm.id}
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => setSelectedPaymentMethod(pm.id)}
                      className={`pos-pm-btn ${isActive ? 'active' : ''}`}
                    >
                      <span style={{ display: 'flex', flexShrink: 0 }}>
                        {getPaymentMethodIcon(pm)}
                      </span>
                      <span
                        style={{
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {pm.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Cash Input & Quick Presets (Only when Tunai or none selected yet) */}
            {(isTunaiSelected || !effectivePaymentMethod) && (
              <div>
                <div style={{ position: 'relative' }}>
                  <span
                    style={{
                      position: 'absolute',
                      left: '10px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      color: 'var(--text-muted)',
                    }}
                  >
                    Rp
                  </span>
                  <input
                    type="text"
                    className="premium-input tabular-nums"
                    value={cashReceived !== '' ? Number(cashReceived).toLocaleString('id-ID') : ''}
                    onChange={(e) => setCashReceived(e.target.value.replace(/\D/g, ''))}
                    placeholder="Uang diterima pelanggan..."
                    disabled={isSubmitting || (!isTunaiSelected && Boolean(effectivePaymentMethod))}
                    onKeyDown={(e) => ['e', 'E', '+', '-'].includes(e.key) && e.preventDefault()}
                    style={{
                      minHeight: '36px',
                      height: '36px',
                      paddingLeft: '34px',
                      fontWeight: 700,
                    }}
                  />
                </div>

                {cart.length > 0 && (
                  <div className="cash-presets-container">
                    <button
                      type="button"
                      disabled={isSubmitting}
                      className={`cash-preset-chip ${String(cashReceived) === String(finalTotal) ? 'active' : ''}`}
                      onClick={() => setCashReceived(String(finalTotal))}
                    >
                      Uang Pas
                    </button>
                    {finalTotal > 0 &&
                      [20000, 50000, 100000].map((amount) => (
                        <button
                          key={amount}
                          type="button"
                          disabled={isSubmitting}
                          className={`cash-preset-chip ${String(cashReceived) === String(amount) ? 'active' : ''}`}
                          onClick={() => setCashReceived(String(amount))}
                        >
                          Rp {amount.toLocaleString('id-ID')}
                        </button>
                      ))}
                  </div>
                )}

                {isTunaiSelected && cashReceived !== '' && cart.length > 0 && (
                  <div
                    className="tabular-nums"
                    style={{
                      marginTop: '6px',
                      padding: '6px 10px',
                      borderRadius: '8px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      fontSize: '0.82rem',
                      fontWeight: 700,
                      background: cashNumeric >= finalTotal ? 'var(--success-soft)' : 'var(--danger-bg)',
                      border: `1px solid ${cashNumeric >= finalTotal ? 'var(--success-border)' : 'var(--danger-border)'}`,
                      color: cashNumeric >= finalTotal ? 'var(--success)' : 'var(--danger)',
                    }}
                  >
                    <span>{cashNumeric >= finalTotal ? 'Kembalian' : 'Kurang'}</span>
                    <span style={{ fontSize: '0.94rem' }}>
                      Rp {Math.abs(cashNumeric - finalTotal).toLocaleString('id-ID')}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Totals Breakdown */}
            <div
              className="tabular-nums"
              style={{
                paddingTop: '6px',
                borderTop: '1px solid var(--border)',
                display: 'flex',
                flexDirection: 'column',
                gap: '3px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                <span>Subtotal</span>
                <span>Rp {subTotal.toLocaleString('id-ID')}</span>
              </div>
              {appliedVoucher && (
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: 'var(--success)', fontWeight: 600 }}>
                  <span>Diskon ({appliedVoucher.code})</span>
                  <span>-Rp {discountAmount.toLocaleString('id-ID')}</span>
                </div>
              )}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'baseline',
                  marginTop: '2px',
                }}
              >
                <span style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-main)' }}>
                  TOTAL BAYAR
                </span>
                <span
                  className="pos-total"
                  style={{
                    fontSize: '1.35rem',
                    fontWeight: 800,
                    color: 'var(--text-main)',
                    letterSpacing: '-0.02em',
                  }}
                >
                  Rp {finalTotal.toLocaleString('id-ID')}
                </span>
              </div>
            </div>

            {/* Primary Checkout CTA (48px) */}
            <button
              type="button"
              className="checkout-btn"
              onClick={handleCheckout}
              disabled={cart.length === 0 || isSubmitting}
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={18} className="animate-spin" />
                  <span>Memproses Pembayaran...</span>
                </>
              ) : (
                <span>Proses Pembayaran • Rp {finalTotal.toLocaleString('id-ID')}</span>
              )}
            </button>
          </div>
        </aside>
      </div>

      {/* 3. Mobile/Tablet Floating Cart Bar (< 1024px) */}
      <button
        type="button"
        className="pos-mobile-cart-bar"
        onClick={() => setIsMobileCartOpen(true)}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
          <ShoppingCart size={18} />
          <span>Lihat Keranjang ({totalCartItems} item)</span>
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
          <span>Rp {finalTotal.toLocaleString('id-ID')}</span>
          <ChevronRight size={17} />
        </span>
      </button>
    </div>
  );
};

export default CashierDashboard;
