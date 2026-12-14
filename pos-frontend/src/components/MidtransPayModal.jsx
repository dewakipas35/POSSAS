import React, { useEffect, useState, useRef } from 'react';
import { Loader2, QrCode, CheckCircle, AlertCircle, X, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api';

const TERMINAL_ERROR_STATUS_MESSAGES = {
  needs_reconciliation:
    'Pembayaran memerlukan rekonsiliasi. Periksa riwayat transaksi sebelum menagih ulang pelanggan.',
  refunded:
    'Pembayaran transaksi ini telah direfund di gateway Midtrans. Periksa riwayat transaksi.',
  partial_refund:
    'Pembayaran transaksi ini mengalami refund parsial di gateway Midtrans. Periksa riwayat transaksi.',
  chargeback:
    'Pembayaran transaksi ini berstatus chargeback. Periksa riwayat transaksi sebelum melanjutkan.',
};

const MidtransPayModal = ({
  isOpen,
  onClose,
  snapData,
  sale,
  cart,
  finalTotal,
  onPaymentSuccess
}) => {
  const [status, setStatus] = useState('waiting'); // 'waiting' | 'paid' | 'expired' | 'error'
  const [errorMessage, setErrorMessage] = useState('');
  const [timeLeft, setTimeLeft] = useState(300); // 5 minutes
  const [isChecking, setIsChecking] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const pollIntervalRef = useRef(null);
  const countdownTimerRef = useRef(null);
  const timeoutsRef = useRef(new Set());
  const isResolvedRef = useRef(false);
  const isCancellingRef = useRef(false);
  const isMountedRef = useRef(true);
  const timeLeftRef = useRef(300);
  const onPaymentSuccessRef = useRef(onPaymentSuccess);
  const successDeliveredRef = useRef(false);
  const resolvedSaleRef = useRef(null);

  useEffect(() => {
    onPaymentSuccessRef.current = onPaymentSuccess;
  }, [onPaymentSuccess]);

  const isDemoMode = snapData?.is_demo || snapData?.token?.startsWith('DEMO-');
  const displayTotal = Number(sale?.final_amount ?? snapData?.gross_amount ?? finalTotal ?? 0);

  const clearAllTimers = () => {
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    if (pollIntervalRef.current) {
      clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }
    timeoutsRef.current.forEach((id) => clearTimeout(id));
    timeoutsRef.current.clear();
  };

  const deliverSuccess = (salePayload) => {
    if (successDeliveredRef.current) return;
    successDeliveredRef.current = true;
    clearAllTimers();
    if (typeof onPaymentSuccessRef.current === 'function') {
      onPaymentSuccessRef.current(salePayload || resolvedSaleRef.current || sale);
    }
  };

  const handleTerminalErrorStatus = (statusCode, serverMessage = '') => {
    const normalized = String(statusCode || '').toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(TERMINAL_ERROR_STATUS_MESSAGES, normalized)) {
      return false;
    }
    clearAllTimers();
    isResolvedRef.current = true;
    const msg = serverMessage || TERMINAL_ERROR_STATUS_MESSAGES[normalized];
    setErrorMessage(msg);
    setStatus('error');
    toast.error(msg);
    return true;
  };

  const scheduleTimeout = (fn, delay) => {
    const id = setTimeout(() => {
      timeoutsRef.current.delete(id);
      if (isMountedRef.current) {
        fn();
      }
    }, delay);
    timeoutsRef.current.add(id);
    return id;
  };

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      clearAllTimers();
    };
  }, []);

  const verifyPaymentWithServer = async (attempt = 1) => {
    if (isResolvedRef.current || !isMountedRef.current) return;
    const saleId = sale?.id || snapData?.order_id?.split('-')[1];
    if (!saleId) return;

    try {
      const res = await api.get(`/sales/${saleId}/status`);
      if (isResolvedRef.current || !isMountedRef.current) return;

      const resStatus = String(res.data?.status || '').toLowerCase();
      if (resStatus === 'paid') {
        handlePaid(res.data?.sale || sale);
      } else if (resStatus === 'expired' || resStatus === 'cancelled') {
        clearAllTimers();
        isResolvedRef.current = true;
        setStatus('expired');
        toast.error('Pembayaran kedaluwarsa atau dibatalkan.');
      } else if (handleTerminalErrorStatus(resStatus, res.data?.message)) {
        return;
      } else {
        if (attempt === 1) {
          toast('Memverifikasi status pembayaran ke server...', { icon: '⏳' });
        }
        if (attempt < 3) {
          scheduleTimeout(() => verifyPaymentWithServer(attempt + 1), 1500);
        }
      }
    } catch (e) {
      if (e?.response?.status === 401) {
        clearAllTimers();
        isResolvedRef.current = true;
        setErrorMessage('Sesi login berakhir saat memverifikasi pembayaran. Silakan login kembali.');
        setStatus('error');
        toast.error('Sesi berakhir saat memverifikasi pembayaran. Silakan login kembali.');
        return;
      }
      if (e?.response?.status === 422) {
        clearAllTimers();
        isResolvedRef.current = true;
        const msg = e.response?.data?.message || 'Nominal pembayaran tidak sesuai dengan transaksi.';
        setErrorMessage(msg);
        setStatus('error');
        toast.error(msg);
        return;
      }
      if (attempt < 3 && !isResolvedRef.current && isMountedRef.current) {
        scheduleTimeout(() => verifyPaymentWithServer(attempt + 1), 1500);
      }
    }
  };

  // Pembatalan aman terhadap race condition pelunasan:
  // Jika pelanggan baru saja melunasi saat kasir batal / waktu habis, backend mengembalikan
  // HTTP 422 { already_paid: true, sale }. Wajib selesaikan sebagai PAID agar tidak terjadi double-charge!
  const cancelPendingSaleSafely = async ({ fromTimeout = false } = {}) => {
    if (isResolvedRef.current || isCancellingRef.current) return;
    isCancellingRef.current = true;
    if (isMountedRef.current) setIsCancelling(true);
    clearAllTimers();

    const saleId = sale?.id || snapData?.order_id?.split('-')[1];
    if (!saleId) {
      isResolvedRef.current = true;
      isCancellingRef.current = false;
      if (isMountedRef.current) {
        setIsCancelling(false);
        if (fromTimeout) {
          setStatus('expired');
        } else {
          onClose();
        }
      }
      return;
    }

    try {
      const res = await api.post(`/sales/${saleId}/cancel`);
      if (!isMountedRef.current) return;

      if (res.data?.already_paid || res.data?.status === 'paid') {
        isCancellingRef.current = false;
        setIsCancelling(false);
        handlePaid(res.data?.sale || sale);
        return;
      }

      isResolvedRef.current = true;
      isCancellingRef.current = false;
      setIsCancelling(false);
      if (fromTimeout) {
        setStatus('expired');
      } else {
        onClose();
      }
    } catch (e) {
      if (!isMountedRef.current) return;
      isCancellingRef.current = false;
      setIsCancelling(false);

      const errData = e?.response?.data;
      if (
        e?.response?.status === 422 &&
        (errData?.already_paid || errData?.status === 'paid')
      ) {
        handlePaid(errData?.sale || sale);
        return;
      }

      // Jika gagal karena jaringan/error lain saat klik Batal, jangan biarkan modal hang
      isResolvedRef.current = true;
      if (fromTimeout) {
        setStatus('expired');
      } else {
        if (errData?.message) {
          toast.error(errData.message);
        }
        onClose();
      }
    }
  };

  // 1. Initialize timer, polling, and Snap popup
  useEffect(() => {
    if (!isOpen) {
      clearAllTimers();
      return;
    }

    let isEffectCancelled = false;
    isResolvedRef.current = false;
    isCancellingRef.current = false;
    successDeliveredRef.current = false;
    resolvedSaleRef.current = null;
    timeLeftRef.current = 300;
    setStatus('waiting');
    setErrorMessage('');
    setIsCancelling(false);
    setTimeLeft(300);

    // Countdown timer (side-effect pembatalan dijalankan di luar updater React)
    countdownTimerRef.current = setInterval(() => {
      if (isResolvedRef.current || isCancellingRef.current) return;
      if (timeLeftRef.current <= 1) {
        timeLeftRef.current = 0;
        setTimeLeft(0);
        cancelPendingSaleSafely({ fromTimeout: true });
        return;
      }
      timeLeftRef.current -= 1;
      setTimeLeft(timeLeftRef.current);
    }, 1000);

    // Realtime Polling untuk status pembayaran
    const saleId = sale?.id || snapData?.order_id?.split('-')[1];
    if (saleId) {
      pollIntervalRef.current = setInterval(async () => {
        if (isResolvedRef.current || isCancellingRef.current) {
          if (isResolvedRef.current && pollIntervalRef.current) clearInterval(pollIntervalRef.current);
          return;
        }
        try {
          const res = await api.get(`/sales/${saleId}/status`, { skipDedup: true });
          if (isResolvedRef.current || isEffectCancelled) return;

          const pollStatus = String(res.data?.status || '').toLowerCase();
          if (pollStatus === 'paid') {
            handlePaid(res.data?.sale || sale);
          } else if (pollStatus === 'expired' || pollStatus === 'cancelled') {
            clearAllTimers();
            isResolvedRef.current = true;
            setStatus('expired');
          } else {
            handleTerminalErrorStatus(pollStatus, res.data?.message);
          }
        } catch (e) {
          if (e?.response?.status === 401) {
            clearAllTimers();
            isResolvedRef.current = true;
            setErrorMessage('Sesi login berakhir. Pengecekan pembayaran QRIS dihentikan, silakan login kembali.');
            setStatus('error');
            toast.error('Sesi login berakhir. Pengecekan pembayaran QRIS dihentikan, silakan login kembali.');
          } else if (e?.response?.status === 422) {
            clearAllTimers();
            isResolvedRef.current = true;
            const msg = e.response?.data?.message || 'Nominal pembayaran tidak sesuai dengan transaksi.';
            setErrorMessage(msg);
            setStatus('error');
            toast.error(msg);
          }
        }
      }, 3000);
    }

    // Hanya panggil window.snap jika BUKAN mode demo dan ada token snap asli
    let pendingScriptRef = null;
    const initSnap = () => {
      if (!isEffectCancelled && window.snap && snapData?.token && !isResolvedRef.current) {
        window.snap.pay(snapData.token, {
          onSuccess: function () {
            // Verifikasi terlebih dahulu ke backend sebelum menyelesaikan transaksi
            verifyPaymentWithServer(1);
          },
          onPending: function () {
            // Still pending, continue polling
          },
          onError: function () {
            toast.error('Pembayaran gagal atau dibatalkan.');
          },
          onClose: function () {
            // User closed snap modal, keep background polling active
          }
        });
      }
    };

    if (!isDemoMode && snapData?.token) {
      const scriptId = 'midtrans-snap-script';
      const targetSrc =
        snapData.snap_js_url ||
        (snapData.is_production
          ? 'https://app.midtrans.com/snap/snap.js'
          : 'https://app.sandbox.midtrans.com/snap/snap.js');
      const targetClientKey = snapData.client_key || '';

      let script = document.getElementById(scriptId);
      if (script) {
        const currentSrc = script.getAttribute('src') || '';
        const currentKey = script.getAttribute('data-client-key') || '';
        if (currentSrc !== targetSrc || currentKey !== targetClientKey) {
          script.remove();
          try {
            delete window.snap;
          } catch {
            window.snap = undefined;
          }
          script = null;
        }
      }

      if (!script) {
        script = document.createElement('script');
        script.id = scriptId;
        script.src = targetSrc;
        script.setAttribute('data-client-key', targetClientKey);
        script.async = true;
        script.onload = () => {
          initSnap();
        };
        script.onerror = () => {
          if (!isEffectCancelled) {
            toast.error('Gagal memuat skrip pembayaran Midtrans.');
          }
        };
        document.body.appendChild(script);
      } else if (!window.snap) {
        pendingScriptRef = script;
        script.addEventListener('load', initSnap, { once: true });
      } else {
        initSnap();
      }
    }

    return () => {
      isEffectCancelled = true;
      if (pendingScriptRef) {
        pendingScriptRef.removeEventListener('load', initSnap);
      }
      clearAllTimers();
    };
  }, [isOpen, snapData, isDemoMode, sale?.id]);

  const handlePaid = (saleData = null) => {
    if (isResolvedRef.current || !isMountedRef.current) return;
    isResolvedRef.current = true;
    const confirmedSale = saleData || sale;
    resolvedSaleRef.current = confirmedSale;

    clearAllTimers();

    setStatus('paid');
    toast.dismiss();
    toast.success('🎉 Pembayaran QRIS / Midtrans Berhasil!');
    scheduleTimeout(() => {
      deliverSuccess(confirmedSale);
    }, 1000);
  };

  const manualCheckStatus = async () => {
    if (isResolvedRef.current || isChecking) return;
    const saleId = sale?.id || snapData?.order_id?.split('-')[1];
    if (!saleId) return;

    setIsChecking(true);
    try {
      const res = await api.get(`/sales/${saleId}/status`, { skipDedup: true });
      if (isResolvedRef.current || !isMountedRef.current) return;

      const checkStatus = String(res.data?.status || '').toLowerCase();
      if (checkStatus === 'paid') {
        handlePaid(res.data?.sale || sale);
      } else if (checkStatus === 'expired' || checkStatus === 'cancelled') {
        clearAllTimers();
        isResolvedRef.current = true;
        setStatus('expired');
      } else if (handleTerminalErrorStatus(checkStatus, res.data?.message)) {
        return;
      } else {
        toast('Status: Masih menunggu pembayaran dari pelanggan...', { icon: '⏳' });
      }
    } catch (e) {
      if (!isMountedRef.current) return;
      const errStatus = e?.response?.status;
      if (errStatus === 401) {
        clearAllTimers();
        isResolvedRef.current = true;
        const msg = e.response?.data?.message || 'Sesi login berakhir. Silakan login kembali.';
        setErrorMessage(msg);
        setStatus('error');
        toast.error(msg);
      } else if (errStatus === 422) {
        clearAllTimers();
        isResolvedRef.current = true;
        const msg = e.response?.data?.message || 'Nominal pembayaran tidak sesuai dengan transaksi.';
        setErrorMessage(msg);
        setStatus('error');
        toast.error(msg);
      } else {
        toast.error(e.response?.data?.message || 'Gagal mengecek status pembayaran.');
      }
    } finally {
      if (isMountedRef.current) {
        setIsChecking(false);
      }
    }
  };

  const handleSimulatePayment = async () => {
    if (isResolvedRef.current || isChecking) return;
    const saleId = sale?.id || snapData?.order_id?.split('-')[1];
    if (!saleId) return;

    setIsChecking(true);
    try {
      const res = await api.post(`/sales/${saleId}/simulate-mock-pay`);
      if (res.data?.status === 'paid' && !isResolvedRef.current) {
        handlePaid(res.data?.sale || sale);
      }
    } catch (e) {
      if (e.response?.data?.message) {
        toast.error(e.response.data.message);
      } else {
        toast.error('Gagal simulasi pembayaran.');
      }
    } finally {
      setIsChecking(false);
    }
  };

  const handleCloseOrCancel = async () => {
    if (isCancellingRef.current) return;
    if (status === 'paid') {
      deliverSuccess(resolvedSaleRef.current || sale);
      return;
    }
    if (status === 'waiting' && !isResolvedRef.current) {
      await cancelPendingSaleSafely({ fromTimeout: false });
      return;
    }
    onClose();
  };

  const reopenSnap = () => {
    if (!isDemoMode && window.snap && snapData?.token && !isResolvedRef.current && !isCancellingRef.current) {
      window.snap.pay(snapData.token, {
        onSuccess: () => verifyPaymentWithServer(1),
        onPending: () => {
          // Masih menunggu, lanjutkan polling latar belakang
        },
        onError: () => toast.error('Pembayaran gagal atau dibatalkan.'),
        onClose: () => {
          // Popup Snap ditutup, polling tetap aktif
        },
      });
    }
  };

  if (!isOpen) return null;

  const minutes = Math.floor(timeLeft / 60);
  const seconds = timeLeft % 60;
  const formattedTime = `${minutes}:${seconds < 10 ? '0' : ''}${seconds}`;

  return (
    <div
      className="modal-overlay"
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(9, 9, 11, 0.6)',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        padding: '1rem',
        paddingTop: 'clamp(2rem, 6vh, 4rem)',
        overflowY: 'auto',
        zIndex: 1050
      }}
    >
      <div
        className="animate-slide-up"
        style={{
          background: 'var(--bg-panel)',
          color: 'var(--text-main)',
          borderRadius: '14px',
          width: '100%',
          maxWidth: '440px',
          boxShadow: 'var(--shadow-xl)',
          overflow: 'hidden',
          border: '1px solid var(--border)'
        }}
      >
        {/* Header */}
        <div style={{
          padding: '1.25rem 1.5rem',
          borderBottom: '1px solid var(--border, #e2e8f0)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          background: 'var(--bg-hover, #f8fafc)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <div style={{
              background: '#0284c7',
              color: 'white',
              borderRadius: '8px',
              padding: '6px',
              display: 'flex'
            }}>
              <QrCode size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: '700' }}>Pembayaran QRIS / Midtrans</h3>
              <p style={{ margin: 0, fontSize: '0.75rem', color: 'var(--text-muted, #64748b)' }}>Order: {snapData?.order_id || 'POS-ORDER'}</p>
            </div>
          </div>
          {status !== 'paid' && (
            <button
              type="button"
              onClick={handleCloseOrCancel}
              disabled={isCancelling || status === 'paid'}
              style={{
                background: 'none',
                border: 'none',
                cursor: isCancelling ? 'not-allowed' : 'pointer',
                color: 'var(--text-muted, #64748b)',
                padding: '4px',
                borderRadius: '6px',
                opacity: isCancelling ? 0.45 : 1,
              }}
              aria-label="Tutup modal pembayaran"
            >
              <X size={20} />
            </button>
          )}
        </div>

        {/* Body */}
        <div style={{ padding: '1.5rem', textAlign: 'center' }}>
          {status === 'waiting' && (
            <>
              {/* Total Tagihan */}
              <div style={{
                background: 'var(--bg-hover, #f1f5f9)',
                borderRadius: '12px',
                padding: '0.9rem',
                marginBottom: '1rem'
              }}>
                <div style={{ fontSize: '0.85rem', color: 'var(--text-muted, #64748b)', marginBottom: '0.2rem' }}>
                  Total Pembayaran:
                </div>
                <div style={{ fontSize: '1.75rem', fontWeight: '800', color: 'var(--accent, #0284c7)' }}>
                  Rp {displayTotal.toLocaleString('id-ID')}
                </div>
              </div>

              {/* QR Code Demo Box */}
              {isDemoMode && (
                <div style={{
                  background: '#ffffff',
                  border: '2px dashed #0284c7',
                  borderRadius: '16px',
                  padding: '1rem',
                  marginBottom: '1rem',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '0.5rem'
                }}>
                  <div style={{ fontSize: '0.8rem', fontWeight: '800', letterSpacing: '2px', color: '#dc2626' }}>
                    QRIS • STANDAR PEMBAYARAN NASIONAL
                  </div>
                  <img 
                    src={`https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=QRIS-TEST-${displayTotal}-${sale?.id || 1}`} 
                    alt="QRIS Code" 
                    style={{ width: '160px', height: '160px', borderRadius: '8px', margin: '4px 0' }}
                  />
                  <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: '600' }}>
                    Scan dengan BCA, GoPay, OVO, ShopeePay, Dana
                  </div>
                </div>
              )}

              {/* Status Menunggu */}
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem', marginBottom: '1.25rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#0284c7', fontWeight: '600', fontSize: '0.95rem' }}>
                  <Loader2 size={20} className="animate-spin" style={{ animation: 'spin 1.5s linear infinite' }} />
                  <span>Menunggu Pembayaran Pelanggan...</span>
                </div>
                <div style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '3px 10px',
                  borderRadius: '20px',
                  background: '#fef3c7',
                  color: '#b45309',
                  fontSize: '0.8rem',
                  fontWeight: '600'
                }}>
                  ⏱️ Waktu Tersisa: {formattedTime}
                </div>
              </div>

              {/* Tombol Aksi */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                {!isDemoMode && (
                  <button
                    onClick={reopenSnap}
                    style={{
                      background: 'var(--accent, #0284c7)',
                      color: 'white',
                      border: 'none',
                      padding: '0.75rem',
                      borderRadius: '10px',
                      fontWeight: '600',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.5rem'
                    }}
                  >
                    <QrCode size={18} />
                    Buka Ulang Jendela Midtrans
                  </button>
                )}
                
                {isDemoMode && (
                  <button
                    onClick={handleSimulatePayment}
                    disabled={isChecking}
                    style={{
                      background: '#10b981',
                      color: 'white',
                      border: 'none',
                      padding: '0.75rem',
                      borderRadius: '10px',
                      fontWeight: '700',
                      fontSize: '0.95rem',
                      cursor: isChecking ? 'not-allowed' : 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.5rem',
                      boxShadow: '0 4px 6px -1px rgba(16, 185, 129, 0.25)'
                    }}
                  >
                    ⚡ Simulasi Pelanggan Scan & Bayar QRIS (Demo / Test)
                  </button>
                )}

                {!isDemoMode && (
                  <button
                    onClick={manualCheckStatus}
                    disabled={isChecking}
                    className="btn-outline"
                    style={{
                      padding: '0.6rem',
                      borderRadius: '10px',
                      fontWeight: '600',
                      cursor: isChecking ? 'not-allowed' : 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.5rem'
                    }}
                  >
                    {isChecking ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
                    {isChecking ? 'Mengecek...' : 'Cek Status Pembayaran'}
                  </button>
                )}

                <button
                  onClick={handleCloseOrCancel}
                  disabled={isCancelling}
                  className="btn-outline"
                  style={{
                    padding: '0.6rem',
                    borderRadius: '10px',
                    fontWeight: '600',
                    cursor: isCancelling ? 'not-allowed' : 'pointer',
                    background: 'transparent',
                    border: '1px solid var(--border)',
                    color: 'var(--text-muted)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.5rem'
                  }}
                >
                  {isCancelling ? <Loader2 size={16} className="animate-spin" /> : <X size={16} />}
                  {isCancelling ? 'Memeriksa & Membatalkan...' : 'Batal / Ganti Metode Bayar'}
                </button>
              </div>
            </>
          )}

          {status === 'paid' && (
            <div style={{ padding: '1rem 0', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem' }}>
              <div style={{
                width: '64px',
                height: '64px',
                borderRadius: '50%',
                background: '#dcfce7',
                color: '#16a34a',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                <CheckCircle size={40} />
              </div>
              <div>
                <h2 style={{ margin: 0, fontSize: '1.4rem', fontWeight: '800', color: '#16a34a' }}>Pembayaran Berhasil!</h2>
                <p style={{ margin: '0.5rem 0 0 0', color: 'var(--text-muted, #64748b)', fontSize: '0.9rem' }}>
                  Dana masuk ke Akun Bank Toko. Menyiapkan struk...
                </p>
              </div>
            </div>
          )}

          {status === 'expired' && (
            <div style={{ padding: '1rem 0', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem' }}>
              <div style={{
                width: '64px',
                height: '64px',
                borderRadius: '50%',
                background: '#fee2e2',
                color: '#dc2626',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                <AlertCircle size={40} />
              </div>
              <div>
                <h2 style={{ margin: 0, fontSize: '1.3rem', fontWeight: '800', color: '#dc2626' }}>Waktu Pembayaran Habis</h2>
                <p style={{ margin: '0.5rem 0 0 0', color: 'var(--text-muted, #64748b)', fontSize: '0.85rem' }}>
                  Pelanggan belum menyelesaikan pembayaran. Silakan buat transaksi baru.
                </p>
              </div>
              <button
                onClick={onClose}
                className="btn-outline"
                style={{ marginTop: '0.5rem', padding: '0.6rem 1.25rem', borderRadius: '8px' }}
              >
                Tutup & Kembali
              </button>
            </div>
          )}

          {status === 'error' && (
            <div style={{ padding: '1rem 0', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem' }}>
              <div style={{
                width: '64px',
                height: '64px',
                borderRadius: '50%',
                background: '#fee2e2',
                color: '#dc2626',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                <AlertCircle size={40} />
              </div>
              <div>
                <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: '800', color: '#dc2626' }}>
                  Verifikasi Pembayaran Terhenti
                </h2>
                <p style={{ margin: '0.5rem 0 0 0', color: 'var(--text-muted, #64748b)', fontSize: '0.85rem' }}>
                  {errorMessage || 'Terjadi gangguan saat memeriksa status pembayaran. Periksa riwayat transaksi sebelum menagih ulang pelanggan.'}
                </p>
              </div>
              <button
                onClick={onClose}
                className="btn-outline"
                style={{ marginTop: '0.5rem', padding: '0.6rem 1.25rem', borderRadius: '8px' }}
              >
                Tutup
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default MidtransPayModal;
