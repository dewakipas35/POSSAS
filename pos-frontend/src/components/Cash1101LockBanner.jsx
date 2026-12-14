import React from 'react';
import { Lock } from 'lucide-react';

const Cash1101LockBanner = ({ message, style }) => {
  if (!message) return null;

  return (
    <div
      role="alert"
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: '10px',
        padding: '11px 13px',
        borderRadius: '10px',
        backgroundColor: 'var(--warning-soft)',
        border: '1px solid var(--warning-border)',
        color: 'var(--text-main)',
        fontSize: '12.5px',
        lineHeight: 1.45,
        ...style,
      }}
    >
      <div
        style={{
          width: '26px',
          height: '26px',
          borderRadius: '7px',
          backgroundColor: 'var(--bg-panel)',
          border: '1px solid var(--warning-border)',
          color: 'var(--warning)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          marginTop: '1px',
        }}
      >
        <Lock size={14} />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 700, color: 'var(--warning)', marginBottom: '2px', fontSize: '12.5px' }}>
          Kas Fisik (1101) Sementara Dikunci
        </div>
        <div style={{ color: 'var(--text-secondary)', fontSize: '12px' }}>
          {message}
        </div>
      </div>
    </div>
  );
};

export default Cash1101LockBanner;
