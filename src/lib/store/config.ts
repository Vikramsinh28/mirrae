import { z } from 'zod';

import { sizeChartSchema } from './size';
import { THEME_NAMES } from './themes';

/** Everything a merchant can change about their store page. Stored as JSON on the shop. */

export const FONTS = ['chunky', 'bubbly', 'editorial', 'retro', 'clean'] as const;
export const CARD_STYLES = ['sticker', 'soft', 'polaroid', 'sharp'] as const;
export const HERO_STYLES = ['big', 'banner', 'minimal'] as const;
export const LANGUAGES = ['en', 'hi', 'ar'] as const;

const HEX_COLOR = /^#[0-9a-f]{6}$/;
const INSTAGRAM = /^[a-z0-9._]{0,30}$/i;
const INDIAN_MOBILE = /^[6-9]\d{9}$/;
const INTERNATIONAL = /^[1-9]\d{7,14}$/;

/** "+" and digits with the country code; '' when empty and null when it is not a phone number. Safe to run again on its own result. */
export function normalizeWhatsapp(input: string): string | null {
  const text = input.trim();
  if (!text) return '';
  if (/[^\d+\s()-]/.test(text)) return null;

  const digits = text.replace(/\D/g, '');
  if (!text.startsWith('+') && INDIAN_MOBILE.test(digits)) return `+91${digits}`;
  return INTERNATIONAL.test(digits) ? `+${digits}` : null;
}

const text = (max: number) => z.string().trim().max(max);
const color = z.string().trim().toLowerCase().regex(HEX_COLOR, 'Use a colour like #ff5ad0').nullable();

const whatsapp = z.string().max(30).transform((value, context) => {
  const number = normalizeWhatsapp(value);
  if (number !== null) return number;
  context.addIssue({ code: z.ZodIssueCode.custom, message: 'Enter the WhatsApp number with its country code, like +91 98765 43210' });
  return z.NEVER;
});

const instagram = z
  .string()
  .trim()
  .transform(value => value.replace(/^@/, ''))
  .pipe(z.string().regex(INSTAGRAM, 'Enter just the Instagram name, like riya.styles'));

const fields = {
  theme: z.enum(THEME_NAMES),
  accent: color,
  background: color,
  font: z.enum(FONTS),
  cardStyle: z.enum(CARD_STYLES),
  heroStyle: z.enum(HERO_STYLES),
  mobileColumns: z.union([z.literal(1), z.literal(2)]),
  motion: z.boolean(),
  headline: text(60),
  tagline: text(140),
  marquee: text(120),
  tryLabel: text(24),
  orderLabel: text(30),
  whatsapp,
  instagram,
  showNames: z.boolean(),
  showPrices: z.boolean(),
  showCategories: z.boolean(),
  language: z.enum(LANGUAGES),
  views: z.enum(['single', 'multi']),
  // Null hides "Find my size" on the store.
  sizeChart: sizeChartSchema.nullable(),
};

/** A change from the merchant: only the fields they sent, every one checked. */
export const storeConfigPatchSchema = z
  .object(fields)
  .partial()
  .strict()
  .refine(patch => Object.keys(patch).length > 0, 'Nothing to change');

export type StoreConfigPatch = z.infer<typeof storeConfigPatchSchema>;
export type StoreSettings = z.infer<z.ZodObject<typeof fields>>;

/** Settings plus the pictures, which only the upload routes can set. */
export interface StoreConfig extends StoreSettings {
  logoKey: string | null;
  coverKey: string | null;
}

export const DEFAULT_STORE_CONFIG: StoreConfig = {
  theme: 'bubblegum',
  accent: null,
  background: null,
  font: 'chunky',
  cardStyle: 'sticker',
  heroStyle: 'big',
  mobileColumns: 2,
  motion: true,
  headline: '',
  tagline: 'Pick a fit, add your photo, see it on you.',
  marquee: 'new drop ✦ try it on you ✦ order on WhatsApp',
  tryLabel: 'Try it on',
  orderLabel: 'Order on WhatsApp',
  whatsapp: '',
  instagram: '',
  showNames: true,
  showPrices: true,
  showCategories: true,
  language: 'en',
  views: 'single',
  sizeChart: null,
  logoKey: null,
  coverKey: null,
};

/** Reads stored JSON: anything missing or no longer valid falls back to its default, field by field. */
export function parseStoreConfig(stored: unknown): StoreConfig {
  const source = (stored && typeof stored === 'object' ? stored : {}) as Record<string, unknown>;

  const settings = Object.fromEntries(
    Object.entries(fields).map(([name, schema]) => {
      const parsed = schema.safeParse(source[name]);
      return [name, parsed.success ? parsed.data : DEFAULT_STORE_CONFIG[name as keyof StoreSettings]];
    })
  ) as StoreSettings;

  const key = (value: unknown) => (typeof value === 'string' && value ? value : null);
  return { ...settings, logoKey: key(source.logoKey), coverKey: key(source.coverKey) };
}
