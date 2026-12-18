/** The part of a store's link after /s/. */

const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$/;
const RESERVED = new Set(['admin', 'api', 'app', 'mirrae', 'support', 'help', 'login', 'shop', 'store', 'shopify', 'official']);
const MAX_LENGTH = 40;

// Nobody else gets a link that looks like it is ours.
export const isValidSlug = (slug: string): boolean => SLUG.test(slug) && !RESERVED.has(slug) && !slug.includes('mirrae');

export const slugify = (name: string): string =>
  name
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_LENGTH)
    .replace(/-+$/, '');
