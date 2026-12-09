import React, { useState } from 'react';
import { useAuth } from '../../AuthContext';
import { useNavigate, Link } from 'react-router-dom';
import { Terminal, Lock, User, ArrowRight, ShieldAlert, Eye, EyeOff, Store, Loader2 } from 'lucide-react';
import ForgotPasswordModal from '../../components/ForgotPasswordModal';
import toast from 'react-hot-toast';

const DeveloperLogin = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isForgotModalOpen, setIsForgotModalOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const { login, logout } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      toast.error('Mohon masukkan Kredensial Developer.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await login(
        {
          email: email.trim(),
          password,
        },
        { portal: 'developer' }
      );

      if (!res.success) {
        toast.error(res.message || 'Kredensial Developer salah.');
        return;
      }

      const user = res.data?.user || res.user;
      const roles = Array.isArray(user?.roles) ? user.roles : [];
      const isDev =
        user?.role === 'Developer' ||
        roles.some((r) => (typeof r === 'string' ? r : r?.name) === 'Developer');

      if (!isDev) {
        await logout();
        toast.error('Akses Ditolak: Akun Anda bukan Platform Developer.');
        navigate('/login');
        return;
      }

      toast.success('Autentikasi Developer Berhasil! Mengalihkan...');
      navigate('/superadmin/developer-portal');
    } catch {
      toast.error('Terjadi kesalahan otentikasi portal developer.');
    } finally {
      setIsLoading(false);
    }
  };

  const inputStyle = {
    paddingLeft: '2.45rem',
    width: '100%',
    height: '42px',
    borderRadius: '8px',
    background: '#18181b',
    color: '#fafafa',
    border: '1px solid #27272a',
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#09090b',
        backgroundImage: 'radial-gradient(#27272a 1px, transparent 1px)',
        backgroundSize: '24px 24px',
        color: '#fafafa',
        padding: '1.5rem 1rem',
      }}
    >
      <div
        className="animate-slide-up"
        style={{
          padding: '2rem',
          maxWidth: '420px',
          width: '100%',
          borderRadius: '14px',
          background: '#111113',
          boxShadow: '0 20px 42px -12px rgba(0, 0, 0, 0.7)',
          border: '1px solid #27272a',
        }}
      >
        {/* Portal Header */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: '1.75rem', gap: '10px' }}>
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '12px',
              background: '#d97706',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#ffffff',
            }}
          >
            <Terminal size={24} />
          </div>
          <div style={{ textAlign: 'center' }}>
            <h2 style={{ margin: '0 0 6px 0', fontSize: '1.35rem', color: '#fafafa', fontWeight: 700, letterSpacing: '-0.02em' }}>
              Developer Portal
            </h2>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '3px 10px',
                background: 'rgba(217, 119, 6, 0.14)',
                border: '1px solid rgba(217, 119, 6, 0.32)',
                borderRadius: '9999px',
                fontSize: '0.72rem',
                color: '#fbbf24',
                fontWeight: 600,
              }}
            >
              <ShieldAlert size={12} />
              MASTER CONSOLE ACCESS
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div>
            <label style={{ fontWeight: 600, fontSize: '0.82rem', color: '#d4d4d8', display: 'block', marginBottom: '5px' }}>
              Email / Identifier Developer *
            </label>
            <div style={{ position: 'relative' }}>
              <User size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#71717a' }} />
              <input
                type="text"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="premium-input"
                placeholder="developer@pos.local"
                style={inputStyle}
                disabled={isLoading}
                autoFocus
              />
            </div>
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '5px' }}>
              <label style={{ fontWeight: 600, fontSize: '0.82rem', color: '#d4d4d8' }}>
                Master Security Key / Password *
              </label>
              <button
                type="button"
                onClick={() => setIsForgotModalOpen(true)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#fbbf24',
                  fontWeight: 600,
                  cursor: 'pointer',
                  fontSize: '0.78rem',
                  padding: 0,
                }}
              >
                Lupa Password?
              </button>
            </div>
            <div style={{ position: 'relative' }}>
              <Lock size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#71717a' }} />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="premium-input"
                placeholder="••••••••••••"
                style={{ ...inputStyle, paddingRight: '2.5rem' }}
                disabled={isLoading}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                style={{
                  position: 'absolute',
                  right: '10px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  color: '#71717a',
                  cursor: 'pointer',
                  padding: '4px',
                  display: 'flex',
                }}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            style={{
              marginTop: '4px',
              height: '44px',
              fontSize: '0.9rem',
              background: isLoading ? '#3f3f46' : '#d97706',
              color: '#ffffff',
              border: 'none',
              borderRadius: '8px',
              fontWeight: 600,
              cursor: isLoading ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.5rem',
              transition: 'background-color 150ms ease',
            }}
          >
            {isLoading ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                <span>Memverifikasi Console Access...</span>
              </>
            ) : (
              <>
                <span>Masuk ke Master Console</span>
                <ArrowRight size={16} />
              </>
            )}
          </button>
        </form>

        {/* Back to Public POS Login */}
        <div
          style={{
            textAlign: 'center',
            marginTop: '1.5rem',
            paddingTop: '1.15rem',
            borderTop: '1px solid #27272a',
            fontSize: '0.82rem',
          }}
        >
          <Link
            to="/login"
            style={{
              color: '#a1a1aa',
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <Store size={14} />
            <span>Kembali ke Login Kasir & Toko</span>
          </Link>
        </div>

        <ForgotPasswordModal
          isOpen={isForgotModalOpen}
          onClose={() => setIsForgotModalOpen(false)}
          initialIdentifier={email || 'developer@pos.local'}
        />
      </div>
    </div>
  );
};

export default DeveloperLogin;
