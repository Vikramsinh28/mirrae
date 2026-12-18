import { DEFAULT_STORE_CONFIG, normalizeWhatsapp, parseStoreConfig, storeConfigPatchSchema } from './config';
import { slugify, isValidSlug } from './slug';
import { contrastRatio, resolveTheme, THEMES } from './themes';
import { whatsappOrderLink } from './whatsapp';

describe('parseStoreConfig', () => {
  test('gives the defaults for a store that has saved nothing', () => {
    expect(parseStoreConfig(null)).toEqual(DEFAULT_STORE_CONFIG);
  });

  test('one bad stored value falls back on its own and keeps the good ones', () => {
    const result = parseStoreConfig({ theme: 'midnight', font: 'comic', accent: 'red; }', tagline: 'hello' });

    expect(result).toMatchObject({ theme: 'midnight', font: DEFAULT_STORE_CONFIG.font, accent: null, tagline: 'hello' });
  });
});

describe('size chart in the settings', () => {
  const sizeChart = { unit: 'in', rows: [{ size: 'M', chest: 38, waist: null, weight: null }] };

  test('is saved, read back and removable', () => {
    expect(storeConfigPatchSchema.parse({ sizeChart })).toEqual({ sizeChart });
    expect(parseStoreConfig({ sizeChart }).sizeChart).toEqual(sizeChart);
    expect(storeConfigPatchSchema.parse({ sizeChart: null })).toEqual({ sizeChart: null });
  });
});

describe('storeConfigPatchSchema', () => {
  test.each([{ accent: 'url(x)' }, { theme: 'nope' }, { logoKey: 'catalog/x' }, { unknown: 1 }, { instagram: 'a b' }, {}])(
    'refuses %p',
    patch => {
      expect(storeConfigPatchSchema.safeParse(patch).success).toBe(false);
    }
  );

  test('keeps only what was sent', () => {
    expect(storeConfigPatchSchema.parse({ accent: '#FF00AA', whatsapp: '+91 98765 43210' })).toEqual({
      accent: '#ff00aa',
      whatsapp: '+919876543210',
    });
  });

  test('an @ in front of the instagram name is dropped', () => {
    expect(storeConfigPatchSchema.parse({ instagram: '@riya.styles' })).toEqual({ instagram: 'riya.styles' });
  });
});

describe('normalizeWhatsapp', () => {
  test.each([
    ['98765 43210', '+919876543210'],
    ['+44 7700 900123', '+447700900123'],
    ['+65 9123 4567', '+6591234567'],
    ['', ''],
  ])('%p becomes %p', (input, expected) => {
    expect(normalizeWhatsapp(input)).toBe(expected);
  });

  test.each(['98765 43210', '+65 9123 4567', '+1 415 555 0100'])('reading a saved %p again does not change it', input => {
    const saved = normalizeWhatsapp(input) as string;

    expect(normalizeWhatsapp(saved)).toBe(saved);
    expect(parseStoreConfig({ whatsapp: saved }).whatsapp).toBe(saved);
  });

  test.each(['07700900123', '12345', 'call me', '1'.repeat(16)])('rejects %p', input => {
    expect(normalizeWhatsapp(input)).toBeNull();
  });
});

describe('slug', () => {
  test('makes a link name from a shop name', () => {
    expect(slugify('  Riya’s Boutique!! ')).toBe('riyas-boutique');
  });

  test('a name with no latin letters gives an empty slug so the merchant types one', () => {
    expect(slugify('रिया')).toBe('');
  });

  test.each(['riya', 'riya-boutique-2'])('accepts %p', slug => expect(isValidSlug(slug)).toBe(true));

  test.each(['ab', '-riya', 'riya-', 'Riya', 'a b', 'a'.repeat(41), 'admin', 'mirrae', 'mirrae-support', 'official-mirrae'])('rejects %p', slug =>
    expect(isValidSlug(slug)).toBe(false)
  );
});

describe('themes', () => {
  test.each(Object.keys(THEMES))('%s is readable', name => {
    const theme = resolveTheme({ ...DEFAULT_STORE_CONFIG, theme: name as keyof typeof THEMES });

    expect(contrastRatio(theme.ink, theme.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(theme.ink, theme.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(theme.onAccent, theme.accent)).toBeGreaterThanOrEqual(4.5);
  });

  test.each(['#c8ff3d', '#ffffff', '#111111', '#7c3aed', '#ff5c8a', '#808080'])(
    'text on a custom accent %s stays readable',
    accent => {
      const theme = resolveTheme({ ...DEFAULT_STORE_CONFIG, accent });

      expect(contrastRatio(theme.onAccent, theme.accent)).toBeGreaterThanOrEqual(4.5);
    }
  );

  test.each(['#000000', '#ffffff', '#0b3d2e', '#ffd6e8', '#777777'])('text on a custom background %s stays readable', background => {
    const theme = resolveTheme({ ...DEFAULT_STORE_CONFIG, background });

    expect(contrastRatio(theme.ink, theme.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(theme.ink, theme.surface)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('whatsappOrderLink', () => {
  test('adds the size when the customer has one', () => {
    const link = whatsappOrderLink('+919876543210', { name: 'Kurta', size: 'M' }, 'u');

    expect(decodeURIComponent(link.split('text=')[1])).toBe('Hi! I want to order: Kurta\nSize: M\nu');
  });

  test('wa.me takes the number without its plus', () => {
    expect(whatsappOrderLink('+6591234567', { name: 'x' }, 'u').startsWith('https://wa.me/6591234567?')).toBe(true);
  });

  test('writes the message for the customer', () => {
    const link = whatsappOrderLink('919876543210', { name: 'Red kurta & dupatta', priceLabel: '₹999' }, 'https://mirrae.org/s/riya');

    expect(link.startsWith('https://wa.me/919876543210?text=')).toBe(true);
    expect(decodeURIComponent(link.split('text=')[1])).toBe('Hi! I want to order: Red kurta & dupatta (₹999)\nhttps://mirrae.org/s/riya');
  });
});
