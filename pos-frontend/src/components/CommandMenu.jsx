import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Search, CornerDownLeft, Sun, Moon, X } from 'lucide-react';
import { useTheme } from '../ThemeContext';
import ModalPortal from './ui/ModalPortal';

const CommandMenu = ({ isOpen, onClose, groups = [], onNavigate }) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef(null);
  const { theme, toggleTheme } = useTheme();

  const flatItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    const result = [];

    groups.forEach((group) => {
      group.items.forEach((item) => {
        const haystack = `${item.name} ${group.label} ${item.keywords || ''}`.toLowerCase();
        if (!q || haystack.includes(q)) {
          result.push({
            id: item.path,
            type: 'nav',
            group: group.label,
            name: item.name,
            icon: item.icon,
            path: item.path,
          });
        }
      });
    });

    const themeLabel = theme === 'light' ? 'Ganti ke Mode Gelap' : 'Ganti ke Mode Terang';
    if (!q || themeLabel.toLowerCase().includes(q) || 'tema dark light mode'.includes(q)) {
      result.push({
        id: '__toggle_theme__',
        type: 'action',
        group: 'Preferensi',
        name: themeLabel,
        icon: theme === 'light' ? <Moon size={16} /> : <Sun size={16} />,
        action: () => {
          toggleTheme();
          onClose();
        },
      });
    }

    return result;
  }, [groups, query, theme, toggleTheme, onClose]);

  useEffect(() => {
    if (!isOpen) return undefined;
    setQuery('');
    setActiveIndex(0);
    const timerId = setTimeout(() => inputRef.current?.focus(), 20);
    return () => clearTimeout(timerId);
  }, [isOpen]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (flatItems.length ? (prev + 1) % flatItems.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => (flatItems.length ? (prev - 1 + flatItems.length) % flatItems.length : 0));
      } else if (e.key === 'Enter' && flatItems[activeIndex]) {
        e.preventDefault();
        const chosen = flatItems[activeIndex];
        if (chosen.type === 'nav') {
          onNavigate(chosen.path);
          onClose();
        } else if (chosen.action) {
          chosen.action();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, flatItems, activeIndex, onNavigate, onClose]);

  if (!isOpen) return null;

  // Group filtered items back for display
  const groupedDisplay = [];
  const groupMap = new Map();
  flatItems.forEach((item, globalIdx) => {
    if (!groupMap.has(item.group)) {
      const entry = { label: item.group, items: [] };
      groupMap.set(item.group, entry);
      groupedDisplay.push(entry);
    }
    groupMap.get(item.group).items.push({ ...item, globalIdx });
  });

  return (
    <ModalPortal>
      <div
        className="modal-overlay"
        onClick={onClose}
        style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(9, 9, 11, 0.55)',
          zIndex: 1040,
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'center',
          padding: '1rem',
          paddingTop: 'clamp(3rem, 12vh, 7rem)',
        }}
      >
      <div
        className="animate-slide-up"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '540px',
          background: 'var(--bg-panel)',
          border: '1px solid var(--border)',
          borderRadius: '14px',
          boxShadow: 'var(--shadow-xl)',
          overflow: 'hidden',
        }}
      >
        {/* Search Input */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            padding: '12px 14px',
            borderBottom: '1px solid var(--border)',
          }}
        >
          <Search size={17} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ketik nama menu atau aksi... (misal: Produk, Neraca, Kasir)"
            style={{
              flex: 1,
              border: 'none',
              outline: 'none',
              background: 'transparent',
              color: 'var(--text-main)',
              fontSize: '0.9rem',
              fontFamily: 'inherit',
            }}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--text-muted)',
                cursor: 'pointer',
                display: 'flex',
                padding: '2px',
              }}
            >
              <X size={15} />
            </button>
          )}
          <kbd className="ui-kbd">ESC</kbd>
        </div>

        {/* Results */}
        <div style={{ maxHeight: '360px', overflowY: 'auto', padding: '8px' }}>
          {groupedDisplay.length === 0 ? (
            <div
              style={{
                padding: '2.5rem 1rem',
                textAlign: 'center',
                color: 'var(--text-muted)',
                fontSize: '0.875rem',
              }}
            >
              Menu tidak ditemukan untuk &ldquo;{query}&rdquo;.
            </div>
          ) : (
            groupedDisplay.map((grp) => (
              <div key={grp.label} style={{ marginBottom: '8px' }}>
                <div
                  style={{
                    padding: '4px 10px',
                    fontSize: '0.7rem',
                    fontWeight: 600,
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                    color: 'var(--text-muted)',
                  }}
                >
                  {grp.label}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  {grp.items.map((item) => {
                    const isSelected = item.globalIdx === activeIndex;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => setActiveIndex(item.globalIdx)}
                        onClick={() => {
                          if (item.type === 'nav') {
                            onNavigate(item.path);
                            onClose();
                          } else if (item.action) {
                            item.action();
                          }
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          width: '100%',
                          padding: '9px 10px',
                          borderRadius: '8px',
                          border: 'none',
                          background: isSelected ? 'var(--bg-hover)' : 'transparent',
                          color: isSelected ? 'var(--text-main)' : 'var(--text-secondary)',
                          fontSize: '0.86rem',
                          fontWeight: isSelected ? 600 : 500,
                          cursor: 'pointer',
                          textAlign: 'left',
                        }}
                      >
                        <span style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <span style={{ color: isSelected ? 'var(--accent)' : 'var(--text-muted)', display: 'flex' }}>
                            {item.icon}
                          </span>
                          {item.name}
                        </span>
                        {isSelected && <CornerDownLeft size={14} style={{ color: 'var(--text-muted)' }} />}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer Hint */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '8px 14px',
            borderTop: '1px solid var(--border)',
            background: 'var(--bg-subtle)',
            fontSize: '0.74rem',
            color: 'var(--text-muted)',
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span><kbd className="ui-kbd">↑</kbd> <kbd className="ui-kbd">↓</kbd> Navigasi</span>
            <span><kbd className="ui-kbd">↵</kbd> Buka</span>
          </span>
          <span>Navigasi Cepat</span>
        </div>
        </div>
      </div>
    </ModalPortal>
  );
};

export default CommandMenu;
