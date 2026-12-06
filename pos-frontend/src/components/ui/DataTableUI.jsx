import React from 'react';
import { Inbox } from 'lucide-react';

export const PageHeader = ({ title, description, actions, badge, style = {} }) => (
  <div className="page-header" style={style}>
    <div style={{ minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
        <h1 className="page-title">{title}</h1>
        {badge}
      </div>
      {description && <p className="page-subtitle">{description}</p>}
    </div>
    {actions && (
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
        {actions}
      </div>
    )}
  </div>
);

export const StatusBadge = ({
  variant = 'neutral',
  icon: Icon = null,
  dot = false,
  size = 'md',
  children,
  title,
  style = {},
  className = '',
}) => (
  <span
    className={`dt-badge dt-badge-${variant} ${size === 'sm' ? 'dt-badge-sm' : ''} ${className}`.trim()}
    title={title}
    style={style}
  >
    {dot && <span className="dt-badge-dot" aria-hidden="true" />}
    {Icon && <Icon size={size === 'sm' ? 11 : 13} style={{ flexShrink: 0 }} aria-hidden="true" />}
    <span>{children}</span>
  </span>
);

export const EmptyState = ({
  icon: Icon = Inbox,
  title = 'Belum ada data',
  description = '',
  action = null,
  colSpan = null,
}) => {
  const content = (
    <div
      style={{
        padding: '2.75rem 1.25rem',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        gap: '8px',
      }}
    >
      <div
        style={{
          width: '44px',
          height: '44px',
          borderRadius: '9999px',
          backgroundColor: 'var(--bg-subtle)',
          border: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--text-muted)',
          marginBottom: '2px',
        }}
      >
        <Icon size={20} />
      </div>
      <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-main)' }}>
        {title}
      </div>
      {description && (
        <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', maxWidth: '380px' }}>
          {description}
        </div>
      )}
      {action && <div style={{ marginTop: '6px' }}>{action}</div>}
    </div>
  );

  if (colSpan) {
    return (
      <tr>
        <td colSpan={colSpan} style={{ padding: 0, borderBottom: 'none' }}>
          {content}
        </td>
      </tr>
    );
  }
  return content;
};

export const TableSkeleton = ({ rows = 6, cols = 5 }) => (
  <>
    {Array.from({ length: rows }).map((_, rIdx) => (
      <tr key={`skeleton-row-${rIdx}`}>
        {Array.from({ length: cols }).map((__, cIdx) => (
          <td key={`skeleton-cell-${rIdx}-${cIdx}`}>
            <div
              className="dt-skeleton-bar"
              style={{
                width: cIdx === 0 ? '60%' : cIdx === cols - 1 ? '72px' : `${55 + ((rIdx * 17 + cIdx * 23) % 35)}%`,
                marginLeft: cIdx === cols - 1 ? 'auto' : undefined,
              }}
            />
          </td>
        ))}
      </tr>
    ))}
  </>
);
