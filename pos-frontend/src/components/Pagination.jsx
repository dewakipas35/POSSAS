import React from 'react';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import CustomSelect from './CustomSelect';

export const PaginationTop = ({
  currentPage = 1,
  totalItems = 0,
  itemsPerPage = 10,
  onPageChange,
  onItemsPerPageChange,
  itemsPerPageOptions = [10, 25, 50, 100],
  label = 'data',
  showItemsPerPage = true,
  style = {}
}) => {
  const startItem = totalItems === 0 ? 0 : (currentPage - 1) * itemsPerPage + 1;
  const endItem = Math.min(totalItems, currentPage * itemsPerPage);

  const handlePerPageChange = (e) => {
    const newLimit = Number(e.target.value);
    if (onItemsPerPageChange) {
      onItemsPerPageChange(newLimit);
    }
    if (onPageChange) {
      onPageChange(1); // Reset ke halaman 1
    }
  };

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '12px',
        padding: '12px 18px',
        borderBottom: '1px solid var(--border)',
        backgroundColor: 'var(--bg-panel)',
        borderRadius: 'var(--radius-lg) var(--radius-lg) 0 0',
        ...style
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
        {showItemsPerPage && onItemsPerPageChange && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ fontSize: '12.5px', color: 'var(--text-muted)', fontWeight: '500' }}>Tampilkan:</span>
            <CustomSelect
              value={itemsPerPage}
              onChange={handlePerPageChange}
              options={itemsPerPageOptions.map((opt) => ({
                value: opt,
                label: `${opt} / hal`
              }))}
              style={{ width: '120px' }}
            />
          </div>
        )}
      </div>

      <div style={{ fontSize: '12.5px', color: 'var(--text-muted)' }}>
        {totalItems === 0 ? (
          <span>Menampilkan <strong style={{ color: 'var(--text-main)' }}>0</strong> {label}</span>
        ) : (
          <span>Menampilkan <strong style={{ color: 'var(--text-main)' }}>{startItem}–{endItem}</strong> dari <strong style={{ color: 'var(--text-main)' }}>{totalItems}</strong> {label}</span>
        )}
      </div>
    </div>
  );
};

