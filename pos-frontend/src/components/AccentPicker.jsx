import React, { useState, useRef, useEffect } from 'react';
import { Palette, Check } from 'lucide-react';
import { useTheme } from '../ThemeContext';

const AccentPicker = ({ align = 'right', compact = false }) => {
  const { theme, accent, setAccent, accentPresets } = useTheme();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handleOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const current = accentPresets.find((p) => p.id === accent) || accentPresets[0];
  const currentSwatch = theme === 'dark' ? current.darkSwatch : current.swatch;

  return (
    <div ref={ref} style={{ position: 'relative', display: 'inline-flex' }}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="btn-icon"
        title={`Tema Aksen: ${current.label}`}
        aria-label="Pilih Warna Aksen"
        style={{
          width: compact ? '34px' : '36px',
          height: compact ? '34px' : '36px',
          gap: '4px',
          position: 'relative',
        }}
      >
        <Palette size={16} />
        <span
          style={{
            position: 'absolute',
            bottom: '5px',
            right: '5px',
            width: '7px',
            height: '7px',
            borderRadius: '9999px',
            backgroundColor: currentSwatch,
            border: '1.5px solid var(--bg-panel)',
          }}
        />
      </button>

      {open && (
        <div
          className="animate-slide-up"
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            [align === 'left' ? 'left' : 'right']: 0,
            zIndex: 9999,
            width: '176px',
            background: 'var(--bg-panel)',
            border: '1px solid var(--border)',
            borderRadius: '12px',
            boxShadow: 'var(--shadow-lg)',
            padding: '6px',
          }}
        >
          <div
            style={{
              padding: '4px 8px 6px',
              fontSize: '0.7rem',
              fontWeight: 600,
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              color: 'var(--text-muted)',
            }}
          >
            Warna Aksen
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
            {accentPresets.map((preset) => {
              const isSelected = preset.id === accent;
              const swatch = theme === 'dark' ? preset.darkSwatch : preset.swatch;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setAccent(preset.id);
                    setOpen(false);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    width: '100%',
                    padding: '7px 8px',
                    borderRadius: '8px',
                    border: 'none',
                    background: isSelected ? 'var(--bg-hover)' : 'transparent',
                    color: 'var(--text-main)',
                    fontSize: '0.82rem',
                    fontWeight: isSelected ? 600 : 500,
                    cursor: 'pointer',
                    textAlign: 'left',
                    transition: 'background 150ms ease',
                  }}
                  onMouseEnter={(e) => {
                    if (!isSelected) e.currentTarget.style.background = 'var(--bg-hover)';
                  }}
                  onMouseLeave={(e) => {
                    if (!isSelected) e.currentTarget.style.background = 'transparent';
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span
                      style={{
                        width: '14px',
                        height: '14px',
                        borderRadius: '9999px',
                        backgroundColor: swatch,
                        border: '1px solid var(--border-hover)',
                        flexShrink: 0,
                      }}
                    />
                    {preset.label}
                  </span>
                  {isSelected && <Check size={14} style={{ color: 'var(--accent)' }} />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export default AccentPicker;
