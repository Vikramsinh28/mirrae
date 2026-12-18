'use client';

import { Instagram, MessageCircle } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';

import { resolveTheme } from '@/lib/store/themes';
import { whatsappChatLink } from '@/lib/store/whatsapp';

import { storeFontVariables } from './fonts';
import styles from './StoreFront.module.css';
import { StoreHero } from './StoreHero';
import { StoreProductGrid } from './StoreProductGrid';
import type { StoreFrontData, StoreFrontProduct } from './types';

interface StoreFrontProps {
  store: StoreFrontData;
  /** Absent in the editor's preview, where nothing should start a try-on. */
  onTry?: (product: StoreFrontProduct) => void;
  preview?: boolean;
  /** The size the customer chose, and how to open "Find my size". */
  size?: string | null;
  onFindSize?: () => void;
  /** Dialogs drawn inside the page, so they take the store's colours. */
  children?: ReactNode;
}

function themeStyle(store: StoreFrontData): CSSProperties {
  const theme = resolveTheme(store.config);
  return {
    '--bg': theme.bg,
    '--surface': theme.surface,
    '--ink': theme.ink,
    '--accent': theme.accent,
    '--on-accent': theme.onAccent,
    '--pop': theme.pop,
    '--on-pop': theme.onPop,
    '--cols': store.config.mobileColumns,
  } as CSSProperties;
}

function Marquee({ text }: { text: string }) {
  const run = Array.from({ length: 6 }, () => text).join(' ✦ ');
  return (
    <div className={styles.marquee} aria-hidden="true">
      <div>
        <span>{run} ✦ </span>
        <span>{run} ✦ </span>
      </div>
    </div>
  );
}

/** The store page a customer sees. The editor renders this same component, so its preview cannot drift. */
export function StoreFront({ store, onTry, preview = false, size, onFindSize, children }: StoreFrontProps) {
  const { config, name, logoUrl } = store;
  const links = [
    config.instagram && { label: 'Instagram', href: `https://instagram.com/${config.instagram}`, Icon: Instagram },
    config.whatsapp && { label: 'WhatsApp', href: whatsappChatLink(config.whatsapp), Icon: MessageCircle },
  ].filter(Boolean) as { label: string; href: string; Icon: typeof Instagram }[];

  return (
    <div
      className={`${styles.root} ${storeFontVariables}`}
      style={themeStyle(store)}
      data-font={config.font}
      data-card={config.cardStyle}
      data-motion={config.motion ? 'on' : 'off'}
      data-preview={preview ? '' : undefined}
    >
      <div className={styles.blobs} aria-hidden="true" />
      {config.marquee && <Marquee text={config.marquee} />}

      <div className={styles.page}>
        <header className={styles.top}>
          <span className={styles.brand}>
            {logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- signed storage links change on every load
              <img src={logoUrl} alt="" className={styles.logo} />
            ) : (
              <span className={styles.logo} aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>
            )}
            <span className={styles.brandName}>{name}</span>
          </span>
          <span className={styles.links}>
            {links.map(({ label, href, Icon }) => (
              <a key={label} href={preview ? undefined : href} target="_blank" rel="noopener noreferrer" aria-label={label} className={styles.round}>
                <Icon size={18} />
              </a>
            ))}
          </span>
        </header>

        <main>
          {store.open ? (
            <>
              <StoreHero store={store} />
              {config.sizeChart && (
                <div className={styles.sizeBar}>
                  <button type="button" className={styles.chip} onClick={onFindSize}>
                    {size ? `Your size: ${size} · change` : '✦ Find my size'}
                  </button>
                </div>
              )}
              <StoreProductGrid mySize={size} store={store} onTry={onTry} />
            </>
          ) : (
            <p className={styles.empty}>This store is taking a little break. Come back soon ✦</p>
          )}
        </main>

        <footer className={styles.footer}>
          <p>Try-on pictures are a preview, not a size guarantee. Your photo is deleted after each try-on.</p>
          <p>
            Made with <a href={preview ? undefined : '/'}>Mirrae</a> · <a href={preview ? undefined : '/privacy-policy'}>Privacy</a>
          </p>
        </footer>
      </div>
      {children}
    </div>
  );
}
