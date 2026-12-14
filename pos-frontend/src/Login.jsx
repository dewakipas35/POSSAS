import React, { useState, useEffect } from 'react';
import { useAuth } from './AuthContext';
import { useSettings } from './SettingsContext';
import { useTheme } from './ThemeContext';
import { Link } from 'react-router-dom';
import {
  Store,
  User,
  Lock,
  Building2,
  ArrowRight,
  ShieldCheck,
  CheckSquare,
  Square,
  KeyRound,
  X,
  Eye,
  EyeOff,
  Zap,
  TrendingUp,
  Sun,
  Moon,
  Loader2,
} from 'lucide-react';
import ForgotPasswordModal from './components/ForgotPasswordModal';
import AccentPicker from './components/AccentPicker';
import toast from 'react-hot-toast';

const Login = () => {
  const { settings } = useSettings();
  const { theme, toggleTheme } = useTheme();
  const [loginMode, setLoginMode] = useState('cashier'); // 'cashier' | 'owner'

  // Cashier form state
  const [storeCode, setStoreCode] = useState('');
  const [username, setUsername] = useState('');
  const [cashierPin, setCashierPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [rememberStoreCode, setRememberStoreCode] = useState(true);

  // Owner form state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [isForgotModalOpen, setIsForgotModalOpen] = useState(false);
  const [isCashierPinModalOpen, setIsCashierPinModalOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const { login } = useAuth();

  useEffect(() => {
    const savedCode = localStorage.getItem('pos_saved_store_code');
    if (savedCode) {
      setStoreCode(savedCode);
    }
  }, []);

  const handleCashierSubmit = async (e) => {
    e.preventDefault();
    if (isLoading) return;
    if (!storeCode.trim() || !username.trim() || !cashierPin) {
      toast.error('Mohon isi Kode Toko, Username, dan PIN / Password kasir.');
      return;
    }

    setIsLoading(true);
    try {
      const normalizedStoreCode = storeCode.trim().toUpperCase();
      const res = await login(
        {
          store_code: normalizedStoreCode,
          username: username.trim(),
          password: cashierPin,
        },
        { portal: 'public' }
      );
      if (!res.success) {
        toast.error(res.message || 'Gagal login kasir.');
      } else {
        if (rememberStoreCode) {
          localStorage.setItem('pos_saved_store_code', normalizedStoreCode);
        } else {
          localStorage.removeItem('pos_saved_store_code');
        }
        toast.success('Login kasir berhasil!');
      }
    } catch {
      toast.error('Terjadi kesalahan saat login.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleOwnerSubmit = async (e) => {
    e.preventDefault();
    if (isLoading) return;
    if (!email.trim() || !password) {
      toast.error('Mohon isi Email dan Password.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await login(
        {
          email: email.trim(),
          password,
        },
        { portal: 'public' }
      );
      if (!res.success) {
        toast.error(res.message || 'Gagal login pemilik.');
      } else {
        toast.success('Login berhasil!');
      }
    } catch {
      toast.error('Terjadi kesalahan saat login.');
    } finally {
      setIsLoading(false);
    }
  };

  const isDark = theme === 'dark';

  const inputStyle = {
    paddingLeft: '2.45rem',
    height: '42px',
  };

  return (
    <div
      className="auth-dot-bg"
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: 'var(--text-main)',
        padding: '1.5rem 1rem',
      }}
    >
      <style>{`
        .auth-split-card {
          display: grid;
          grid-template-columns: 1fr 1fr;
          max-width: 980px;
          width: 100%;
          min-height: 580px;
          background: var(--bg-panel);
          border: 1px solid var(--border);
          border-radius: 16px;
          box-shadow: var(--shadow-lg);
          overflow: hidden;
        }
        .auth-hero-pane {
          background: var(--bg-subtle);
          border-right: 1px solid var(--border);
          padding: 2.75rem 2.5rem;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
        }
        .auth-form-pane {
          padding: 2.5rem;
          display: flex;
          flex-direction: column;
          justify-content: center;
          background: var(--bg-panel);
        }
        .auth-feature-item {
          display: flex;
          align-items: flex-start;
          gap: 12px;
          padding: 12px 14px;
          border-radius: 10px;
          background: var(--bg-panel);
          border: 1px solid var(--border);
        }
        .auth-mobile-brand {
          display: none;
        }
        @media (max-width: 900px) {
          .auth-split-card {
            grid-template-columns: 1fr;
            max-width: 450px;
            min-height: auto;
          }
          .auth-hero-pane {
            display: none;
          }
          .auth-form-pane {
            padding: 2rem 1.5rem;
          }
          .auth-mobile-brand {
            display: flex;
          }
        }
      `}</style>

      <div className="auth-split-card animate-slide-up">
        {/* LEFT COLUMN: Crisp Brand & Features */}
        <div className="auth-hero-pane">
          <div>
            {/* Brand */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '2rem' }}>
              {settings?.app_logo ? (
                <img
                  src={settings.app_logo}
                  alt="Logo"
                  style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: '10px',
                    objectFit: 'contain',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-panel)',
                    padding: '4px',
                  }}
                />
              ) : (
                <div
                  style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: '10px',
                    background: 'var(--accent)',
                    color: 'var(--accent-foreground)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Store size={20} />
                </div>
              )}
              <div>
                <div style={{ fontSize: '1.05rem', fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--text-main)' }}>
                  {settings?.app_name || 'POS Kasir Pintar'}
                </div>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                  Multi-Tenant Smart POS & Accounting
                </div>
              </div>
            </div>

            <h1
              style={{
                fontSize: '1.65rem',
                fontWeight: 700,
                lineHeight: 1.28,
                letterSpacing: '-0.025em',
                margin: '0 0 0.75rem 0',
                color: 'var(--text-main)',
              }}
            >
              Operasional kasir cepat & pembukuan otomatis dalam satu workspace.
            </h1>
            <p
              style={{
                fontSize: '0.88rem',
                color: 'var(--text-muted)',
                lineHeight: 1.6,
                margin: '0 0 1.75rem 0',
              }}
            >
              Dirancang untuk meja kasir yang responsif, sinkronisasi stok real-time, hingga laporan laba rugi dan neraca tanpa repot.
            </p>

            {/* 3 Feature Cards */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div className="auth-feature-item">
                <div
                  style={{
                    width: '34px',
                    height: '34px',
                    borderRadius: '8px',
                    background: 'var(--accent-soft)',
                    border: '1px solid var(--accent-border)',
                    color: 'var(--accent)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <Zap size={16} />
                </div>
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.85rem', color: 'var(--text-main)' }}>
                    Terminal Kasir Cepat & Struk Instan
                  </div>
                  <div style={{ fontSize: '0.77rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                    Mendukung scan barcode, pembayaran Tunai & QRIS Midtrans, dan cetak struk thermal.
                  </div>
                </div>
              </div>

              <div className="auth-feature-item">
                <div
                  style={{
                    width: '34px',
                    height: '34px',
                    borderRadius: '8px',
                    background: 'var(--success-soft)',
                    border: '1px solid var(--success-border)',
                    color: 'var(--success)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <TrendingUp size={16} />
                </div>
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.85rem', color: 'var(--text-main)' }}>
                    Laba Rugi & Neraca Real-Time
                  </div>
                  <div style={{ fontSize: '0.77rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                    Jurnal akuntansi dan HPP tercatat otomatis setiap transaksi selesai.
                  </div>
                </div>
              </div>

              <div className="auth-feature-item">
                <div
                  style={{
                    width: '34px',
                    height: '34px',
                    borderRadius: '8px',
                    background: 'var(--warning-soft)',
                    border: '1px solid var(--warning-border)',
                    color: 'var(--warning)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <ShieldCheck size={16} />
                </div>
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.85rem', color: 'var(--text-main)' }}>
                    Isolasi Data Multi-Tenant
                  </div>
                  <div style={{ fontSize: '0.77rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                    Data setiap toko terpisah mandiri dengan kontrol akses kasir dan shift.
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '0.76rem',
              color: 'var(--text-muted)',
              marginTop: '1.75rem',
            }}
          >
            <span
              style={{
                width: '7px',
                height: '7px',
                borderRadius: '9999px',
                background: 'var(--success)',
              }}
            />
            <span>Sistem Operasional Normal & Siap Digunakan</span>
          </div>
        </div>

        {/* RIGHT COLUMN: Auth Form */}
        <div className="auth-form-pane">
          {/* Mobile Brand Header */}
          <div
            className="auth-mobile-brand"
            style={{
              alignItems: 'center',
              gap: '10px',
              marginBottom: '1.25rem',
            }}
          >
            <div
              style={{
                width: '38px',
                height: '38px',
                borderRadius: '10px',
                background: 'var(--accent)',
                color: 'var(--accent-foreground)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Store size={20} />
            </div>
            <div>
              <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-main)' }}>
                {settings?.app_name || 'POS Kasir Pintar'}
              </div>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                Masuk untuk mengelola kasir & toko
              </div>
            </div>
          </div>

          {/* Mode Tabs + Theme/Accent Controls */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '1.5rem' }}>
            <div
              style={{
                flex: 1,
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                background: 'var(--bg-subtle)',
                padding: '3px',
                borderRadius: '9px',
                border: '1px solid var(--border)',
              }}
            >
              <button
                type="button"
                onClick={() => setLoginMode('cashier')}
                style={{
                  height: '34px',
                  borderRadius: '7px',
                  border: 'none',
                  background: loginMode === 'cashier' ? 'var(--bg-panel)' : 'transparent',
                  color: loginMode === 'cashier' ? 'var(--text-main)' : 'var(--text-muted)',
                  fontWeight: loginMode === 'cashier' ? 600 : 500,
                  boxShadow: loginMode === 'cashier' ? 'var(--shadow-sm)' : 'none',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  fontSize: '0.84rem',
                  transition: 'all 150ms ease',
                }}
              >
                <KeyRound size={14} />
                <span>Kasir Toko</span>
              </button>

              <button
                type="button"
                onClick={() => setLoginMode('owner')}
                style={{
                  height: '34px',
                  borderRadius: '7px',
                  border: 'none',
                  background: loginMode === 'owner' ? 'var(--bg-panel)' : 'transparent',
                  color: loginMode === 'owner' ? 'var(--text-main)' : 'var(--text-muted)',
                  fontWeight: loginMode === 'owner' ? 600 : 500,
                  boxShadow: loginMode === 'owner' ? 'var(--shadow-sm)' : 'none',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  fontSize: '0.84rem',
                  transition: 'all 150ms ease',
                }}
              >
                <ShieldCheck size={14} />
                <span>Pemilik Toko</span>
              </button>
            </div>

            <AccentPicker />

            <button
              onClick={toggleTheme}
              type="button"
              className="btn-icon"
              title={isDark ? 'Mode Terang' : 'Mode Gelap'}
              aria-label="Ganti Tema"
            >
              {isDark ? <Sun size={16} /> : <Moon size={16} />}
            </button>
          </div>

          {/* Heading */}
          <div style={{ marginBottom: '1.35rem' }}>
            <h2 style={{ margin: '0 0 4px 0', fontSize: '1.35rem', fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--text-main)' }}>
              {loginMode === 'cashier' ? 'Masuk Terminal Kasir' : 'Masuk Dashboard Pemilik'}
            </h2>
            <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              {loginMode === 'cashier'
                ? 'Masukkan Kode Toko, Username, dan PIN / Password kasir.'
                : 'Masukkan Email atau No. Handphone terdaftar untuk mengelola toko.'}
            </p>
          </div>

          {/* FORM 1: KASIR */}
          {loginMode === 'cashier' && (
            <form onSubmit={handleCashierSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ fontWeight: 600, fontSize: '0.82rem', color: 'var(--text-main)', display: 'block', marginBottom: '5px' }}>
                  Kode Toko <span style={{ color: 'var(--danger)' }}>*</span>
                </label>
                <div style={{ position: 'relative' }}>
                  <Building2 size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    required
                    value={storeCode}
                    onChange={(e) => setStoreCode(e.target.value.toUpperCase())}
                    className="premium-input"
                    placeholder="Contoh: TOKO01"
                    style={{ ...inputStyle, textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 700 }}
                    disabled={isLoading}
                    autoFocus
                  />
                </div>
              </div>

              <div>
                <label style={{ fontWeight: 600, fontSize: '0.82rem', color: 'var(--text-main)', display: 'block', marginBottom: '5px' }}>
                  Username Kasir <span style={{ color: 'var(--danger)' }}>*</span>
                </label>
                <div style={{ position: 'relative' }}>
                  <User size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="premium-input"
                    placeholder="Contoh: kasir1"
                    style={inputStyle}
                    disabled={isLoading}
                  />
                </div>
              </div>

              <div>
                <label style={{ fontWeight: 600, fontSize: '0.82rem', color: 'var(--text-main)', display: 'block', marginBottom: '5px' }}>
                  PIN / Password Kasir <span style={{ color: 'var(--danger)' }}>*</span>
                </label>
                <div style={{ position: 'relative' }}>
                  <Lock size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input
                    type={showPin ? 'text' : 'password'}
                    required
                    value={cashierPin}
                    onChange={(e) => setCashierPin(e.target.value)}
                    className="premium-input"
                    placeholder="Masukkan PIN atau sandi kasir"
                    style={{ ...inputStyle, paddingRight: '2.5rem' }}
                    disabled={isLoading}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin(!showPin)}
                    tabIndex={-1}
                    style={{
                      position: 'absolute',
                      right: '10px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      color: 'var(--text-muted)',
                      cursor: 'pointer',
                      padding: '4px',
                      display: 'flex',
                    }}
                    title={showPin ? 'Sembunyikan sandi' : 'Tampilkan sandi'}
                  >
                    {showPin ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.82rem' }}>
                <button
                  type="button"
                  onClick={() => setRememberStoreCode(!rememberStoreCode)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    cursor: 'pointer',
                    background: 'none',
                    border: 'none',
                    padding: 0,
                    color: 'var(--text-muted)',
                    fontSize: '0.82rem',
                    fontWeight: 500,
                  }}
                >
                  {rememberStoreCode ? <CheckSquare size={16} style={{ color: 'var(--accent)' }} /> : <Square size={16} />}
                  <span>Ingat Kode Toko</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsCashierPinModalOpen(true)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--accent)',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  Lupa PIN / Password?
                </button>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="btn-primary"
                style={{ height: '44px', marginTop: '4px', fontSize: '0.9rem' }}
              >
                {isLoading ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    <span>Memverifikasi Kasir...</span>
                  </>
                ) : (
                  <>
                    <span>Masuk ke Terminal Kasir</span>
                    <ArrowRight size={16} />
                  </>
                )}
              </button>
            </form>
          )}

          {/* FORM 2: PEMILIK TOKO */}
          {loginMode === 'owner' && (
            <form onSubmit={handleOwnerSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ fontWeight: 600, fontSize: '0.82rem', color: 'var(--text-main)', display: 'block', marginBottom: '5px' }}>
                  Email atau No. Handphone <span style={{ color: 'var(--danger)' }}>*</span>
                </label>
                <div style={{ position: 'relative' }}>
                  <User size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="premium-input"
                    placeholder="pemilik@email.com atau 08123456789"
                    style={inputStyle}
                    disabled={isLoading}
                    autoFocus
                  />
                </div>
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '5px' }}>
                  <label style={{ fontWeight: 600, fontSize: '0.82rem', color: 'var(--text-main)' }}>
                    Password Akun <span style={{ color: 'var(--danger)' }}>*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsForgotModalOpen(true)}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--accent)',
                      fontWeight: 600,
                      cursor: 'pointer',
                      fontSize: '0.8rem',
                      padding: 0,
                    }}
                  >
                    Lupa Password?
                  </button>
                </div>
                <div style={{ position: 'relative' }}>
                  <Lock size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="premium-input"
                    placeholder="••••••••"
                    style={{ ...inputStyle, paddingRight: '2.5rem' }}
                    disabled={isLoading}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    tabIndex={-1}
                    style={{
                      position: 'absolute',
                      right: '10px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      color: 'var(--text-muted)',
                      cursor: 'pointer',
                      padding: '4px',
                      display: 'flex',
                    }}
                    title={showPassword ? 'Sembunyikan Password' : 'Tampilkan Password'}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="btn-primary"
                style={{ height: '44px', marginTop: '4px', fontSize: '0.9rem' }}
              >
                {isLoading ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    <span>Memeriksa Kredensial...</span>
                  </>
                ) : (
                  <>
                    <span>Masuk ke Dashboard</span>
                    <ArrowRight size={16} />
                  </>
                )}
              </button>
            </form>
          )}

          {/* Bottom Link: Register Store (Strictly NO developer link here) */}
          <div
            style={{
              textAlign: 'center',
              marginTop: '1.5rem',
              paddingTop: '1.25rem',
              borderTop: '1px solid var(--border)',
              fontSize: '0.84rem',
              color: 'var(--text-muted)',
            }}
          >
            Belum memiliki toko?{' '}
            <Link to="/register-store" style={{ color: 'var(--accent)', fontWeight: 600, textDecoration: 'none' }}>
              Daftar Toko Baru →
            </Link>
          </div>
        </div>
      </div>

      {/* Modal Bantuan Lupa PIN Kasir */}
      {isCashierPinModalOpen && (
        <div
          className="modal-overlay"
          onClick={() => setIsCashierPinModalOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(9, 9, 11, 0.55)',
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'center',
            padding: '1rem',
            paddingTop: 'clamp(3rem, 10vh, 5rem)',
            overflowY: 'auto',
            zIndex: 9999,
          }}
        >
          <div
            className="animate-slide-up"
            onClick={(e) => e.stopPropagation()}
            style={{
              background: 'var(--bg-panel)',
              borderRadius: '14px',
              width: '100%',
              maxWidth: '420px',
              boxShadow: 'var(--shadow-xl)',
              border: '1px solid var(--border)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                padding: '1.1rem 1.25rem',
                borderBottom: '1px solid var(--border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <KeyRound size={18} style={{ color: 'var(--warning)' }} />
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: 'var(--text-main)' }}>
                  Lupa PIN / Password Kasir?
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsCashierPinModalOpen(false)}
                className="btn-ghost"
                style={{ width: '30px', height: '30px', minHeight: '30px', padding: 0 }}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ padding: '1.25rem' }}>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', lineHeight: 1.5, margin: '0 0 1rem' }}>
                Demi keamanan operasional toko, akun kasir dikelola langsung oleh Pemilik Toko.
              </p>

              <div
                style={{
                  padding: '0.9rem 1rem',
                  background: 'var(--bg-subtle)',
                  borderRadius: '10px',
                  fontSize: '0.84rem',
                  color: 'var(--text-main)',
                  border: '1px solid var(--border)',
                  lineHeight: 1.6,
                }}
              >
                <div style={{ fontWeight: 600, marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--accent)' }}>
                  <ShieldCheck size={15} /> Cara Reset PIN / Password Kasir:
                </div>
                <ol style={{ margin: 0, paddingLeft: '1.15rem', display: 'flex', flexDirection: 'column', gap: '3px' }}>
                  <li>Hubungi <b>Pemilik Toko (Superadmin)</b> Anda.</li>
                  <li>Pemilik Toko membuka menu <b>Pengguna</b> di Dashboard.</li>
                  <li>Pemilik Toko dapat langsung memperbarui PIN / kata sandi akun kasir Anda.</li>
                </ol>
              </div>
            </div>

            <div
              style={{
                padding: '0.85rem 1.25rem',
                borderTop: '1px solid var(--border)',
                background: 'var(--bg-subtle)',
                display: 'flex',
                justifyContent: 'flex-end',
              }}
            >
              <button
                type="button"
                onClick={() => setIsCashierPinModalOpen(false)}
                className="btn-primary"
              >
                Mengerti
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Lupa Password Pemilik */}
      <ForgotPasswordModal
        isOpen={isForgotModalOpen}
        onClose={() => setIsForgotModalOpen(false)}
        initialIdentifier={email}
        initialStoreCode={storeCode}
      />
    </div>
  );
};

export default Login;
