import type { StoreSettings } from '@/lib/store/config';

/** The words the editor shows for each choice. */

export const FONT_LABELS: Record<StoreSettings['font'], string> = {
  chunky: 'Chunky',
  bubbly: 'Bubbly',
  editorial: 'Editorial',
  retro: 'Retro',
  clean: 'Clean',
};

export const CARD_LABELS: Record<StoreSettings['cardStyle'], string> = {
  sticker: 'Sticker',
  soft: 'Soft',
  polaroid: 'Polaroid',
  sharp: 'Sharp',
};

export const HERO_LABELS: Record<StoreSettings['heroStyle'], string> = {
  big: 'Big words',
  banner: 'Cover photo',
  minimal: 'Minimal',
};

export const LANGUAGE_LABELS: Record<StoreSettings['language'], string> = { en: 'English', hi: 'Hindi', ar: 'Arabic' };

type TextSetting = 'headline' | 'tagline' | 'marquee' | 'tryLabel' | 'orderLabel' | 'whatsapp' | 'instagram';

export const TEXT_FIELDS: { field: TextSetting; label: string; placeholder: string; maxLength: number; hint?: string }[] = [
  { field: 'headline', label: 'Big headline', placeholder: 'Your shop name', maxLength: 60 },
  { field: 'tagline', label: 'Line under it', placeholder: 'What makes your clothes special', maxLength: 140 },
  { field: 'marquee', label: 'Scrolling strip', placeholder: 'Leave empty to hide', maxLength: 120 },
  { field: 'tryLabel', label: 'Try button', placeholder: 'Try it on', maxLength: 24 },
  { field: 'whatsapp', label: 'WhatsApp number for orders', placeholder: '+91 98765 43210', maxLength: 30, hint: 'With country code. Leave empty to hide the order button.' },
  { field: 'orderLabel', label: 'Order button', placeholder: 'Order on WhatsApp', maxLength: 30 },
  { field: 'instagram', label: 'Instagram', placeholder: 'riya.styles', maxLength: 31 },
];
