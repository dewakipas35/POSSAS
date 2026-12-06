import React, { memo } from 'react';
import { Coffee, Plus } from 'lucide-react';

const ProductCard = memo(({ product, categoryName, cartQty = 0, onAdd }) => {
  const isOutOfStock = product.stock <= 0;
  const isLowStock = !isOutOfStock && product.stock <= 5;

  const stockBadgeStyle = isOutOfStock
    ? {
        background: 'var(--danger)',
        color: '#ffffff',
      }
    : isLowStock
    ? {
        background: '#f59e0b',
        color: '#ffffff',
      }
    : {
        background: 'var(--success)',
        color: '#ffffff',
      };

  return (
    <div
      role="button"
      tabIndex={isOutOfStock ? -1 : 0}
      aria-disabled={isOutOfStock}
      onClick={() => !isOutOfStock && onAdd(product)}
      onKeyDown={(e) => {
        if (!isOutOfStock && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onAdd(product);
        }
      }}
      className={`pos-product-card ${isOutOfStock ? 'out-of-stock' : ''} ${cartQty > 0 ? 'in-cart' : ''}`}
    >
      {/* Product Image Area (4:3) */}
      <div className="pos-product-thumb">
        {product.image ? (
          <img
            src={product.image}
            alt={product.name}
            loading="lazy"
            decoding="async"
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              filter: isOutOfStock ? 'grayscale(100%)' : 'none',
            }}
          />
        ) : (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '4px',
              color: 'var(--text-muted)',
            }}
          >
            <Coffee size={28} strokeWidth={1.75} style={{ opacity: 0.5 }} />
          </div>
        )}

        {/* Quantity in Cart Badge (Top-Left) */}
        {cartQty > 0 && (
          <span
            className="tabular-nums"
            style={{
              position: 'absolute',
              top: '6px',
              left: '6px',
              background: 'var(--accent)',
              color: 'var(--accent-foreground)',
              borderRadius: '6px',
              padding: '2px 7px',
              fontSize: '0.72rem',
              fontWeight: 700,
              lineHeight: 1.35,
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            {cartQty}x
          </span>
        )}

        {/* Stock Status Badge (Top-Right) */}
        <span
          className="tabular-nums"
          style={{
            position: 'absolute',
            top: '6px',
            right: '6px',
            borderRadius: '6px',
            padding: '2px 7px',
            fontSize: '0.68rem',
            fontWeight: 700,
            lineHeight: 1.35,
            ...stockBadgeStyle,
          }}
        >
          {isOutOfStock ? 'Habis' : `Stok ${product.stock}`}
        </span>
      </div>

      {/* Category Caption */}
      {categoryName && (
        <div
          style={{
            fontSize: '0.7rem',
            fontWeight: 500,
            color: 'var(--text-muted)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            marginBottom: '2px',
          }}
        >
          {categoryName}
        </div>
      )}

      {/* Product Name (Max 2 lines) */}
      <h3
        style={{
          margin: '0 0 0.45rem 0',
          fontSize: '0.86rem',
          fontWeight: 600,
          color: 'var(--text-main)',
          lineHeight: 1.35,
          display: '-webkit-box',
          WebkitLineClamp: 2,
          WebkitBoxOrient: 'vertical',
          overflow: 'hidden',
          minHeight: '2.32rem',
        }}
      >
        {product.name}
      </h3>

      {/* Price & Quick Add Button */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '6px',
          marginTop: 'auto',
          paddingTop: '4px',
          borderTop: '1px solid var(--border)',
        }}
      >
        <span
          className="pos-price"
          style={{
            fontWeight: 700,
            fontSize: '0.92rem',
            color: isOutOfStock ? 'var(--text-muted)' : 'var(--text-main)',
            letterSpacing: '-0.01em',
          }}
        >
          Rp {Number(product.price).toLocaleString('id-ID')}
        </span>

        <span
          aria-hidden="true"
          style={{
            width: '26px',
            height: '26px',
            borderRadius: '7px',
            background: isOutOfStock
              ? 'var(--bg-hover)'
              : cartQty > 0
              ? 'var(--accent)'
              : 'var(--accent-soft)',
            color: isOutOfStock
              ? 'var(--text-muted)'
              : cartQty > 0
              ? 'var(--accent-foreground)'
              : 'var(--accent)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <Plus size={15} />
        </span>
      </div>
    </div>
  );
});

ProductCard.displayName = 'ProductCard';

export default ProductCard;