export const PaginationBottom = ({
  currentPage = 1,
  totalItems = 0,
  itemsPerPage = 10,
  onPageChange,
  style = {}
}) => {
  const totalPages = Math.max(1, Math.ceil(totalItems / itemsPerPage));

  if (totalItems === 0 || totalPages <= 1) return null;

  const getPageNumbers = () => {
    if (totalPages <= 4) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }

    const showLeftEllipsis = currentPage > 3;
    const showRightEllipsis = currentPage < totalPages - 2;

    if (!showLeftEllipsis && showRightEllipsis) {
      return [1, 2, 3, '...', totalPages];
    }

    if (showLeftEllipsis && !showRightEllipsis) {
      return [1, '...', totalPages - 2, totalPages - 1, totalPages];
    }

    return [1, '...', currentPage - 1, currentPage, currentPage + 1, '...', totalPages];
  };

  const pageNumbers = getPageNumbers();

  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'flex-end',
        alignItems: 'center',
        padding: '12px 18px',
        borderTop: '1px solid var(--border)',
        backgroundColor: 'var(--bg-panel)',
        borderRadius: '0 0 var(--radius-lg) var(--radius-lg)',
        ...style
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
        {/* Tombol Halaman Pertama (First) */}
        <button
          type="button"
          onClick={() => onPageChange(1)}
          disabled={currentPage === 1}
          title="Halaman Pertama"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '32px',
            height: '32px',
            borderRadius: '8px',
            border: '1px solid var(--border)',
            backgroundColor: 'var(--bg-input)',
            cursor: currentPage === 1 ? 'not-allowed' : 'pointer',
            color: 'var(--text-muted)',
            opacity: currentPage === 1 ? 0.35 : 1,
            transition: 'all 0.15s ease'
          }}
          onMouseEnter={(e) => {
            if (currentPage !== 1) {
              e.currentTarget.style.backgroundColor = 'var(--bg-hover)';
              e.currentTarget.style.color = 'var(--text-main)';
            }
          }}
          onMouseLeave={(e) => {
            if (currentPage !== 1) {
              e.currentTarget.style.backgroundColor = 'var(--bg-input)';
              e.currentTarget.style.color = 'var(--text-muted)';
            }
          }}
        >
          <ChevronsLeft size={15} />
        </button>

        {/* Tombol Halaman Sebelumnya (Prev) */}
        <button
          type="button"
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage === 1}
          title="Halaman Sebelumnya"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '32px',
            height: '32px',
            borderRadius: '8px',
            border: '1px solid var(--border)',
            backgroundColor: 'var(--bg-input)',
            cursor: currentPage === 1 ? 'not-allowed' : 'pointer',
            color: 'var(--text-muted)',
            opacity: currentPage === 1 ? 0.35 : 1,
            transition: 'all 0.15s ease'
          }}
          onMouseEnter={(e) => {
            if (currentPage !== 1) {
              e.currentTarget.style.backgroundColor = 'var(--bg-hover)';
              e.currentTarget.style.color = 'var(--text-main)';
            }
          }}
          onMouseLeave={(e) => {
            if (currentPage !== 1) {
              e.currentTarget.style.backgroundColor = 'var(--bg-input)';
              e.currentTarget.style.color = 'var(--text-muted)';
            }
          }}
        >
          <ChevronLeft size={15} />
        </button>

        {/* Angka Nomor Halaman */}
        {pageNumbers.map((item, idx) => {
          if (item === '...') {
            return (
              <span
                key={`ellipsis-${idx}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: '24px',
                  height: '32px',
                  color: 'var(--text-muted)',
                  fontSize: '12px',
                  userSelect: 'none'
                }}
              >
                •••
              </span>
            );
          }

          const isActive = item === currentPage;
          return (
            <button
              key={`page-${item}`}
              type="button"
              onClick={() => onPageChange(item)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minWidth: '32px',
                height: '32px',
                padding: '0 8px',
                borderRadius: '8px',
                fontSize: '12.5px',
                fontWeight: isActive ? '700' : '600',
                border: isActive ? '1px solid var(--accent)' : '1px solid var(--border)',
                backgroundColor: isActive ? 'var(--accent)' : 'var(--bg-input)',
                color: isActive ? '#ffffff' : 'var(--text-main)',
                cursor: 'pointer',
                boxShadow: isActive ? '0 2px 6px -1px rgba(59, 130, 246, 0.4)' : 'none',
                transition: 'all 0.15s ease'
              }}
              onMouseEnter={(e) => {
                if (!isActive) {
                  e.currentTarget.style.backgroundColor = 'var(--bg-hover)';
                  e.currentTarget.style.borderColor = 'var(--border-hover)';
                }
              }}
              onMouseLeave={(e) => {
                if (!isActive) {
                  e.currentTarget.style.backgroundColor = 'var(--bg-input)';
                  e.currentTarget.style.borderColor = 'var(--border)';
                }
              }}
            >
              {item}
            </button>
          );
        })}

        {/* Tombol Halaman Berikutnya (Next) */}
        <button
          type="button"
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage === totalPages}
          title="Halaman Berikutnya"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '32px',
            height: '32px',
            borderRadius: '8px',
            border: '1px solid var(--border)',
            backgroundColor: 'var(--bg-input)',
            cursor: currentPage === totalPages ? 'not-allowed' : 'pointer',
            color: 'var(--text-muted)',
            opacity: currentPage === totalPages ? 0.35 : 1,
            transition: 'all 0.15s ease'
          }}
          onMouseEnter={(e) => {
            if (currentPage !== totalPages) {
              e.currentTarget.style.backgroundColor = 'var(--bg-hover)';
              e.currentTarget.style.color = 'var(--text-main)';
            }
          }}
          onMouseLeave={(e) => {
            if (currentPage !== totalPages) {
              e.currentTarget.style.backgroundColor = 'var(--bg-input)';
              e.currentTarget.style.color = 'var(--text-muted)';
            }
          }}
        >
          <ChevronRight size={15} />
        </button>

        {/* Tombol Halaman Terakhir (Last) */}
        <button
          type="button"
          onClick={() => onPageChange(totalPages)}
          disabled={currentPage === totalPages}
          title="Halaman Terakhir"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '32px',
            height: '32px',
            borderRadius: '8px',
            border: '1px solid var(--border)',
            backgroundColor: 'var(--bg-input)',
            cursor: currentPage === totalPages ? 'not-allowed' : 'pointer',
            color: 'var(--text-muted)',
            opacity: currentPage === totalPages ? 0.35 : 1,
            transition: 'all 0.15s ease'
          }}
          onMouseEnter={(e) => {
            if (currentPage !== totalPages) {
              e.currentTarget.style.backgroundColor = 'var(--bg-hover)';
              e.currentTarget.style.color = 'var(--text-main)';
            }
          }}
          onMouseLeave={(e) => {
            if (currentPage !== totalPages) {
              e.currentTarget.style.backgroundColor = 'var(--bg-input)';
              e.currentTarget.style.color = 'var(--text-muted)';
            }
          }}
        >
          <ChevronsRight size={15} />
        </button>
      </div>
    </div>
  );
};

const Pagination = ({ position = 'bottom', ...props }) => {
  if (position === 'top') {
    return <PaginationTop {...props} />;
  }
  return <PaginationBottom {...props} />;
};

Pagination.Top = PaginationTop;
Pagination.Bottom = PaginationBottom;

export default Pagination;
