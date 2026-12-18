'use client';

import { useState } from 'react';

import styles from './StoreFront.module.css';
import type { StoreFrontData, StoreFrontProduct } from './types';

const ALL = 'All';

function ProductCard({ product, store, index, onTry, mySize }: {
  product: StoreFrontProduct;
  store: StoreFrontData;
  index: number;
  onTry?: (product: StoreFrontProduct) => void;
  mySize?: string | null;
}) {
  const { config } = store;
  const sizes = product.sizes.map(label => ({ label, soldOut: product.soldOutSizes.includes(label) }));
  // Trying on something nobody can buy would cost the shop a credit for nothing.
  const soldOut = sizes.length > 0 && sizes.every(size => size.soldOut);
  const action = soldOut ? 'Sold out' : config.tryLabel || 'Try it on';
  const sizeWords = sizes.map(size => `${size.label}${size.soldOut ? ' sold out' : ''}`).join(', ');
  return (
    <li className={styles.card} style={{ animationDelay: `${Math.min(index, 11) * 45}ms` }}>
      <button
        type="button"
        className={styles.cardButton}
        disabled={soldOut}
        onClick={() => onTry?.(product)}
        aria-label={`${action}: ${product.name}${sizeWords ? `. Sizes: ${sizeWords}` : ''}`}
      >
        <span className={styles.picture}>
          {/* eslint-disable-next-line @next/next/no-img-element -- signed storage links change on every load */}
          <img src={product.imageUrl} alt={product.name} loading={index < 4 ? 'eager' : 'lazy'} />
          <span className={styles.tryPill}>{soldOut ? action : `✦ ${action}`}</span>
        </span>
        {(config.showNames || (config.showPrices && product.priceLabel) || sizes.length > 0) && (
          <span className={styles.meta}>
            {config.showNames && <span className={styles.productName}>{product.name}</span>}
            {config.showPrices && product.priceLabel && <span className={styles.price}>{product.priceLabel}</span>}
            {sizes.length > 0 && (
              <span className={styles.sizes}>
                {sizes.map(size => (
                  <span
                    key={size.label}
                    className={styles.size}
                    data-sold={size.soldOut}
                    data-mine={!size.soldOut && size.label.toLowerCase() === mySize?.toLowerCase()}
                  >
                    {size.label}
                  </span>
                ))}
              </span>
            )}
          </span>
        )}
      </button>
    </li>
  );
}

export function StoreProductGrid({ store, onTry, mySize }: {
  store: StoreFrontData;
  onTry?: (product: StoreFrontProduct) => void;
  mySize?: string | null;
}) {
  const [chosen, setChosen] = useState(ALL);
  const categories = [...new Set(store.products.map(product => product.category).filter((value): value is string => Boolean(value)))];
  const filtering = store.config.showCategories && categories.length > 0;
  // A category can disappear while it is chosen (the merchant's live preview): fall back to everything.
  const active = filtering && categories.includes(chosen) ? chosen : ALL;
  const shown = active === ALL ? store.products : store.products.filter(product => product.category === active);

  if (store.products.length === 0) {
    return <p className={styles.empty}>New drop loading… check back soon ✦</p>;
  }

  return (
    <>
      {filtering && (
        <nav className={styles.filters} aria-label="Categories">
          {[ALL, ...categories].map(category => (
            <button key={category} type="button" className={styles.chip} aria-pressed={category === active} onClick={() => setChosen(category)}>
              {category}
            </button>
          ))}
        </nav>
      )}
      <ul className={styles.grid}>
        {shown.map((product, index) => (
          <ProductCard key={product.id} product={product} store={store} index={index} onTry={onTry} mySize={mySize} />
        ))}
      </ul>
    </>
  );
}
