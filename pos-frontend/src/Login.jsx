import React, { useState, useEffect } from 'react';
import { useAuth } from './AuthContext';
import { useSettings } from './SettingsContext';
import { useTheme } from './ThemeContext';
import { useNavigate, Link } from 'react-router-dom';
import { 
  Store, User, Lock, Building2, ArrowRight, ShieldCheck, CheckSquare, Square, 
  KeyRound, HelpCircle, X, Eye, EyeOff, Sparkles, Zap, TrendingUp, Sun, Moon
} from 'lucide-react';
import ForgotPasswordModal from './components/ForgotPasswordModal';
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

  // Owner/Dev form state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [isForgotModalOpen, setIsForgotModalOpen] = useState(false);
  const [isCashierPinModalOpen, setIsCashierPinModalOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    const savedCode = localStorage.getItem('pos_saved_store_code');
    if (savedCode) {
      setStoreCode(savedCode);
    }
  }, []);

  const handleCashierSubmit = async (e) => {
    e.preventDefault();
    if (!storeCode.trim() || !username.trim() || !cashierPin.trim()) {
      toast.error('Mohon isi Kode Toko, Username, dan PIN / Password kasir.');
      return;
    }

    setIsLoading(true);
    try {
      if (rememberStoreCode) {
        localStorage.setItem('pos_saved_store_code', storeCode.trim().toUpperCase());
      } else {
        localStorage.removeItem('pos_saved_store_code');
      }

      const res = await login({
        store_code: storeCode.trim().toUpperCase(),
        username: username.trim(),
        password: cashierPin.trim(),
      });
      if (!res.success) {
        toast.error(res.message || 'Gagal login kasir.');
      } else {
        toast.success('Login kasir berhasil!');
      }
    } catch (err) {
      toast.error('Terjadi kesalahan saat login.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleOwnerSubmit = async (e) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) {
      toast.error('Mohon isi Email dan Password.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await login({
        email: email.trim(),
        password: password.trim(),
      });
      if (!res.success) {
        toast.error(res.message || 'Gagal login pemilik.');
      } else {
        toast.success('Login berhasil!');
      }
    } catch (err) {
      toast.error('Terjadi kesalahan saat login.');
    } finally {
      setIsLoading(false);
    }
  };

  const isDark = theme === 'dark';

  const inputStyle = {
    paddingLeft: '2.6rem',
    width: '100%',
    borderRadius: '12px',
    height: '46px',
    fontSize: '0.92rem',
    background: isDark ? 'rgba(15, 23, 42, 0.75)' : '#ffffff',
    border: isDark ? '1px solid #334155' : '1px solid #e2e8f0',
    boxShadow: isDark ? 'none' : '0 1px 3px rgba(0, 0, 0, 0.04)',
    color: 'var(--text-main)',
    outline: 'none',
    transition: 'all 0.2s ease'
  };

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'var(--bg-app, #f8fafc)',
      color: 'var(--text-main, #0f172a)',
      padding: '2rem 1.25rem',
      position: 'relative',
      overflow: 'hidden'
    }}>
      <style>{`
        .login-split-container {
          display: grid;
          grid-template-columns: 1fr 1fr;
          max-width: 1060px;
          width: 100%;
          min-height: 620px;
          background: var(--bg-panel, #ffffff);
          border-radius: 1.75rem;
          box-shadow: ${isDark 
            ? '0 25px 60px -15px rgba(0, 0, 0, 0.5), 0 0 0 1px rgba(255, 255, 255, 0.08)' 
            : '0 20px 50px -12px rgba(15, 23, 42, 0.08), 0 0 0 1px #e2e8f0'};
          overflow: hidden;
          position: relative;
          z-index: 1;
        }

        .login-hero-showcase {
          background: ${isDark 
            ? 'linear-gradient(145deg, #090d16 0%, #171c2c 40%, #1e1b4b 100%)' 
            : 'linear-gradient(145deg, #ffffff 0%, #f8fafc 45%, #f1f5f9 100%)'};
          color: ${isDark ? '#ffffff' : '#0f172a'};
          padding: 3.25rem 2.75rem;
          display: flex;
          flex-direction: column;
          justifyContent: space-between;
          position: relative;
          overflow: hidden;
          border-right: 1px solid var(--border);
        }

        .login-form-panel {
          padding: 3.25rem 2.75rem;
          display: flex;
          flex-direction: column;
          justifyContent: center;
          background: ${isDark 
            ? 'linear-gradient(155deg, #1e293b 0%, #151e2e 50%, #0f172a 100%)' 
            : 'linear-gradient(155deg, #ffffff 0%, #f8fafc 60%, #f1f5f9 100%)'};
          position: relative;
          overflow: hidden;
        }

        .login-form-panel input:focus {
          border-color: var(--accent, #3b82f6) !important;
          box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.12) !important;
        }

        .login-feature-card {
          display: flex;
          align-items: flex-start;
          gap: 14px;
          padding: 14px 16px;
          border-radius: 14px;
          background: ${isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(255, 255, 255, 0.85)'};
          border: 1px solid ${isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(226, 232, 240, 0.9)'};
          backdrop-filter: blur(10px);
          box-shadow: ${isDark ? 'none' : '0 2px 8px rgba(0, 0, 0, 0.04)'};
          transition: all 0.2s ease;
        }

        .login-feature-card:hover {
          background: ${isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(255, 255, 255, 0.98)'};
          transform: translateY(-2px);
          border-color: ${isDark ? 'rgba(255, 255, 255, 0.2)' : 'var(--accent)'};
        }

        .ambient-glow-1 {
          position: absolute;
          top: -120px;
          left: -100px;
          width: 350px;
          height: 350px;
          border-radius: 50%;
          background: radial-gradient(circle, rgba(59, 130, 246, 0.1) 0%, rgba(59, 130, 246, 0) 70%);
          filter: blur(50px);
          pointer-events: none;
        }

        .ambient-glow-2 {
          position: absolute;
          bottom: -100px;
          right: -80px;
          width: 320px;
          height: 320px;
          border-radius: 50%;
          background: radial-gradient(circle, rgba(148, 163, 184, 0.12) 0%, rgba(148, 163, 184, 0) 70%);
          filter: blur(50px);
          pointer-events: none;
        }

        @media (max-width: 980px) {
          .login-split-container {
            grid-template-columns: 1fr;
            max-width: 490px;
          }
          .login-hero-showcase {
            display: none;
          }
          .login-form-panel {
            padding: 2.5rem 2rem;
          }
          .mobile-brand-header {
            display: flex !important;
          }
        }

        @media (min-width: 981px) {
          .mobile-brand-header {
            display: none !important;
          }
        }
      `}</style>

      {/* Background Decorative Ambient Orbs */}
      <div style={{
        position: 'absolute',
        top: '5%',
        left: '10%',
        width: '450px',
        height: '450px',
        borderRadius: '50%',
        background: 'radial-gradient(circle, rgba(59, 130, 246, 0.04) 0%, rgba(59, 130, 246, 0) 70%)',
        filter: 'blur(60px)',
        pointerEvents: 'none'
      }} />
      <div style={{
        position: 'absolute',
        bottom: '5%',
        right: '10%',
        width: '450px',
        height: '450px',
        borderRadius: '50%',
        background: 'radial-gradient(circle, rgba(148, 163, 184, 0.06) 0%, rgba(148, 163, 184, 0) 70%)',
        filter: 'blur(60px)',
        pointerEvents: 'none'
      }} />

      {/* MAIN SPLIT CONTAINER */}
      <div className="login-split-container animate-slide-up">
        
        {/* LEFT COLUMN: HERO SHOWCASE & BRANDING */}
        <div className="login-hero-showcase">
          <div className="ambient-glow-1" />
          <div className="ambient-glow-2" />

          {/* Top Branding */}
          <div style={{ position: 'relative', zIndex: 2 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '1.75rem' }}>
              {settings?.app_logo ? (
                <img
                  src={settings.app_logo}
                  alt="Logo"
                  style={{
                    width: '46px',
                    height: '46px',
                    borderRadius: '14px',
                    objectFit: 'contain',
                    background: 'rgba(255, 255, 255, 0.1)',
                    padding: '4px',
                    border: '1px solid rgba(255, 255, 255, 0.15)'
                  }}
                />
              ) : (
                <div style={{
                  width: '46px',
                  height: '46px',
                  borderRadius: '14px',
                  background: 'linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 8px 20px rgba(59, 130, 246, 0.4)'
                }}>
                  <Store size={24} color="#ffffff" />
                </div>
              )}
              <div>
                <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: '800', letterSpacing: '-0.3px', color: isDark ? '#ffffff' : '#0f172a' }}>
                  {settings?.app_name || 'POS Kasir Pintar'}
                </h2>
                <span style={{ fontSize: '0.78rem', color: isDark ? '#94a3b8' : '#64748b', fontWeight: '500' }}>
                  Multi-Tenant Smart POS Solution
                </span>
              </div>
            </div>

            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '4px 12px',
              borderRadius: '100px',
              background: isDark ? 'rgba(59, 130, 246, 0.15)' : 'rgba(59, 130, 246, 0.1)',
              border: isDark ? '1px solid rgba(59, 130, 246, 0.3)' : '1px solid rgba(59, 130, 246, 0.25)',
              color: isDark ? '#93c5fd' : '#2563eb',
              fontSize: '0.78rem',
              fontWeight: '700',
              marginBottom: '1.25rem'
            }}>
              <Sparkles size={13} />
              Platform Kasir & Keuangan Terpadu
            </div>

            <h1 style={{
              fontSize: '1.85rem',
              fontWeight: '800',
              lineHeight: '1.3',
              margin: '0 0 1rem',
              letterSpacing: '-0.5px',
              color: isDark ? '#ffffff' : '#0f172a'
            }}>
              Kelola Transaksi Toko & Pembukuan Lebih Cepat & Akurat.
            </h1>
            <p style={{
              fontSize: '0.92rem',
              color: isDark ? '#94a3b8' : '#475569',
              lineHeight: '1.6',
              margin: '0 0 2.25rem'
            }}>
              Satu sistem terintegrasi untuk kasir di meja depan, manajemen stok gudang, hingga laporan laba rugi otomatis.
            </p>

            {/* 3 Feature Highlights */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div className="login-feature-card">
                <div style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '10px',
                  background: isDark ? 'rgba(59, 130, 246, 0.2)' : 'rgba(59, 130, 246, 0.12)',
                  color: isDark ? '#60a5fa' : '#2563eb',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}>
                  <Zap size={18} />
                </div>
                <div>
                  <div style={{ fontWeight: '700', fontSize: '0.88rem', color: isDark ? '#ffffff' : '#0f172a', marginBottom: '2px' }}>
                    Kasir Cepat & Struk Instan
                  </div>
                  <div style={{ fontSize: '0.78rem', color: isDark ? '#94a3b8' : '#64748b', lineHeight: '1.4' }}>
                    Scan barcode, multi-pembayaran QRIS & tunai, cetak struk thermal tanpa jeda.
                  </div>
                </div>
              </div>

              <div className="login-feature-card">
                <div style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '10px',
                  background: isDark ? 'rgba(16, 185, 129, 0.2)' : 'rgba(16, 185, 129, 0.12)',
                  color: isDark ? '#34d399' : '#059669',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}>
                  <TrendingUp size={18} />
                </div>
                <div>
                  <div style={{ fontWeight: '700', fontSize: '0.88rem', color: isDark ? '#ffffff' : '#0f172a', marginBottom: '2px' }}>
                    Laba Rugi & Neraca Otomatis
                  </div>
                  <div style={{ fontSize: '0.78rem', color: isDark ? '#94a3b8' : '#64748b', lineHeight: '1.4' }}>
                    Pembukuan akuntansi otomatis terbentuk setiap transaksi berhasil.
                  </div>
                </div>
              </div>

              <div className="login-feature-card">
                <div style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '10px',
                  background: isDark ? 'rgba(168, 85, 247, 0.2)' : 'rgba(168, 85, 247, 0.12)',
                  color: isDark ? '#c084fc' : '#7c3aed',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}>
                  <ShieldCheck size={18} />
                </div>
                <div>
                  <div style={{ fontWeight: '700', fontSize: '0.88rem', color: isDark ? '#ffffff' : '#0f172a', marginBottom: '2px' }}>
                    Multi-Tenant & Data Terproteksi
                  </div>
                  <div style={{ fontSize: '0.78rem', color: isDark ? '#94a3b8' : '#64748b', lineHeight: '1.4' }}>
                    Data antar toko terisolasi mandiri dengan enkripsi dan otorisasi PIN kasir.
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Live Status Pill */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '0.78rem',
            color: isDark ? '#94a3b8' : '#64748b',
            marginTop: '2rem',
            position: 'relative',
            zIndex: 2
          }}>
            <span style={{
              width: '8px',
              height: '8px',
              borderRadius: '50%',
              backgroundColor: '#10b981',
              boxShadow: '0 0 8px #10b981'
            }} />
            <span>Sistem Operasional Normal & Siap Digunakan</span>
          </div>
        </div>

        {/* RIGHT COLUMN: INTERACTIVE LOGIN FORM */}
        <div className="login-form-panel">
          {/* Subtle Ambient Decorative Glows for Form Panel */}
          <div style={{
            position: 'absolute',
            top: '-70px',
            right: '-70px',
            width: '240px',
            height: '240px',
            borderRadius: '50%',
            background: isDark 
              ? 'radial-gradient(circle, rgba(139, 92, 246, 0.25) 0%, transparent 70%)' 
              : 'radial-gradient(circle, rgba(139, 92, 246, 0.22) 0%, transparent 70%)',
            filter: 'blur(35px)',
            pointerEvents: 'none'
          }} />
          <div style={{
            position: 'absolute',
            bottom: '-70px',
            left: '-70px',
            width: '240px',
            height: '240px',
            borderRadius: '50%',
            background: isDark 
              ? 'radial-gradient(circle, rgba(59, 130, 246, 0.25) 0%, transparent 70%)' 
              : 'radial-gradient(circle, rgba(59, 130, 246, 0.2) 0%, transparent 70%)',
            filter: 'blur(35px)',
            pointerEvents: 'none'
          }} />
          
          {/* Mobile-Only Header Brand */}
          <div className="mobile-brand-header" style={{
            flexDirection: 'column',
            alignItems: 'center',
            marginBottom: '1.75rem',
            gap: '8px'
          }}>
            <div style={{
              width: '52px',
              height: '52px',
              borderRadius: '16px',
              background: 'linear-gradient(135deg, var(--accent, #3b82f6) 0%, #8b5cf6 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'white',
              boxShadow: '0 8px 20px rgba(59, 130, 246, 0.3)'
            }}>
              <Store size={26} />
            </div>
            <h2 style={{ margin: 0, textAlign: 'center', fontSize: '1.5rem', color: 'var(--text-main)', fontWeight: '800' }}>
              {settings?.app_name || 'POS Kasir Pintar'}
            </h2>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', textAlign: 'center' }}>
              Masuk untuk mengelola kasir & bisnis toko
            </span>
          </div>

          {/* Top Controls Row: Tab Switcher (Kasir vs Pemilik) + Theme Toggle */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            marginBottom: '1.5rem',
            position: 'relative',
            zIndex: 2
          }}>
            <div style={{
              flex: 1,
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              background: isDark ? 'rgba(15, 23, 42, 0.6)' : 'rgba(241, 245, 249, 0.85)',
              padding: '4px',
              borderRadius: '14px',
              border: isDark ? '1px solid #334155' : '1px solid #e2e8f0',
              boxShadow: isDark ? 'none' : '0 1px 3px rgba(0, 0, 0, 0.03)'
            }}>
              <button
                type="button"
                onClick={() => setLoginMode('cashier')}
                style={{
                  padding: '9px 8px',
                  borderRadius: '10px',
                  border: 'none',
                  background: loginMode === 'cashier' ? (isDark ? 'var(--bg-panel, #1e293b)' : '#ffffff') : 'transparent',
                  color: loginMode === 'cashier' ? 'var(--accent, #3b82f6)' : 'var(--text-muted, #64748b)',
                  fontWeight: loginMode === 'cashier' ? '800' : '600',
                  boxShadow: loginMode === 'cashier' ? '0 2px 8px rgba(0, 0, 0, 0.06)' : 'none',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  fontSize: '0.92rem',
                  transition: 'all 0.2s ease'
                }}
              >
                <KeyRound size={17} />
                Kasir Toko
              </button>

              <button
                type="button"
                onClick={() => setLoginMode('owner')}
                style={{
                  padding: '9px 8px',
                  borderRadius: '10px',
                  border: 'none',
                  background: loginMode === 'owner' ? (isDark ? 'var(--bg-panel, #1e293b)' : '#ffffff') : 'transparent',
                  color: loginMode === 'owner' ? 'var(--accent, #3b82f6)' : 'var(--text-muted, #64748b)',
                  fontWeight: loginMode === 'owner' ? '800' : '600',
                  boxShadow: loginMode === 'owner' ? '0 2px 8px rgba(0, 0, 0, 0.06)' : 'none',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  fontSize: '0.92rem',
                  transition: 'all 0.2s ease'
                }}
              >
                <ShieldCheck size={17} />
                Pemilik Toko
              </button>
            </div>

            {/* Integrated Theme Toggle */}
            <button
              onClick={toggleTheme}
              type="button"
              className="hover-scale"
              style={{
                width: '46px',
                height: '46px',
                borderRadius: '14px',
                background: isDark ? 'rgba(15, 23, 42, 0.6)' : '#ffffff',
                border: isDark ? '1px solid #334155' : '1px solid #e2e8f0',
                color: isDark ? '#f59e0b' : '#64748b',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                transition: 'all 0.2s',
                boxShadow: isDark ? 'none' : '0 1px 3px rgba(0, 0, 0, 0.04)'
              }}
              title={isDark ? 'Beralih ke Mode Terang' : 'Beralih ke Mode Gelap'}
            >
              {isDark ? <Sun size={19} /> : <Moon size={19} />}
            </button>
          </div>

          {/* Form Context Header */}
          <div style={{ marginBottom: '1.5rem', position: 'relative', zIndex: 2 }}>
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '3px 10px',
              borderRadius: '8px',
              background: loginMode === 'cashier' ? 'rgba(59, 130, 246, 0.12)' : 'rgba(139, 92, 246, 0.12)',
              color: loginMode === 'cashier' ? '#2563eb' : '#7c3aed',
              fontSize: '0.78rem',
              fontWeight: '700',
              marginBottom: '8px'
            }}>
              {loginMode === 'cashier' ? <KeyRound size={13} /> : <ShieldCheck size={13} />}
              {loginMode === 'cashier' ? 'AUTENTIKASI KASIR' : 'PORTAL PEMILIK TOKO'}
            </div>
            <h3 style={{
              margin: '0 0 4px',
              fontSize: '1.3rem',
              fontWeight: '800',
              color: 'var(--text-main)'
            }}>
              {loginMode === 'cashier' ? 'Terminal Kasir Toko' : 'Dashboard Pemilik Toko'}
            </h3>
            <p style={{
              margin: 0,
              fontSize: '0.85rem',
              color: 'var(--text-muted)',
              lineHeight: '1.4'
            }}>
              {loginMode === 'cashier' 
                ? 'Masukkan Kode Toko, Username, dan PIN / Password kasir.' 
                : 'Masuk dengan Email / No. HP terdaftar untuk mengelola toko.'}
            </p>
          </div>

          {/* FORM 1: LOGIN KASIR (Kode Toko + Username + PIN/Password) */}
          {loginMode === 'cashier' && (
            <form onSubmit={handleCashierSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
              <div>
                <label style={{ fontWeight: '600', fontSize: '0.85rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '6px' }}>
                  Kode Toko *
                </label>
                <div style={{ position: 'relative' }}>
                  <Building2 size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    required
                    value={storeCode}
                    onChange={e => setStoreCode(e.target.value.toUpperCase())}
                    className="premium-input"
                    placeholder="Contoh: TOKO01 / BERKAH"
                    style={{ ...inputStyle, textTransform: 'uppercase', letterSpacing: '1px', fontWeight: '700' }}
                    disabled={isLoading}
                    autoFocus
                  />
                </div>
              </div>

              <div>
                <label style={{ fontWeight: '600', fontSize: '0.85rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '6px' }}>
                  Username Kasir *
                </label>
                <div style={{ position: 'relative' }}>
                  <User size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={e => setUsername(e.target.value)}
                    className="premium-input"
                    placeholder="Contoh: kasir1 / nama_anda"
                    style={inputStyle}
                    disabled={isLoading}
                  />
                </div>
              </div>

              <div>
                <label style={{ fontWeight: '600', fontSize: '0.85rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '6px' }}>
                  PIN / Password Kasir *
                </label>
                <div style={{ position: 'relative' }}>
                  <Lock size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input
                    type={showPin ? "text" : "password"}
                    required
                    value={cashierPin}
                    onChange={e => setCashierPin(e.target.value)}
                    className="premium-input"
                    placeholder="Masukkan PIN atau kata sandi kasir"
                    style={{ ...inputStyle, paddingRight: '2.8rem' }}
                    disabled={isLoading}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin(!showPin)}
                    tabIndex={-1}
                    style={{
                      position: 'absolute',
                      right: '12px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      color: 'var(--text-muted)',
                      cursor: 'pointer',
                      padding: '4px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}
                    title={showPin ? "Sembunyikan sandi" : "Tampilkan sandi"}
                  >
                    {showPin ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                <div
                  onClick={() => setRememberStoreCode(!rememberStoreCode)}
                  style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', userSelect: 'none', color: 'var(--text-muted)' }}
                >
                  {rememberStoreCode ? <CheckSquare size={18} color="var(--accent)" /> : <Square size={18} />}
                  <span>Ingat Kode Toko</span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCashierPinModalOpen(true)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--accent)',
                    fontSize: '0.82rem',
                    fontWeight: '700',
                    cursor: 'pointer',
                    padding: 0
                  }}
                  className="hover-scale"
                >
                  Lupa PIN / Password?
                </button>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="hover-scale"
                style={{
                  marginTop: '0.5rem',
                  padding: '0.9rem',
                  fontSize: '1rem',
                  backgroundColor: isLoading ? 'var(--text-muted)' : 'var(--accent, #3b82f6)',
                  color: 'white',
                  border: 'none',
                  borderRadius: '14px',
                  fontWeight: '800',
                  cursor: isLoading ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.5rem',
                  boxShadow: 'var(--shadow-accent)',
                  transition: 'all 0.2s'
                }}
              >
                {isLoading ? 'Memverifikasi Kasir...' : 'Masuk ke Terminal Kasir'}
                {!isLoading && <ArrowRight size={18} />}
              </button>
            </form>
          )}

          {/* FORM 2: LOGIN PEMILIK TOKO (Email & Password) */}
          {loginMode === 'owner' && (
            <form onSubmit={handleOwnerSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
              <div>
                <label style={{ fontWeight: '600', fontSize: '0.85rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '6px' }}>
                  Email atau No. Handphone *
                </label>
                <div style={{ position: 'relative' }}>
                  <User size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    required
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    className="premium-input"
                    placeholder="pemilik@email.com atau 08123456789"
                    style={inputStyle}
                    disabled={isLoading}
                    autoFocus
                  />
                </div>
              </div>

              <div>
                <label style={{ fontWeight: '600', fontSize: '0.85rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '6px' }}>
                  Password Akun *
                </label>
                <div style={{ position: 'relative' }}>
                  <Lock size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    className="premium-input"
                    placeholder="••••••••"
                    style={{ ...inputStyle, paddingRight: '2.8rem' }}
                    disabled={isLoading}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    tabIndex={-1}
                    style={{
                      position: 'absolute',
                      right: '12px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      color: 'var(--text-muted)',
                      cursor: 'pointer',
                      padding: '4px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}
                    title={showPassword ? "Sembunyikan Password" : "Tampilkan Password"}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '-0.3rem' }}>
                <button
                  type="button"
                  onClick={() => setIsForgotModalOpen(true)}
                  style={{ background: 'none', border: 'none', color: '#8b5cf6', fontWeight: '700', cursor: 'pointer', fontSize: '0.82rem' }}
                >
                  Lupa Password?
                </button>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="hover-scale"
                style={{
                  marginTop: '0.5rem',
                  padding: '0.9rem',
                  fontSize: '1rem',
                  background: isLoading ? 'var(--text-muted)' : 'linear-gradient(135deg, #8b5cf6 0%, #6366f1 100%)',
                  color: 'white',
                  border: 'none',
                  borderRadius: '14px',
                  fontWeight: '800',
                  cursor: isLoading ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.5rem',
                  boxShadow: '0 8px 20px rgba(139, 92, 246, 0.35)',
                  transition: 'all 0.2s'
                }}
              >
                {isLoading ? 'Memeriksa Kredensial...' : 'Masuk ke Dashboard'}
                {!isLoading && <ArrowRight size={18} />}
              </button>
            </form>
          )}

          {/* Bottom Link: Register Store */}
          <div style={{
            textAlign: 'center',
            marginTop: '2rem',
            paddingTop: '1.5rem',
            borderTop: '1px solid var(--border)',
            fontSize: '0.88rem',
            color: 'var(--text-muted)'
          }}>
            Belum memiliki toko?{' '}
            <Link to="/register-store" style={{ color: 'var(--accent, #3b82f6)', fontWeight: '800', textDecoration: 'none' }}>
              Daftar Toko Baru (Mulai Gratis) →
            </Link>
          </div>

        </div>

      </div>

      {/* Modal Bantuan Lupa PIN Kasir */}
      {isCashierPinModalOpen && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.65)',
          backdropFilter: 'blur(5px)',
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'center',
          paddingTop: 'clamp(2rem, 5vh, 4rem)',
          overflowY: 'auto',
          zIndex: 9999,
          padding: '1rem'
        }}>
          <div className="glass animate-slide-up" style={{
            background: 'var(--bg-panel, #ffffff)',
            borderRadius: '1.5rem',
            width: '100%',
            maxWidth: '440px',
            padding: '2.25rem 2rem',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.3)',
            border: '1px solid var(--border)',
            position: 'relative',
            textAlign: 'center'
          }}>
            <button
              type="button"
              onClick={() => setIsCashierPinModalOpen(false)}
              style={{
                position: 'absolute',
                top: '1.25rem',
                right: '1.25rem',
                background: 'var(--bg-hover)',
                border: 'none',
                borderRadius: '50%',
                width: '32px',
                height: '32px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--text-muted)',
                cursor: 'pointer'
              }}
            >
              <X size={18} />
            </button>

            <div style={{
              width: '56px',
              height: '56px',
              borderRadius: '50%',
              background: 'rgba(234, 179, 8, 0.15)',
              color: '#d97706',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 1rem'
            }}>
              <KeyRound size={28} />
            </div>

            <h3 style={{ margin: '0 0 0.5rem', fontSize: '1.25rem', fontWeight: '800', color: 'var(--text-main)' }}>
              Lupa PIN / Password Kasir?
            </h3>
            
            <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: '1.5', margin: '0 0 1.25rem' }}>
              Demi keamanan operasional toko, akun kasir dikelola dan diatur langsung oleh Pemilik Toko.
            </p>

            <div style={{
              padding: '1.1rem',
              background: 'var(--bg-hover)',
              borderRadius: '12px',
              textAlign: 'left',
              fontSize: '0.85rem',
              color: 'var(--text-main)',
              border: '1px solid var(--border)',
              marginBottom: '1.5rem',
              lineHeight: '1.6'
            }}>
              <div style={{ fontWeight: '700', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--accent)' }}>
                <ShieldCheck size={16} /> Cara Reset PIN / Password Kasir:
              </div>
              <ol style={{ margin: 0, paddingLeft: '1.2rem', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <li>Hubungi <b>Pemilik Toko (Superadmin)</b> Anda.</li>
                <li>Pemilik Toko membuka menu <b>Pengguna & Kasir</b> di Dashboard.</li>
                <li>Pemilik Toko dapat langsung mengganti PIN atau kata sandi kasir Anda dalam hitungan detik.</li>
              </ol>
            </div>

            <button
              type="button"
              onClick={() => setIsCashierPinModalOpen(false)}
              className="hover-scale"
              style={{
                width: '100%',
                padding: '0.85rem',
                borderRadius: '12px',
                background: 'var(--accent, #3b82f6)',
                color: 'white',
                border: 'none',
                fontWeight: '700',
                fontSize: '0.95rem',
                cursor: 'pointer'
              }}
            >
              Mengerti
            </button>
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
