/**
 * Builds the script tag a merchant pastes into their website. Mirrors what the widget reads in
 * src/widget/config.ts (data-* options), leaving out anything that is just the default.
 */

import { DEFAULT_OFFSET_PX, DEFAULT_POSITION, MAX_OFFSET_PX, parsePosition, type ButtonPosition } from '@/widget/floating-position';
import { DEFAULT_PLACEMENT, parsePlacement, type ButtonPlacement } from '@/widget/placement';

export type SnippetLanguage = 'auto' | 'en' | 'hi' | 'ar';

export interface SnippetOptions {
  appUrl: string;
  publicKey: string;
  lang?: SnippetLanguage;
  color?: string;
  label?: string;
  views?: 'single' | 'multi';
  target?: string;
  /** 'inline' puts the button under the store's Buy buttons; only written when it is not the default. */
  placement?: ButtonPlacement;
  /** Corner of the floating button; only written when it is not the default. */
  position?: ButtonPosition;
  /** Pixels the floating button is lifted from the bottom; only written when it is not the default. */
  offset?: number;
  productImage?: string;
}

const DEFAULT_COLOR = '#111111';
const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const LANGUAGES: readonly string[] = ['en', 'hi', 'ar'];
const MAX_LABEL_LENGTH = 40;

const escapeAttribute = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function buildInstallSnippet({
  appUrl,
  publicKey,
  lang,
  color,
  label,
  views,
  target,
  placement,
  position,
  offset,
  productImage,
}: SnippetOptions): string {
  const options: [string, string][] = [['data-shop-key', publicKey]];

  if (lang && LANGUAGES.includes(lang)) options.push(['data-lang', lang]);
  if (color && HEX_COLOR.test(color) && color.toLowerCase() !== DEFAULT_COLOR) options.push(['data-color', color]);
  if (label?.trim()) options.push(['data-label', label.trim().slice(0, MAX_LABEL_LENGTH)]);
  if (views === 'single') options.push(['data-views', 'single']);
  if (target?.trim()) options.push(['data-target', target.trim()]);
  if (placement && parsePlacement(placement) !== DEFAULT_PLACEMENT) options.push(['data-placement', parsePlacement(placement)]);
  // Checked at run time too: a value that is not a known corner would only produce a snippet that silently does nothing.
  if (position && parsePosition(position) !== DEFAULT_POSITION) options.push(['data-position', parsePosition(position)]);
  if (offset !== undefined && Number.isInteger(offset) && offset >= 0 && offset <= MAX_OFFSET_PX && offset !== DEFAULT_OFFSET_PX) {
    options.push(['data-offset', String(offset)]);
  }
  if (productImage?.trim()) options.push(['data-product-image', productImage.trim()]);

  const attributes = options.map(([name, value]) => `${name}="${escapeAttribute(value)}"`);
  const source = `src="${escapeAttribute(appUrl.replace(/\/+$/, ''))}/widget.js"`;

  return attributes.length === 1
    ? `<script async ${source} ${attributes[0]}></script>`
    : `<script async ${source}\n  ${attributes.join('\n  ')}></script>`;
}
