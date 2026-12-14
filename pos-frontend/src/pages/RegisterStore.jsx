import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { 
  Store, Building2, User, Mail, Lock, Phone, CreditCard, ArrowRight, 
  CheckCircle2, Loader2, ShieldCheck, ArrowLeft, RotateCcw, MessageSquare, Sparkles,
  MapPin, HelpCircle, Eye, EyeOff, Sun, Moon
} from 'lucide-react';
import { useTheme } from '../ThemeContext';
import AccentPicker from '../components/AccentPicker';
import CustomSelect from '../components/CustomSelect';
import toast from 'react-hot-toast';
import api from '../api';

const RegisterStore = () => {
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';
  // Multi-step: 1 = Info Toko & Akun (Wajib), 2 = Rekening & Alamat (Opsional), 3 = Verifikasi OTP
  const [currentStep, setCurrentStep] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [verificationMethod, setVerificationMethod] = useState('whatsapp'); // 'whatsapp' | 'email'
  
  const [formData, setFormData] = useState({
    store_name: '',
    store_address: '',
    owner_name: '',
    email: '',
    password: '',
    phone: '',
    payout_bank_name: '',
    payout_account_number: '',
    payout_account_holder: '',
  });

  // Password Visibility & Confirmation
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // OTP State
  const [registrationKey, setRegistrationKey] = useState('');
  const [maskedTarget, setMaskedTarget] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [debugOtp, setDebugOtp] = useState(null);
  const [cooldown, setCooldown] = useState(0);
  const [isSubmittingOtp, setIsSubmittingOtp] = useState(false);
  const [isResending, setIsResending] = useState(false);

  // Timer cooldown effect
  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setTimeout(() => {
      setCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  // Validasi Step 1 (Wajib - Cek Ketersediaan Email & HP di Backend)
  const handleValidateStep1 = async (e) => {
    e.preventDefault();
    if (isLoading) return;
    if (!formData.store_name.trim()) return toast.error('Nama toko wajib diisi');
    if (!formData.owner_name.trim()) return toast.error('Nama pemilik wajib diisi');
    const normalizedPhone = formData.phone.trim().replace(/^\+/, '');
    if (!normalizedPhone || !/^\d{10,15}$/.test(normalizedPhone)) {
      return toast.error('Nomor HP / WhatsApp harus berupa angka 10–15 digit (boleh diawali +)');
    }
    const trimmedEmail = formData.email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      return toast.error('Email login tidak valid');
    }
    if (!formData.password || formData.password.length < 8) {
      return toast.error('Password akun pemilik toko minimal 8 karakter');
    }
    if (formData.password !== confirmPassword) {
      return toast.error('Konfirmasi password tidak cocok dengan password');
    }
    
    setIsLoading(true);
    try {
      await api.post('/register-store/check-availability', {
        email: formData.email.trim(),
        phone: formData.phone.trim()
      });
      // Email & No HP aman (belum pernah terdaftar), pindah ke Step 2
      setCurrentStep(2);
    } catch (error) {
      const errorMsg = error.response?.data?.message || 
        error.response?.data?.errors?.email?.[0] || 
        error.response?.data?.errors?.phone?.[0] || 
        'Email atau nomor WhatsApp ini sudah terdaftar.';
      toast.error(errorMsg);
    } finally {
      setIsLoading(false);
    }
  };

  // Kirim data registrasi ke Backend & Request OTP (Dari Step 2)
  const handleProceedToOtp = async (skipOptional = false) => {
    if (isLoading) return;

    if (!skipOptional) {
      const bankName = (formData.payout_bank_name || '').trim();
      const bankNum = (formData.payout_account_number || '').trim();
      const bankHolder = (formData.payout_account_holder || '').trim();
      const address = (formData.store_address || '').trim();

      // Ensure user fills something if they click the primary button
      if (!bankName && !bankNum && !bankHolder && !address) {
        return toast.error('Silakan isi data terlebih dahulu, atau klik "Lewati Langkah Ini" jika belum siap.');
      }

      // Validasi kelengkapan jika user mengisi salah satu data bank
      const hasAnyBankField = Boolean(bankName || bankNum || bankHolder);
      if (hasAnyBankField && (!bankName || !bankNum || !bankHolder)) {
        return toast.error('Lengkapi Nama Bank, Nomor Rekening, dan Nama di Rekening, atau kosongkan ketiganya.');
      }
      if (bankNum && !/^[0-9]+$/.test(bankNum)) {
        return toast.error('Nomor rekening hanya boleh berupa angka (tanpa huruf/spasi).');
      }
      if (bankNum && bankNum.length < 5) {
        return toast.error('Nomor rekening minimal 5 digit.');
      }
    }

    setIsLoading(true);

    const payload = {
      ...formData,
      store_address: skipOptional ? '' : formData.store_address,
      payout_bank_name: skipOptional ? '' : formData.payout_bank_name,
      payout_account_number: skipOptional ? '' : formData.payout_account_number,
      payout_account_holder: skipOptional ? '' : formData.payout_account_holder,
      verification_method: verificationMethod
    };

    try {
      const res = await api.post('/register-store/request-otp', payload);
      setRegistrationKey(res.data.registration_key);
      setMaskedTarget(res.data.target);
      setDebugOtp(res.data.debug_otp || null);
      setCooldown(res.data.resend_cooldown_seconds || 60);
      setOtpCode('');

      toast.success(res.data.message || 'Kode verifikasi telah dikirim');
      setCurrentStep(3); // Pindah ke Step 3 (OTP)
    } catch (error) {
      const errorMsg = error.response?.data?.message || 
        error.response?.data?.errors?.email?.[0] || 
        error.response?.data?.errors?.phone?.[0] || 
        'Gagal mendaftarkan toko. Silakan periksa kembali data Anda.';
      toast.error(errorMsg);

      // Jika error terkait email atau no hp sudah terdaftar, kembali ke Step 1
      if (error.response?.data?.errors?.email || error.response?.data?.errors?.phone) {
        setCurrentStep(1);
      }
    } finally {
      setIsLoading(false);
    }
  };

  // Handle Resend OTP (Bisa ganti channel WhatsApp <-> Email)
  const handleResendOtp = async (newMethod = null) => {
    if (cooldown > 0 || isResending || isSubmittingOtp) return;

    const targetMethod = newMethod || verificationMethod;
    setIsResending(true);

    try {
      const res = await api.post('/register-store/resend-otp', {
        registration_key: registrationKey,
        method: targetMethod
      });

      if (newMethod) {
        setVerificationMethod(newMethod);
      }
      setMaskedTarget(res.data.target);
      setDebugOtp(res.data.debug_otp || null);
      setCooldown(res.data.resend_cooldown_seconds || 60);
      setOtpCode('');

      toast.success(res.data.message || 'Kode baru berhasil dikirim');
    } catch (error) {
      const msg = error.response?.data?.message || 'Gagal mengirim ulang kode OTP';
      toast.error(msg);
    } finally {
      setIsResending(false);
    }
  };

  // Handle Verify OTP (Step 3)
  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    if (isSubmittingOtp) return;

    if (!otpCode || otpCode.length !== 6) {
      return toast.error('Masukkan 6-digit kode verifikasi');
    }

    setIsSubmittingOtp(true);

    try {
      const res = await api.post('/register-store/verify-otp', {
        registration_key: registrationKey,
        otp: otpCode.trim()
      });

      if (res.data.access_token) {
        localStorage.setItem('token', res.data.access_token);
        if (res.data.expires_at) {
          localStorage.setItem('token_expires_at', res.data.expires_at);
        } else {
          localStorage.removeItem('token_expires_at');
        }
        toast.success(res.data.message || 'Verifikasi Berhasil! Selamat datang di POS.');
        window.location.href = '/superadmin/dashboard';
      }
    } catch (error) {
      const msg = error.response?.data?.errors?.otp?.[0] || 
        error.response?.data?.message || 
        'Kode verifikasi salah atau sudah kadaluarsa';
      toast.error(msg);
    } finally {
      setIsSubmittingOtp(false);
    }
  };

  const inputStyle = {
    paddingLeft: '2.45rem',
    width: '100%',
    borderRadius: '8px',
    height: '42px',
    fontSize: '0.875rem',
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
        padding: '2rem 1rem',
      }}
    >
      <div
        className="animate-slide-up"
        style={{
          padding: '2rem',
          maxWidth: '540px',
          width: '100%',
          borderRadius: '14px',
          background: 'var(--bg-panel)',
          boxShadow: 'var(--shadow-lg)',
          border: '1px solid var(--border)',
        }}
      >
        <div>
          {/* Top Row: Back to Login link & Theme Toggle */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
            <Link to="/login" style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '13px',
              fontWeight: '600',
              color: 'var(--text-muted)',
              textDecoration: 'none',
              padding: '6px 12px',
              borderRadius: '10px',
              background: isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(255, 255, 255, 0.85)',
              border: isDark ? '1px solid rgba(255, 255, 255, 0.1)' : '1px solid #e2e8f0',
              boxShadow: isDark ? 'none' : '0 1px 3px rgba(0, 0, 0, 0.03)',
              transition: 'all 0.2s'
            }}>
              <ArrowLeft size={15} />
              <span>Masuk Toko</span>
            </Link>

            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <AccentPicker />
              <button
                type="button"
                onClick={toggleTheme}
                title={isDark ? 'Ganti ke Mode Terang' : 'Ganti ke Mode Gelap'}
                className="btn-icon"
              >
                {isDark ? <Sun size={16} /> : <Moon size={16} />}
              </button>
            </div>
          </div>

          {/* Header Brand */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: '1.25rem', gap: '6px' }}>
            <div style={{
              width: '46px',
              height: '46px',
              borderRadius: '12px',
              background: 'var(--accent)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--accent-foreground)',
            }}>
              <Store size={24} />
            </div>
            <h2 style={{ margin: 0, textAlign: 'center', fontSize: '1.4rem', color: 'var(--text-main)', fontWeight: 700, letterSpacing: '-0.02em' }}>
              Daftar Toko Baru
            </h2>
            <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)', textAlign: 'center' }}>
              Buka toko Anda dalam hitungan menit & mulai berjualan
            </span>
          </div>

          {/* Step Indicator (1 - 2 - 3) */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
            marginBottom: '1.5rem',
            padding: '10px 14px',
            backgroundColor: 'var(--bg-subtle)',
            borderRadius: '10px',
            border: '1px solid var(--border)',
          }}>
            {/* Step 1 Pill */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <div style={{
                width: '24px',
                height: '24px',
                borderRadius: '50%',
                backgroundColor: currentStep === 1 ? 'var(--accent, #3b82f6)' : (currentStep > 1 ? '#10b981' : (isDark ? '#334155' : '#e2e8f0')),
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '11px',
                fontWeight: '700'
              }}>
                {currentStep > 1 ? <CheckCircle2 size={14} /> : '1'}
              </div>
              <span style={{
                fontSize: '12px',
                fontWeight: currentStep === 1 ? '700' : '500',
                color: currentStep === 1 ? 'var(--text-main)' : 'var(--text-muted)'
              }}>
                Info Wajib
              </span>
            </div>

            <div style={{ width: '20px', height: '2px', backgroundColor: currentStep > 1 ? '#10b981' : (isDark ? '#334155' : '#e2e8f0') }} />

            {/* Step 2 Pill */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <div style={{
                width: '24px',
                height: '24px',
                borderRadius: '50%',
                backgroundColor: currentStep === 2 ? 'var(--accent, #3b82f6)' : (currentStep > 2 ? '#10b981' : (isDark ? '#334155' : '#e2e8f0')),
                color: currentStep >= 2 ? '#ffffff' : 'var(--text-muted)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '11px',
                fontWeight: '700'
              }}>
                {currentStep > 2 ? <CheckCircle2 size={14} /> : '2'}
              </div>
              <span style={{
                fontSize: '12px',
                fontWeight: currentStep === 2 ? '700' : '500',
                color: currentStep === 2 ? 'var(--text-main)' : 'var(--text-muted)'
              }}>
                Opsional
              </span>
            </div>

            <div style={{ width: '20px', height: '2px', backgroundColor: currentStep > 2 ? '#10b981' : (isDark ? '#334155' : '#e2e8f0') }} />

            {/* Step 3 Pill */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <div style={{
                width: '24px',
                height: '24px',
                borderRadius: '50%',
                backgroundColor: currentStep === 3 ? '#10b981' : (isDark ? '#334155' : '#e2e8f0'),
                color: currentStep === 3 ? '#ffffff' : 'var(--text-muted)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '11px',
                fontWeight: '700'
              }}>
                3
              </div>
              <span style={{
                fontSize: '12px',
                fontWeight: currentStep === 3 ? '700' : '500',
                color: currentStep === 3 ? 'var(--text-main)' : 'var(--text-muted)'
              }}>
                Verifikasi
              </span>
            </div>
          </div>

        {/* STEP 1: Data Wajib (Toko & Akun Pemilik) */}
        {currentStep === 1 && (
          <form onSubmit={handleValidateStep1} className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
            <div style={{ fontWeight: '700', fontSize: '0.88rem', color: 'var(--accent)', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Building2 size={17} />
              Identitas Toko & Akun Pemilik (Wajib)
            </div>

            <div>
              <label style={{ fontWeight: '600', fontSize: '0.82rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>
                Nama Toko / Bisnis *
              </label>
              <div style={{ position: 'relative' }}>
                <Store size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  required
                  maxLength={100}
                  disabled={isLoading}
                  value={formData.store_name}
                  onChange={e => setFormData({ ...formData, store_name: e.target.value })}
                  className="premium-input"
                  placeholder="Contoh: Kopi Kenangan / Toko Berkah"
                  style={inputStyle}
                />
              </div>
            </div>

            {/* Pilihan Metode Verifikasi OTP */}
            <div>
              <label style={{ fontWeight: '600', fontSize: '0.82rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '6px' }}>
                Kirim Kode Verifikasi OTP Melalui *
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setVerificationMethod('whatsapp')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    padding: '11px 14px',
                    borderRadius: '12px',
                    border: verificationMethod === 'whatsapp' ? '2px solid #22c55e' : (isDark ? '1px solid #334155' : '1px solid #e2e8f0'),
                    backgroundColor: verificationMethod === 'whatsapp' 
                      ? (isDark ? 'rgba(34, 197, 94, 0.15)' : 'rgba(34, 197, 94, 0.08)') 
                      : (isDark ? 'rgba(15, 23, 42, 0.5)' : '#ffffff'),
                    color: verificationMethod === 'whatsapp' ? '#16a34a' : 'var(--text-muted)',
                    fontWeight: '700',
                    fontSize: '13px',
                    cursor: 'pointer',
                    boxShadow: isDark ? 'none' : '0 1px 3px rgba(0, 0, 0, 0.03)',
                    transition: 'all 0.2s'
                  }}
                >
                  <MessageSquare size={16} />
                  <span>WhatsApp OTP</span>
                </button>
                <button
                  type="button"
                  onClick={() => setVerificationMethod('email')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    padding: '11px 14px',
                    borderRadius: '12px',
                    border: verificationMethod === 'email' ? '2px solid #3b82f6' : (isDark ? '1px solid #334155' : '1px solid #e2e8f0'),
                    backgroundColor: verificationMethod === 'email' 
                      ? (isDark ? 'rgba(59, 130, 246, 0.15)' : 'rgba(59, 130, 246, 0.08)') 
                      : (isDark ? 'rgba(15, 23, 42, 0.5)' : '#ffffff'),
                    color: verificationMethod === 'email' ? '#2563eb' : 'var(--text-muted)',
                    fontWeight: '700',
                    fontSize: '13px',
                    cursor: 'pointer',
                    boxShadow: isDark ? 'none' : '0 1px 3px rgba(0, 0, 0, 0.03)',
                    transition: 'all 0.2s'
                  }}
                >
                  <Mail size={16} />
                  <span>Email OTP</span>
                </button>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <div>
                <label style={{ fontWeight: '600', fontSize: '0.82rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>
                  Nama Pemilik *
                </label>
                <div style={{ position: 'relative' }}>
                  <User size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    required
                    maxLength={100}
                    disabled={isLoading}
                    value={formData.owner_name}
                    onChange={e => setFormData({ ...formData, owner_name: e.target.value })}
                    className="premium-input"
                    placeholder="Budi Santoso"
                    style={inputStyle}
                  />
                </div>
              </div>

              <div>
                <label style={{ fontWeight: '600', fontSize: '0.82rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>
                  Nomor WhatsApp / HP *
                </label>
                <div style={{ position: 'relative' }}>
                  <Phone size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input
                    type="tel"
                    required
                    maxLength={25}
                    disabled={isLoading}
                    value={formData.phone}
                    onChange={e => setFormData({ ...formData, phone: e.target.value })}
                    className="premium-input"
                    placeholder="08123456789"
                    style={inputStyle}
                  />
                </div>
              </div>
            </div>

            <div>
              <label style={{ fontWeight: '600', fontSize: '0.82rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>
                Email Login *
              </label>
              <div style={{ position: 'relative' }}>
                <Mail size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                <input
                  type="email"
                  required
                  maxLength={255}
                  disabled={isLoading}
                  value={formData.email}
                  onChange={e => setFormData({ ...formData, email: e.target.value })}
                  className="premium-input"
                  placeholder="pemilik@email.com"
                  style={inputStyle}
                />
              </div>
            </div>

            {/* Password & Confirm Password (Side-by-Side dengan Toggle Mata) */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <div>
                <label style={{ fontWeight: '600', fontSize: '0.82rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>
                  Password Akun *
                </label>
                <div style={{ position: 'relative' }}>
                  <Lock size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    maxLength={128}
                    disabled={isLoading}
                    value={formData.password}
                    onChange={e => setFormData({ ...formData, password: e.target.value })}
                    className="premium-input"
                    placeholder="Min. 8 karakter"
                    style={{ ...inputStyle, paddingRight: '2.6rem' }}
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
                      color: 'var(--text-muted)',
                      cursor: 'pointer',
                      padding: '4px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}
                    tabIndex={-1}
                    aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <div>
                <label style={{ fontWeight: '600', fontSize: '0.82rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>
                  Konfirmasi Password *
                </label>
                <div style={{ position: 'relative' }}>
                  <Lock size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    maxLength={128}
                    disabled={isLoading}
                    value={confirmPassword}
                    onChange={e => setConfirmPassword(e.target.value)}
                    className="premium-input"
                    placeholder="Ulangi password"
                    style={{ 
                      ...inputStyle, 
                      paddingRight: '2.6rem', 
                      borderColor: confirmPassword && formData.password !== confirmPassword ? '#ef4444' : (isDark ? '#334155' : '#e2e8f0')
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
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
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}
                    tabIndex={-1}
                    aria-label={showConfirmPassword ? 'Sembunyikan password' : 'Lihat password'}
                  >
                    {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                {confirmPassword && formData.password !== confirmPassword && (
                  <span style={{ fontSize: '11px', color: '#ef4444', display: 'block', marginTop: '3px' }}>
                    Password tidak cocok
                  </span>
                )}
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              style={{
                background: '#3b82f6',
                color: 'white',
                border: 'none',
                padding: '0.85rem',
                borderRadius: '12px',
                fontWeight: '800',
                fontSize: '0.98rem',
                cursor: isLoading ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem',
                marginTop: '0.5rem',
                boxShadow: '0 4px 14px rgba(59, 130, 246, 0.3)',
                transition: 'all 0.2s',
                opacity: isLoading ? 0.8 : 1
              }}
            >
              {isLoading ? <Loader2 size={18} className="animate-spin" /> : <ArrowRight size={18} />}
              <span>{isLoading ? 'Memeriksa Email & No HP...' : 'Lanjut ke Langkah 2: Rekening & Alamat'}</span>
            </button>

            <div style={{ textAlign: 'center', marginTop: '0.75rem', fontSize: '0.86rem', color: 'var(--text-muted)' }}>
              Sudah punya akun toko?{' '}
              <Link to="/login" style={{ color: '#3b82f6', fontWeight: '700', textDecoration: 'none' }}>
                Masuk ke Toko
              </Link>
            </div>
          </form>
        )}

        {/* STEP 2: Rekening & Alamat (Opsional - Bisa Diisi Nanti) */}
        {currentStep === 2 && (
          <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {/* Tombol Back to Step 1 */}
            <button
              type="button"
              disabled={isLoading}
              onClick={() => !isLoading && setCurrentStep(1)}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--text-muted)',
                cursor: isLoading ? 'not-allowed' : 'pointer',
                opacity: isLoading ? 0.55 : 1,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '13px',
                fontWeight: '600',
                padding: 0
              }}
              className="hover-scale"
            >
              <ArrowLeft size={16} />
              <span>Kembali ke Info Wajib</span>
            </button>

            {/* Info Box Opsional */}
            <div style={{
              backgroundColor: isDark ? 'rgba(59, 130, 246, 0.08)' : 'rgba(241, 245, 249, 0.9)',
              border: isDark ? '1px solid rgba(59, 130, 246, 0.25)' : '1px solid #e2e8f0',
              borderRadius: '14px',
              padding: '14px 16px',
              display: 'flex',
              gap: '10px',
              alignItems: 'flex-start',
              boxShadow: isDark ? 'none' : '0 1px 3px rgba(0, 0, 0, 0.03)'
            }}>
              <HelpCircle size={20} color="#3b82f6" style={{ flexShrink: 0, marginTop: '2px' }} />
              <div style={{ fontSize: '12.5px', color: 'var(--text-main)', lineHeight: '1.5' }}>
                <strong>Langkah ini opsional:</strong> Data rekening digunakan untuk pencairan dana otomatis hasil transaksi QRIS. Jika belum siap, Anda bisa <strong>melewatinya sekarang</strong> dan mengaturnya nanti di menu Pengaturan toko.
              </div>
            </div>

            {/* Form Alamat Toko */}
            <div>
              <label style={{ fontWeight: '600', fontSize: '0.82rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>
                Alamat Lengkap Toko (Opsional)
              </label>
              <div style={{ position: 'relative' }}>
                <MapPin size={18} style={{ position: 'absolute', left: '12px', top: '12px', color: 'var(--text-muted)' }} />
                <textarea
                  rows={2}
                  maxLength={255}
                  disabled={isLoading}
                  value={formData.store_address}
                  onChange={e => setFormData({ ...formData, store_address: e.target.value })}
                  className="premium-input"
                  placeholder="Contoh: Jl. Sudirman No. 12, Jakarta Pusat"
                  style={{ ...inputStyle, height: 'auto', minHeight: '68px', paddingTop: '10px', paddingBottom: '10px', resize: 'none' }}
                />
              </div>
            </div>

            {/* Form Rekening Pencairan */}
            <div style={{
              background: isDark ? 'rgba(15, 23, 42, 0.55)' : '#ffffff',
              padding: '1.25rem',
              borderRadius: '14px',
              border: isDark ? '1px solid rgba(255, 255, 255, 0.1)' : '1px solid #e2e8f0',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.85rem',
              boxShadow: isDark ? 'none' : '0 1px 3px rgba(0, 0, 0, 0.03)'
            }}>
              <div style={{ fontWeight: '700', fontSize: '0.85rem', color: '#16a34a', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <CreditCard size={16} />
                Rekening Pencairan Dana QRIS (Opsional)
              </div>

              <div>
                <label style={{ fontSize: '0.8rem', fontWeight: '600', display: 'block', marginBottom: '4px' }}>Nama Bank</label>
                <CustomSelect
                  value={formData.payout_bank_name}
                  onChange={e => setFormData({ ...formData, payout_bank_name: e.target.value })}
                  disabled={isLoading}
                  options={[
                    { value: '', label: 'Belum diisi / Kosongkan' },
                    { value: 'BCA', label: 'Bank Central Asia (BCA)' },
                    { value: 'Mandiri', label: 'Bank Mandiri' },
                    { value: 'BRI', label: 'Bank Rakyat Indonesia (BRI)' },
                    { value: 'BNI', label: 'Bank Negara Indonesia (BNI)' },
                    { value: 'BSI', label: 'Bank Syariah Indonesia (BSI)' },
                    { value: 'CIMB Niaga', label: 'Bank CIMB Niaga' },
                    { value: 'Permata', label: 'Bank Permata' },
                    { value: 'Danamon', label: 'Bank Danamon' },
                    { value: 'BTN', label: 'Bank Tabungan Negara (BTN)' },
                    { value: 'Bank Jago', label: 'Bank Jago' },
                    { value: 'SeaBank', label: 'SeaBank Indonesia' },
                    { value: 'Maybank', label: 'Maybank Indonesia' },
                    { value: 'OCBC', label: 'Bank OCBC NISP' },
                    { value: 'Panin', label: 'Bank Panin' },
                    { value: 'UOB', label: 'Bank UOB Indonesia' },
                    { value: 'HSBC', label: 'Bank HSBC Indonesia' },
                    { value: 'Bank Mega', label: 'Bank Mega' },
                    { value: 'Sinarmas', label: 'Bank Sinarmas' },
                    { value: 'KB Bukopin', label: 'KB Bank (Bukopin)' },
                    { value: 'GoPay', label: 'GoPay' },
                    { value: 'OVO', label: 'OVO' },
                    { value: 'DANA', label: 'DANA' },
                    { value: 'ShopeePay', label: 'ShopeePay' },
                    { value: 'LinkAja', label: 'LinkAja' },
                  ]}
                  placeholder="Pilih Bank..."
                  searchable={true}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: '600', display: 'block', marginBottom: '4px' }}>Nomor Rekening</label>
                  <input
                    type="text"
                    maxLength={30}
                    disabled={isLoading}
                    value={formData.payout_account_number}
                    onChange={e => setFormData({ ...formData, payout_account_number: e.target.value })}
                    className="premium-input"
                    placeholder="Contoh: 882019281"
                    style={{ ...inputStyle, paddingLeft: '1rem' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: '600', display: 'block', marginBottom: '4px' }}>Nama di Rekening</label>
                  <input
                    type="text"
                    maxLength={100}
                    disabled={isLoading}
                    value={formData.payout_account_holder}
                    onChange={e => setFormData({ ...formData, payout_account_holder: e.target.value })}
                    className="premium-input"
                    placeholder="Sesuai buku tabungan"
                    style={{ ...inputStyle, paddingLeft: '1rem' }}
                  />
                </div>
              </div>
            </div>

            {/* Pilihan Metode & Tujuan Verifikasi Kode OTP */}
            <div style={{
              background: isDark ? 'rgba(15, 23, 42, 0.55)' : '#ffffff',
              padding: '1.15rem',
              borderRadius: '14px',
              border: isDark ? '1px solid rgba(255, 255, 255, 0.1)' : '1px solid #e2e8f0',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
              boxShadow: isDark ? 'none' : '0 1px 3px rgba(0, 0, 0, 0.03)'
            }}>
              <div style={{ fontWeight: '700', fontSize: '0.85rem', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <ShieldCheck size={16} color="#3b82f6" />
                Pilih Kanal Verifikasi Kode OTP *
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => !isLoading && setVerificationMethod('whatsapp')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    padding: '10px 14px',
                    borderRadius: '12px',
                    border: verificationMethod === 'whatsapp' ? '2px solid #22c55e' : (isDark ? '1px solid #334155' : '1px solid #e2e8f0'),
                    backgroundColor: verificationMethod === 'whatsapp' 
                      ? (isDark ? 'rgba(34, 197, 94, 0.15)' : 'rgba(34, 197, 94, 0.08)') 
                      : (isDark ? 'rgba(15, 23, 42, 0.5)' : '#ffffff'),
                    color: verificationMethod === 'whatsapp' ? '#16a34a' : 'var(--text-muted)',
                    fontWeight: '700',
                    fontSize: '13px',
                    cursor: isLoading ? 'not-allowed' : 'pointer',
                    opacity: isLoading ? 0.65 : 1,
                    transition: 'all 0.2s'
                  }}
                >
                  <MessageSquare size={16} />
                  <span>WhatsApp</span>
                </button>

                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => !isLoading && setVerificationMethod('email')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    padding: '10px 14px',
                    borderRadius: '12px',
                    border: verificationMethod === 'email' ? '2px solid #3b82f6' : (isDark ? '1px solid #334155' : '1px solid #e2e8f0'),
                    backgroundColor: verificationMethod === 'email' 
                      ? (isDark ? 'rgba(59, 130, 246, 0.15)' : 'rgba(59, 130, 246, 0.08)') 
                      : (isDark ? 'rgba(15, 23, 42, 0.5)' : '#ffffff'),
                    color: verificationMethod === 'email' ? '#2563eb' : 'var(--text-muted)',
                    fontWeight: '700',
                    fontSize: '13px',
                    cursor: isLoading ? 'not-allowed' : 'pointer',
                    opacity: isLoading ? 0.65 : 1,
                    transition: 'all 0.2s'
                  }}
                >
                  <Mail size={16} />
                  <span>Email</span>
                </button>
              </div>

              <div style={{
                fontSize: '12px',
                color: verificationMethod === 'whatsapp' ? '#16a34a' : '#2563eb',
                backgroundColor: verificationMethod === 'whatsapp' ? (isDark ? 'rgba(34, 197, 94, 0.1)' : '#f0fdf4') : (isDark ? 'rgba(59, 130, 246, 0.1)' : '#eff6ff'),
                padding: '8px 12px',
                borderRadius: '8px',
                fontWeight: '600',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}>
                <Sparkles size={14} />
                <span>
                  Kode OTP akan dikirim ke {verificationMethod === 'whatsapp' ? 'WhatsApp' : 'Email'}:{' '}
                  <strong style={{ textDecoration: 'underline' }}>
                    {verificationMethod === 'whatsapp' ? (formData.phone || '-') : (formData.email || '-')}
                  </strong>
                </span>
              </div>
            </div>

            {/* Action Buttons */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '0.5rem' }}>
              <button
                type="button"
                onClick={() => handleProceedToOtp(false)}
                disabled={isLoading}
                style={{
                  background: '#3b82f6',
                  color: 'white',
                  border: 'none',
                  padding: '0.85rem',
                  borderRadius: '12px',
                  fontWeight: '800',
                  fontSize: '0.98rem',
                  cursor: isLoading ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.5rem',
                  boxShadow: '0 4px 14px rgba(59, 130, 246, 0.3)',
                  transition: 'all 0.2s'
                }}
              >
                {isLoading ? <Loader2 size={18} className="animate-spin" /> : <ArrowRight size={18} />}
                <span>
                  {isLoading 
                    ? 'Mengirim Kode OTP...' 
                    : `Simpan dan Kirim Kode Verifikasi via ${verificationMethod === 'whatsapp' ? 'WhatsApp' : 'Email'}`
                  }
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleProceedToOtp(true)}
                disabled={isLoading}
                style={{
                  background: isDark ? 'rgba(255, 255, 255, 0.05)' : '#ffffff',
                  color: 'var(--text-muted)',
                  border: isDark ? '1px solid rgba(255, 255, 255, 0.1)' : '1px solid #e2e8f0',
                  padding: '0.75rem',
                  borderRadius: '12px',
                  fontWeight: '600',
                  fontSize: '0.88rem',
                  cursor: isLoading ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  transition: 'all 0.2s'
                }}
                className="hover-scale"
              >
                <span>Lewati Langkah Ini (Atur Nanti di Pengaturan)</span>
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: Layar Masukkan Kode OTP */}
        {currentStep === 3 && (
          <div className="animate-fade-in">
            <button
              type="button"
              disabled={isSubmittingOtp || isResending}
              onClick={() => !(isSubmittingOtp || isResending) && setCurrentStep(1)}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--text-muted)',
                cursor: (isSubmittingOtp || isResending) ? 'not-allowed' : 'pointer',
                opacity: (isSubmittingOtp || isResending) ? 0.55 : 1,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '13px',
                fontWeight: '600',
                padding: '0',
                marginBottom: '1.25rem'
              }}
              className="hover-scale"
            >
              <ArrowLeft size={16} />
              <span>Kembali ubah data</span>
            </button>

            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: '1.5rem', textAlign: 'center' }}>
              <div style={{
                width: '60px',
                height: '60px',
                borderRadius: '18px',
                background: verificationMethod === 'whatsapp' 
                  ? '#22c55e' 
                  : '#3b82f6',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'white',
                boxShadow: verificationMethod === 'whatsapp' 
                  ? '0 8px 20px rgba(34, 197, 94, 0.3)' 
                  : '0 8px 20px rgba(59, 130, 246, 0.3)',
                marginBottom: '12px'
              }}>
                <ShieldCheck size={32} />
              </div>
              <h2 style={{ margin: '0 0 6px 0', fontSize: '1.45rem', color: 'var(--text-main)', fontWeight: '800' }}>
                Verifikasi {verificationMethod === 'whatsapp' ? 'WhatsApp' : 'Email'}
              </h2>
              <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-muted)', lineHeight: '1.5' }}>
                Masukkan 6 digit kode verifikasi yang telah kami kirimkan ke{' '}
                <strong style={{ color: 'var(--text-main)' }}>{maskedTarget}</strong>
              </p>
            </div>

            {/* Dev Helper Banner (Aktif di local) */}
            {debugOtp && (
              <div style={{
                padding: '12px 14px',
                borderRadius: '12px',
                backgroundColor: isDark ? 'rgba(59, 130, 246, 0.1)' : '#f8fafc',
                border: isDark ? '1px dashed rgba(59, 130, 246, 0.3)' : '1px dashed #cbd5e1',
                marginBottom: '1.5rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px'
              }}>
                <div style={{ fontSize: '12.5px', color: '#2563eb', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Sparkles size={16} />
                  <span>Kode Pengujian Dev: <strong>{debugOtp}</strong></span>
                </div>
                <button
                  type="button"
                  disabled={isSubmittingOtp || isResending}
                  onClick={() => setOtpCode(debugOtp)}
                  style={{
                    padding: '4px 10px',
                    borderRadius: '6px',
                    backgroundColor: '#2563eb',
                    color: '#ffffff',
                    border: 'none',
                    fontSize: '11.5px',
                    fontWeight: '700',
                    cursor: (isSubmittingOtp || isResending) ? 'not-allowed' : 'pointer',
                    opacity: (isSubmittingOtp || isResending) ? 0.6 : 1
                  }}
                  className="hover-scale"
                >
                  Salin & Isi
                </button>
              </div>
            )}

            <form onSubmit={handleVerifyOtp} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div>
                <label style={{ fontWeight: '600', fontSize: '0.82rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '8px', textAlign: 'center' }}>
                  Kode Verifikasi (OTP 6-Digit)
                </label>
                <input
                  type="text"
                  maxLength={6}
                  required
                  autoFocus
                  disabled={isSubmittingOtp || isResending}
                  value={otpCode}
                  onChange={e => setOtpCode(e.target.value.replace(/[^0-9]/g, ''))}
                  placeholder="------"
                  style={{
                    width: '100%',
                    height: '58px',
                    fontSize: '30px',
                    fontWeight: '800',
                    textAlign: 'center',
                    letterSpacing: '12px',
                    borderRadius: '14px',
                    border: isDark ? '2px solid #334155' : '2px solid #cbd5e1',
                    backgroundColor: isDark ? 'rgba(15, 23, 42, 0.75)' : '#ffffff',
                    color: 'var(--text-main)',
                    outline: 'none',
                    fontFamily: 'monospace',
                    boxShadow: isDark ? 'none' : '0 1px 4px rgba(0, 0, 0, 0.04)'
                  }}
                />
              </div>

              <button
                type="submit"
                disabled={isSubmittingOtp || isResending || otpCode.length !== 6}
                style={{
                  background: '#10b981',
                  color: 'white',
                  border: 'none',
                  padding: '0.9rem',
                  borderRadius: '12px',
                  fontWeight: '800',
                  fontSize: '1rem',
                  cursor: (isSubmittingOtp || isResending || otpCode.length !== 6) ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.5rem',
                  opacity: (isSubmittingOtp || isResending || otpCode.length !== 6) ? 0.7 : 1,
                  boxShadow: '0 4px 14px rgba(16, 185, 129, 0.35)',
                  transition: 'all 0.2s'
                }}
              >
                {isSubmittingOtp ? <Loader2 size={20} className="animate-spin" /> : <CheckCircle2 size={20} />}
                {isSubmittingOtp ? 'Memverifikasi...' : 'Verifikasi & Buka Toko'}
              </button>
            </form>

            {/* Resend OTP & Switch Channel */}
            <div style={{ marginTop: '1.75rem', paddingTop: '1.25rem', borderTop: isDark ? '1px solid rgba(255, 255, 255, 0.1)' : '1px solid #e2e8f0', textAlign: 'center' }}>
              <p style={{ margin: '0 0 10px 0', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                Belum menerima kode verifikasi?
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', alignItems: 'center' }}>
                {cooldown > 0 ? (
                  <span style={{ fontSize: '13px', color: 'var(--text-muted)', fontWeight: '600' }}>
                    Kirim ulang dalam <strong style={{ color: 'var(--accent)' }}>{cooldown} detik</strong>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleResendOtp()}
                    disabled={isResending || isSubmittingOtp}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--accent)',
                      fontWeight: '700',
                      fontSize: '13px',
                      cursor: (isResending || isSubmittingOtp) ? 'not-allowed' : 'pointer',
                      opacity: (isResending || isSubmittingOtp) ? 0.6 : 1,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px'
                    }}
                    className="hover-scale"
                  >
                    <RotateCcw size={14} className={isResending ? 'animate-spin' : ''} />
                    <span>{isResending ? 'Mengirim Ulang...' : 'Kirim Ulang Kode OTP'}</span>
                  </button>
                )}

                {/* Tombol beralih saluran */}
                {cooldown === 0 && (
                  <button
                    type="button"
                    disabled={isResending || isSubmittingOtp}
                    onClick={() => handleResendOtp(verificationMethod === 'whatsapp' ? 'email' : 'whatsapp')}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--text-muted)',
                      fontSize: '12px',
                      textDecoration: 'underline',
                      cursor: (isResending || isSubmittingOtp) ? 'not-allowed' : 'pointer',
                      opacity: (isResending || isSubmittingOtp) ? 0.55 : 1,
                      marginTop: '4px'
                    }}
                  >
                    {verificationMethod === 'whatsapp' 
                      ? 'Kirim lewat Email sebagai gantinya' 
                      : 'Kirim lewat WhatsApp sebagai gantinya'}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
        </div>
      </div>
    </div>
  );
};

export default RegisterStore;
