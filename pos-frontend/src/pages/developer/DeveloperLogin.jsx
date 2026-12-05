import React, { useState } from 'react';
import { useAuth } from '../../AuthContext';
import { useNavigate, Link } from 'react-router-dom';
import { Terminal, Lock, User, ArrowRight, ShieldAlert, KeyRound, Eye, EyeOff, Store } from 'lucide-react';
import ForgotPasswordModal from '../../components/ForgotPasswordModal';
import toast from 'react-hot-toast';

const DeveloperLogin = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isForgotModalOpen, setIsForgotModalOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) {
      toast.error('Mohon masukkan Kredensial Developer.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await login({
        email: email.trim(),
        password: password.trim(),
      });

      if (!res.success) {
        toast.error(res.message || 'Kredensial Developer salah.');
        return;
      }

      // Check role
      const user = res.data?.user || res.user;
      const roles = user?.roles || [];
      const isDev = roles.includes('Developer') || user?.role === 'Developer';

      if (!isDev) {
        toast.error('Akses Ditolak: Akun Anda bukan Platform Developer.');
        navigate('/login');
        return;
      }

      toast.success('Autentikasi Developer Berhasil! Mengalihkan...');
      navigate('/superadmin/developer-portal');
    } catch (err) {
      toast.error('Terjadi kesalahan otentikasi portal developer.');
    } finally {
      setIsLoading(false);
    }
  };

  const inputStyle = {
    paddingLeft: '2.5rem',
    width: '100%',
    paddingTop: '0.8rem',
    paddingBottom: '0.8rem',
    borderRadius: '12px',
    background: 'rgba(15, 23, 42, 0.6)',
    color: '#f8fafc',
    border: '1px solid rgba(148, 163, 184, 0.2)'
  };

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'radial-gradient(ellipse at top, #1e1b4b 0%, #090d16 100%)',
      color: '#f8fafc',
      padding: '1.5rem',
      position: 'relative',
      overflow: 'hidden'
    }}>
      {/* Background Grid Pattern */}
      <div style={{
        position: 'absolute',
        inset: 0,
        backgroundImage: 'radial-gradient(rgba(99, 102, 241, 0.15) 1px, transparent 1px)',
        backgroundSize: '32px 32px',
        opacity: 0.6,
        pointerEvents: 'none'
      }} />

      <div className="glass animate-slide-up" style={{
        padding: '2.5rem',
        maxWidth: '460px',
        width: '100%',
        borderRadius: '1.5rem',
        background: 'rgba(15, 23, 42, 0.75)',
        boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5), 0 0 40px rgba(99, 102, 241, 0.15)',
        border: '1px solid rgba(99, 102, 241, 0.3)',
        backdropFilter: 'blur(16px)',
        position: 'relative',
        zIndex: 1
      }}>
        {/* Portal Header */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: '2rem', gap: '10px' }}>
          <div style={{
            width: '60px',
            height: '60px',
            borderRadius: '18px',
            background: 'linear-gradient(135deg, #6366f1 0%, #a855f7 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'white',
            boxShadow: '0 8px 24px rgba(99, 102, 241, 0.4)'
          }}>
            <Terminal size={30} />
          </div>
          <div style={{ textAlign: 'center' }}>
            <h2 style={{ margin: '0 0 4px 0', fontSize: '1.6rem', color: '#ffffff', fontWeight: '800', letterSpacing: '-0.5px' }}>
              Developer Portal
            </h2>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '4px 10px', background: 'rgba(99, 102, 241, 0.15)', border: '1px solid rgba(99, 102, 241, 0.3)', borderRadius: '20px', fontSize: '0.75rem', color: '#a5b4fc', fontWeight: '700' }}>
              <ShieldAlert size={13} />
              MASTER CONSOLE ACCESS
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div>
            <label style={{ fontWeight: '600', fontSize: '0.85rem', color: '#94a3b8', display: 'block', marginBottom: '6px' }}>
              Email / Identifier Developer *
            </label>
            <div style={{ position: 'relative' }}>
              <User size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
              <input
                type="text"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                className="premium-input"
                placeholder="developer@pos.local"
                style={inputStyle}
                disabled={isLoading}
                autoFocus
              />
            </div>
          </div>

          <div>
            <label style={{ fontWeight: '600', fontSize: '0.85rem', color: '#94a3b8', display: 'block', marginBottom: '6px' }}>
              Master Security Key / Password *
            </label>
            <div style={{ position: 'relative' }}>
              <Lock size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={e => setPassword(e.target.value)}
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
                  right: '12px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  color: '#64748b',
                  cursor: 'pointer'
                }}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '-0.4rem' }}>
            <button
              type="button"
              onClick={() => setIsForgotModalOpen(true)}
              style={{ background: 'none', border: 'none', color: '#a5b4fc', fontWeight: '700', cursor: 'pointer', fontSize: '0.82rem' }}
            >
              Lupa Password Developer?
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
              background: isLoading ? '#475569' : 'linear-gradient(135deg, #6366f1 0%, #a855f7 100%)',
              color: 'white',
              border: 'none',
              borderRadius: '12px',
              fontWeight: 'bold',
              cursor: isLoading ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.5rem',
              boxShadow: '0 4px 16px rgba(99, 102, 241, 0.4)',
              transition: 'all 0.2s'
            }}
          >
            {isLoading ? 'Memverifikasi Console Access...' : 'Masuk ke Master Console'}
            {!isLoading && <ArrowRight size={18} />}
          </button>
        </form>

        {/* Back to Public POS Login */}
        <div style={{ textAlign: 'center', marginTop: '2rem', paddingTop: '1.25rem', borderTop: '1px solid rgba(148, 163, 184, 0.1)', fontSize: '0.85rem' }}>
          <Link
            to="/login"
            style={{
              color: '#94a3b8',
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              transition: 'color 0.2s'
            }}
            onMouseEnter={e => e.currentTarget.style.color = '#ffffff'}
            onMouseLeave={e => e.currentTarget.style.color = '#94a3b8'}
          >
            <Store size={15} />
            Kembali ke Login Kasir & Toko
          </Link>
        </div>

        {/* Modal Lupa Password Developer */}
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