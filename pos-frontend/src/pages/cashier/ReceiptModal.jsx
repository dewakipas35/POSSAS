import React, { useRef, useEffect } from 'react';
import { X, Printer, CheckCircle } from 'lucide-react';
import { useSettings } from '../../SettingsContext';

const ReceiptModal = ({ isOpen, onClose, sale, cart, total, cashReceived, changeAmount, isCash }) => {
  const printRef = useRef(null);
  const printFrameRef = useRef(null);
  const cleanupTimerRef = useRef(null);
  const { settings } = useSettings();

  const cleanupPrintFrame = () => {
    if (cleanupTimerRef.current) {
      clearTimeout(cleanupTimerRef.current);
      cleanupTimerRef.current = null;
    }
    if (printFrameRef.current && printFrameRef.current.parentNode) {
      printFrameRef.current.parentNode.removeChild(printFrameRef.current);
    }
    printFrameRef.current = null;
  };

  useEffect(() => {
    return () => {
      cleanupPrintFrame();
    };
  }, []);

  if (!isOpen || !sale) return null;

  const rawTimestamp = sale.transaction_time || sale.created_at;
  const normalizedTimestamp =
    typeof rawTimestamp === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(rawTimestamp)
      ? rawTimestamp.replace(' ', 'T')
      : rawTimestamp;
  const parsedTimestamp = normalizedTimestamp ? new Date(normalizedTimestamp) : new Date();
  const displayDate = Number.isNaN(parsedTimestamp.getTime()) ? new Date() : parsedTimestamp;

  const showCashRows =
    typeof isCash === 'boolean'
      ? isCash || sale?.payment_method?.type === 'cash' || sale?.payment_method_type === 'cash'
      : sale?.payment_method?.type === 'cash' ||
        sale?.payment_method_type === 'cash' ||
        Number(changeAmount || 0) > 0 ||
        Number(cashReceived || 0) > 0;

  const handlePrint = () => {
    if (!printRef.current) return;
    cleanupPrintFrame();

    const printContent = printRef.current.innerHTML;
    const htmlDoc = `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Cetak Struk</title>
    <style>
      :root {
        --text-main: #000000;
        --text-muted: #444444;
        --border-hover: #000000;
      }
      @page {
        margin: 4mm;
      }
      @media print {
        body {
          margin: 0;
          padding: 8px;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
      }
      body {
        font-family: monospace;
        padding: 16px;
        color: #000000;
        background: #ffffff;
        font-size: 12px;
        max-width: 80mm;
        margin: 0 auto;
      }
      .header { text-align: center; margin-bottom: 14px; }
      .header h2 { margin: 0 0 4px 0; font-size: 16px; color: #000000; }
      .divider { border-bottom: 1px dashed #000000 !important; margin: 10px 0; }
      .item { display: flex; justify-content: space-between; margin-bottom: 5px; gap: 8px; }
      .total-row { display: flex; justify-content: space-between; font-weight: bold; margin-top: 8px; font-size: 14px; }
    </style>
  </head>
  <body>${printContent}</body>
</html>`;

    const iframe = document.createElement('iframe');
    iframe.setAttribute('title', 'Struk Transaksi');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.visibility = 'hidden';

    iframe.onload = () => {
      const win = iframe.contentWindow;
      if (!win) {
        cleanupPrintFrame();
        return;
      }
      const handleAfterPrint = () => {
        win.removeEventListener('afterprint', handleAfterPrint);
        cleanupPrintFrame();
      };
      win.addEventListener('afterprint', handleAfterPrint);
      win.focus();
      win.print();
      // Fallback cleanup jika browser tidak memicu afterprint
      cleanupTimerRef.current = setTimeout(cleanupPrintFrame, 60000);
    };

    iframe.srcdoc = htmlDoc;
    document.body.appendChild(iframe);
    printFrameRef.current = iframe;
  };

  return (
    <div
      className="modal-overlay"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(9, 9, 11, 0.55)',
        zIndex: 1050,
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        padding: '1rem',
        paddingTop: 'clamp(2rem, 6vh, 4rem)',
        overflowY: 'auto',
      }}
    >
      <div
        className="animate-slide-up"
        onClick={(e) => e.stopPropagation()}
        style={{
          borderRadius: '14px',
          width: '100%',
          maxWidth: '420px',
          background: 'var(--bg-panel)',
          border: '1px solid var(--border)',
          boxShadow: 'var(--shadow-xl)',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '1.15rem 1.35rem',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
            <div
              style={{
                width: '38px',
                height: '38px',
                borderRadius: '10px',
                background: 'var(--success-soft)',
                border: '1px solid var(--success-border)',
                color: 'var(--success)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <CheckCircle size={20} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-main)' }}>
                Transaksi Berhasil
              </h2>
              <p className="tabular-nums" style={{ color: 'var(--text-muted)', margin: 0, fontSize: '0.8rem' }}>
                Kembalian: <strong style={{ color: 'var(--success)' }}>Rp {(changeAmount || 0).toLocaleString('id-ID')}</strong>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="btn-ghost"
            style={{ width: '32px', height: '32px', minHeight: '32px', padding: 0 }}
          >
            <X size={17} />
          </button>
        </div>

        {/* Thermal Receipt Preview Body */}
        <div style={{ padding: '1.25rem 1.35rem' }}>
          <div
            style={{
              background: 'var(--bg-subtle)',
              padding: '1.25rem',
              borderRadius: '10px',
              border: '1px solid var(--border)',
            }}
          >
            <div ref={printRef} style={{ color: 'var(--text-main)' }}>
              <div className="header" style={{ textAlign: 'center', marginBottom: '16px' }}>
                <h2 style={{ margin: 0, fontSize: '1.1rem', fontFamily: 'monospace', fontWeight: 'bold', color: 'var(--text-main)' }}>
                  {settings?.store_name || 'POS'}
                </h2>
                {settings?.store_address && (
                  <div style={{ fontSize: '0.8rem', fontFamily: 'monospace', color: 'var(--text-muted)' }}>
                    {settings.store_address}
                  </div>
                )}
                <div style={{ fontSize: '0.8rem', fontFamily: 'monospace', color: 'var(--text-muted)' }}>
                  TRX-{sale.id} |{' '}
                  {displayDate.toLocaleString('id-ID', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </div>
              </div>
              <div className="divider" style={{ borderBottom: '1px dashed var(--border-hover)', margin: '10px 0' }} />
              {cart.map((item, idx) => (
                <div
                  key={idx}
                  className="item tabular-nums"
                  style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px', fontSize: '0.86rem', fontFamily: 'monospace' }}
                >
                  <div style={{ color: 'var(--text-main)' }}>
                    {item.name} x{item.qty}
                  </div>
                  <div style={{ color: 'var(--text-main)' }}>Rp {(item.price * item.qty).toLocaleString('id-ID')}</div>
                </div>
              ))}
              <div className="divider" style={{ borderBottom: '1px dashed var(--border-hover)', margin: '10px 0' }} />
              <div
                className="total-row tabular-nums"
                style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 'bold', fontSize: '1rem', fontFamily: 'monospace', marginTop: '8px' }}
              >
                <div style={{ color: 'var(--text-main)' }}>TOTAL</div>
                <div style={{ color: 'var(--text-main)' }}>Rp {total.toLocaleString('id-ID')}</div>
              </div>
              {showCashRows && (
                <>
                  <div
                    className="tabular-nums"
                    style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem', fontFamily: 'monospace', marginTop: '4px', color: 'var(--text-main)' }}
                  >
                    <div>TUNAI</div>
                    <div>Rp {Number(cashReceived || 0).toLocaleString('id-ID')}</div>
                  </div>
                  <div
                    className="tabular-nums"
                    style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem', fontFamily: 'monospace', marginTop: '4px', color: 'var(--text-main)' }}
                  >
                    <div>KEMBALI</div>
                    <div>Rp {Number(changeAmount || 0).toLocaleString('id-ID')}</div>
                  </div>
                </>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', fontFamily: 'monospace', marginTop: '6px', color: 'var(--text-muted)' }}>
                <div>Diskon / PPN</div>
                <div>Tercatat di sistem</div>
              </div>
              <div className="divider" style={{ borderBottom: '1px dashed var(--border-hover)', margin: '10px 0' }} />
              <div style={{ textAlign: 'center', fontSize: '0.8rem', fontFamily: 'monospace', marginTop: '14px', color: 'var(--text-muted)' }}>
                {settings?.receipt_footer || 'Terima kasih atas kunjungan Anda!'}
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            display: 'flex',
            gap: '0.6rem',
            padding: '0.9rem 1.35rem',
            borderTop: '1px solid var(--border)',
            background: 'var(--bg-subtle)',
          }}
        >
          <button type="button" onClick={onClose} className="btn-outline" style={{ flex: 1 }}>
            Tutup
          </button>
          <button type="button" onClick={handlePrint} className="btn-primary" style={{ flex: 1 }}>
            <Printer size={16} />
            <span>Cetak Struk</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default ReceiptModal;
