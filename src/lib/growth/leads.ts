/** Pure rules for lead data: one normalised form for websites and emails, so duplicates and do-not-contact matches are exact. */

export type LeadContactKind = 'BUSINESS' | 'PERSONAL';

const MAX_DOMAIN_LENGTH = 253;
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const TOP_LEVEL = /^[a-z]{2,63}$/;
const EMAIL = /^([^\s@]+)@([^\s@]+)$/;

// Role addresses a business publishes for enquiries. Compared without dots, dashes and underscores.
const BUSINESS_ROLES = new Set([
  'info', 'hello', 'hi', 'contact', 'contactus', 'sales', 'enquiries', 'enquiry', 'inquiries', 'inquiry', 'support', 'help',
  'team', 'shop', 'store', 'customerservice', 'customerservices', 'customercare', 'care', 'office', 'admin', 'orders',
  'wholesale', 'press', 'studio', 'mail', 'partnerships', 'marketing',
]);

/** The hostname of a website address, lower case and without "www.", or null if it is not a public domain name. */
export function normalizeDomain(input: string): string | null {
  const trimmed = input.trim().toLowerCase();
  if (!trimmed || /\s/.test(trimmed)) return null;

  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (url.username || url.password || url.port) return null;

  const host = url.hostname.replace(/\.$/, '').replace(/^www\./, '');
  if (host.length > MAX_DOMAIN_LENGTH) return null;

  const labels = host.split('.');
  if (labels.length < 2 || !labels.every(label => LABEL.test(label))) return null;
  // An all-letter last label rules out IP addresses
  if (!TOP_LEVEL.test(labels[labels.length - 1])) return null;
  return host;
}

/** A trimmed, lower-case email address, or null if it is not one. */
export function normalizeEmail(input: string): string | null {
  const match = EMAIL.exec(input.trim().toLowerCase());
  if (!match) return null;
  const domain = normalizeDomain(match[2]);
  // normalizeDomain drops "www.", which an address never has; a changed domain means it was not a plain host
  return domain === match[2] ? `${match[1]}@${domain}` : null;
}

/** Role addresses (info@, hello@) are preferred: they are meant for enquiries and are not a named person. */
export function contactKindOf(email: string): LeadContactKind {
  const local = email.split('@')[0].replace(/[._-]/g, '');
  return BUSINESS_ROLES.has(local) ? 'BUSINESS' : 'PERSONAL';
}

/** A two-letter country code in upper case ("uk" is read as GB), or null. */
export function normalizeCountry(input: string): string | null {
  const code = input.trim().toUpperCase();
  const iso = code === 'UK' ? 'GB' : code;
  return /^[A-Z]{2}$/.test(iso) ? iso : null;
}

/** A store on a myshopify.com address is on Shopify; anything else is unknown until researched. */
export const platformOfDomain = (domain: string): 'SHOPIFY' | 'UNKNOWN' => (domain.endsWith('.myshopify.com') ? 'SHOPIFY' : 'UNKNOWN');
