import React, { useState, useEffect } from 'react';
import { X, Mail, Phone, Lock, Eye, EyeOff, KeyRound, CheckCircle2, ArrowRight, ShieldCheck, RefreshCw, AlertCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api';

const ForgotPasswordModal = ({ isOpen, onClose, initialIdentifier = '', initialStoreCode = '' }) => {
  // Steps: 1 = Input Contact, 2 = Verify OTP, 3 = New Password, 4 = Success
  const [step, setStep] = useState(1);
  const [identifier, setIdentifier] = useState(initialIdentifier);
  const [targetDisplay, setTargetDisplay] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [debugOtp, setDebugOtp] = useState(null);
  
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  
  const [isLoading, setIsLoading] = useState(false);
  const [resendCountdown, setResendCountdown] = useState(0);

  useEffect(() => {
    if (isOpen) {
      setStep(1);
      setIdentifier(initialIdentifier);
      setTargetDisplay('');
      setResetToken('');
      setUserEmail('');
      setOtp('');
      setNewPassword('');
      setConfirmPassword('');
      setShowNewPassword(false);
      setShowConfirmPassword(false);
      setDebugOtp(null);
      setResendCountdown(0);
    }
  }, [isOpen, initialIdentifier]);

  const handleBackToStep1 = () => {
    setStep(1);
    setResetToken('');
    setUserEmail('');
    setTargetDisplay('');
    setOtp('');
    setDebugOtp(null);
    setResendCountdown(0);
  };

  // Countdown timer for OTP resend
  useEffect(() => {
    let timer;
    if (resendCountdown > 0) {
      timer = setTimeout(() => setResendCountdown(resendCountdown - 1), 1000);
    }
    return () => clearTimeout(timer);
  }, [resendCountdown]);

  if (!isOpen) return null;

  // Step 1: Send OTP
  const handleSendOtp = async (e) => {
    if (e) e.preventDefault();
    if (isLoading) return;
    if (!identifier.trim()) {
      toast.error('Mohon masukkan Email atau No. Handphone.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await api.post('/auth/forgot-password', {
        identifier: identifier.trim()
      });

      const data = res.data || {};
      if (!data.reset_token) {
        toast.error(data.message || 'Gagal memulai sesi verifikasi OTP. Silakan coba lagi.');
        return;
      }
      setResetToken(data.reset_token);
      setUserEmail(data.email || '');
      setTargetDisplay(data.target || identifier);
      setOtp('');
      setDebugOtp(data.debug_otp || null);
      setResendCountdown(60);
      setStep(2);
      toast.success(data.message || 'Kode OTP berhasil diterbitkan!');
    } catch (err) {
      const msg = err.response?.data?.message || 'Email atau No. Handphone tidak ditemukan.';
      toast.error(msg);
    } finally {
      setIsLoading(false);
    }
  };

  // Step 2: Verify OTP
  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    if (isLoading) return;
    if (!otp.trim() || otp.trim().length !== 6) {
      toast.error('Mohon masukkan 6 digit kode OTP yang valid.');
      return;
    }

    setIsLoading(true);
    try {
      await api.post('/auth/verify-reset-otp', {
        reset_token: resetToken,
        otp: otp.trim()
      });
      setStep(3);
      toast.success('Kode OTP berhasil diverifikasi!');
    } catch (err) {
      const msg = err.response?.data?.message || 'Kode OTP salah atau telah kadaluarsa.';
      toast.error(msg);
    } finally {
      setIsLoading(false);
    }
  };

  // Step 3: Submit New Password
  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (isLoading) return;
    if (newPassword.length < 8) {
      toast.error('Password baru minimal 8 karakter.');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('Konfirmasi password tidak cocok.');
      return;
    }

    setIsLoading(true);
    try {
      await api.post('/auth/reset-password', {
        reset_token: resetToken,
        otp: otp.trim(),
        password: newPassword,
        password_confirmation: confirmPassword
      });
      setStep(4);
      toast.success('Password berhasil diperbarui!');
    } catch (err) {
      const msg = err.response?.data?.message || 'Gagal mereset password.';
      toast.error(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const inputStyle = {
    paddingLeft: '2.5rem',
    width: '100%',
    paddingTop: '0.75rem',
    paddingBottom: '0.75rem',
    borderRadius: '12px'
  };

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      zIndex: 1050,
      display: 'flex',
      alignItems: 'flex-start',
      justifyContent: 'center',
      padding: '1.5rem',
      paddingTop: 'clamp(2rem, 5vh, 4rem)',
      overflowY: 'auto',
      backgroundColor: 'rgba(15, 23, 42, 0.6)',
      backdropFilter: 'blur(8px)'
    }}>
      <div className="glass animate-slide-up" style={{
        background: 'var(--bg-panel, #ffffff)',
        borderRadius: '1.25rem',
        width: '100%',
        maxWidth: '460px',
        padding: '2rem',
        boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
        border: '1px solid var(--border)',
        position: 'relative'
      }}>
        {/* Close Button */}
        <button
          type="button"
          disabled={isLoading}
          onClick={() => !isLoading && onClose()}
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
            cursor: isLoading ? 'not-allowed' : 'pointer',
            opacity: isLoading ? 0.5 : 1,
            transition: 'all 0.2s'
          }}
        >
          <X size={18} />
        </button>

        {/* STEP 1: Input Contact */}
        {step === 1 && (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '1.25rem' }}>
              <div style={{ width: '42px', height: '42px', borderRadius: '12px', background: 'rgba(59, 130, 246, 0.1)', color: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <KeyRound size={22} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: '800', color: 'var(--text-main)' }}>
                  Lupa Sandi Akun
                </h3>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  Pemulihan akses akun Pemilik Toko / Developer via OTP
                </span>
              </div>
            </div>

            <form onSubmit={handleSendOtp} style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '600', marginBottom: '6px', color: 'var(--text-secondary)' }}>
                  Email atau No. Handphone Terdaftar *
                </label>
                <div style={{ position: 'relative' }}>
                  <Mail size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    className="premium-input"
                    placeholder="Contoh: pemilik@email.com atau 08123456789"
                    style={inputStyle}
                    disabled={isLoading}
                    autoFocus
                  />
                </div>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>
                  Pastikan Email atau No. HP sesuai dengan data yang didaftarkan saat registrasi toko.
                </span>
              </div>

              {/* Info OTP Pemilik */}
              <div style={{ padding: '10px 12px', background: 'var(--bg-hover)', borderRadius: '10px', fontSize: '0.8rem', color: 'var(--text-muted)', border: '1px solid var(--border)', lineHeight: '1.4' }}>
                💡 <b>Informasi:</b> Kode OTP verifikasi 6-digit akan dikirimkan ke Email atau WhatsApp terdaftar pemilik toko.
              </div>

              <button
                type="submit"
                disabled={isLoading}
                style={{
                  padding: '0.8rem',
                  borderRadius: '12px',
                  background: 'var(--accent, #3b82f6)',
                  color: 'white',
                  border: 'none',
                  fontWeight: '700',
                  fontSize: '0.95rem',
                  cursor: isLoading ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  boxShadow: '0 4px 12px rgba(59, 130, 246, 0.3)',
                  transition: 'all 0.2s'
                }}
              >
                {isLoading ? 'Memverifikasi Kontak...' : 'Kirim Kode Verifikasi OTP'}
                {!isLoading && <ArrowRight size={18} />}
              </button>
            </form>
          </div>
        )}

        {/* STEP 2: Verify OTP */}
        {step === 2 && (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '1.25rem' }}>
              <div style={{ width: '42px', height: '42px', borderRadius: '12px', background: 'rgba(168, 85, 247, 0.1)', color: '#a855f7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <ShieldCheck size={22} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: '800', color: 'var(--text-main)' }}>
                  Masukkan Kode OTP
                </h3>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  Kode telah dikirimkan ke <b>{targetDisplay}</b>
                </span>
              </div>
            </div>

            <form onSubmit={handleVerifyOtp} style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '600', marginBottom: '6px', color: 'var(--text-secondary)' }}>
                  6-Digit Kode Verifikasi *
                </label>
                <input
                  type="text"
                  maxLength={6}
                  required
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                  className="premium-input"
                  placeholder="123456"
                  style={{
                    textAlign: 'center',
                    fontSize: '1.6rem',
                    letterSpacing: '8px',
                    fontWeight: '800',
                    padding: '0.6rem',
                    borderRadius: '12px'
                  }}
                  disabled={isLoading}
                  autoFocus
                />
              </div>

              {/* Demo Badge */}
              {debugOtp && (
                <div style={{ padding: '8px 12px', background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.3)', borderRadius: '10px', fontSize: '0.82rem', color: '#059669', textAlign: 'center' }}>
                  🔑 <b>Kode OTP Verifikasi:</b> <span style={{ fontFamily: 'monospace', fontWeight: 'bold', fontSize: '1rem', letterSpacing: '2px' }}>{debugOtp}</span>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.82rem' }}>
                <span style={{ color: 'var(--text-muted)' }}>Belum menerima kode?</span>
                <button
                  type="button"
                  onClick={handleSendOtp}
                  disabled={resendCountdown > 0 || isLoading}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: resendCountdown > 0 ? 'var(--text-muted)' : 'var(--accent)',
                    fontWeight: '700',
                    cursor: resendCountdown > 0 ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px'
                  }}
                >
                  <RefreshCw size={13} className={isLoading ? 'animate-spin' : ''} />
                  {resendCountdown > 0 ? `Kirim Ulang (${resendCountdown}s)` : 'Kirim Ulang OTP'}
                </button>
              </div>

              <div style={{ display: 'flex', gap: '10px' }}>
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => !isLoading && handleBackToStep1()}
                  style={{
                    flex: 1,
                    padding: '0.8rem',
                    borderRadius: '12px',
                    border: '1px solid var(--border)',
                    background: 'transparent',
                    color: 'var(--text-main)',
                    fontWeight: '600',
                    cursor: isLoading ? 'not-allowed' : 'pointer',
                    opacity: isLoading ? 0.6 : 1
                  }}
                >
                  Ganti Kontak
                </button>
                <button
                  type="submit"
                  disabled={isLoading || otp.length < 6}
                  style={{
                    flex: 2,
                    padding: '0.8rem',
                    borderRadius: '12px',
                    background: 'var(--accent, #3b82f6)',
                    color: 'white',
                    border: 'none',
                    fontWeight: '700',
                    fontSize: '0.95rem',
                    cursor: (isLoading || otp.length < 6) ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    boxShadow: '0 4px 12px rgba(59, 130, 246, 0.3)'
                  }}
                >
                  {isLoading ? 'Memverifikasi...' : 'Verifikasi OTP'}
                  {!isLoading && <ArrowRight size={18} />}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* STEP 3: Create New Password */}
        {step === 3 && (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '1.25rem' }}>
              <div style={{ width: '42px', height: '42px', borderRadius: '12px', background: 'rgba(16, 185, 129, 0.1)', color: '#10b981', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Lock size={22} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: '800', color: 'var(--text-main)' }}>
                  Buat Password Baru
                </h3>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  Masukkan kata sandi baru untuk akun Anda
                </span>
              </div>
            </div>

            <form onSubmit={handleResetPassword} style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '600', marginBottom: '6px', color: 'var(--text-secondary)' }}>
                  Password Baru *
                </label>
                <div style={{ position: 'relative' }}>
                  <Lock size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input
                    type={showNewPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="premium-input"
                    placeholder="Minimal 8 karakter"
                    style={{ ...inputStyle, paddingRight: '2.5rem' }}
                    disabled={isLoading}
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                    style={{
                      position: 'absolute',
                      right: '12px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      color: 'var(--text-muted)',
                      cursor: 'pointer'
                    }}
                  >
                    {showNewPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '600', marginBottom: '6px', color: 'var(--text-secondary)' }}>
                  Konfirmasi Password Baru *
                </label>
                <div style={{ position: 'relative' }}>
                  <Lock size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="premium-input"
                    placeholder="Ulangi password baru"
                    style={{ ...inputStyle, paddingRight: '2.5rem' }}
                    disabled={isLoading}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    style={{
                      position: 'absolute',
                      right: '12px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      color: 'var(--text-muted)',
                      cursor: 'pointer'
                    }}
                  >
                    {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                style={{
                  marginTop: '0.5rem',
                  padding: '0.8rem',
                  borderRadius: '12px',
                  background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                  color: 'white',
                  border: 'none',
                  fontWeight: '700',
                  fontSize: '0.95rem',
                  cursor: isLoading ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  boxShadow: '0 4px 12px rgba(16, 185, 129, 0.3)'
                }}
              >
                {isLoading ? 'Menyimpan Password...' : 'Simpan & Perbarui Password'}
                {!isLoading && <ArrowRight size={18} />}
              </button>
            </form>
          </div>
        )}

        {/* STEP 4: Success */}
        {step === 4 && (
          <div style={{ textAlign: 'center', padding: '1rem 0' }}>
            <div style={{ width: '64px', height: '64px', borderRadius: '50%', background: 'rgba(16, 185, 129, 0.12)', color: '#10b981', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 1.25rem' }}>
              <CheckCircle2 size={36} />
            </div>

            <h3 style={{ margin: '0 0 0.5rem', fontSize: '1.4rem', fontWeight: '800', color: 'var(--text-main)' }}>
              Password Berhasil Diperbarui!
            </h3>
            <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', margin: '0 0 1.75rem', lineHeight: '1.5' }}>
              Kata sandi akun Anda telah sukses diperbarui. Silakan login kembali dengan kata sandi baru.
            </p>

            <button
              type="button"
              onClick={onClose}
              style={{
                width: '100%',
                padding: '0.85rem',
                borderRadius: '12px',
                background: 'var(--accent, #3b82f6)',
                color: 'white',
                border: 'none',
                fontWeight: '700',
                fontSize: '1rem',
                cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(59, 130, 246, 0.3)'
              }}
            >
              Masuk ke Akun Sekarang
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default ForgotPasswordModal;