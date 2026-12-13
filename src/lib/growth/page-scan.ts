import { normalizeEmail } from './leads';

/** Reads a store's homepage and robots.txt as plain text. Nothing here runs or trusts the page's own code. */

export interface HomepageScan {
  isShopify: boolean;
  title: string | null;
  emails: string[];
  contactPath: string | null;
}

const MAX_TITLE = 200;
const MAX_EMAILS = 10;
const EMAIL_IN_TEXT = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
const HREF = /href\s*=\s*["']([^"'#]+)["']/gi;
const SHOPIFY_MARKERS = /cdn\.shopify\.com|Shopify\.theme|\.myshopify\.com/i;
// Free mail providers a small brand may use; any other outside domain is a script, a tracker or a stranger
const COMMON_PROVIDERS = new Set(['gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'hotmail.co.uk', 'live.com', 'live.co.uk', 'yahoo.com', 'yahoo.co.uk', 'icloud.com', 'me.com', 'btinternet.com', 'protonmail.com', 'proton.me']);
const ENTITIES: Record<string, string> = { '&amp;': '&', '&quot;': '"', '&#39;': "'", '&apos;': "'", '&lt;': '<', '&gt;': '>', '&nbsp;': ' ' };

const decode = (text: string) => text.replace(/&(amp|quot|#39|apos|lt|gt|nbsp);/g, entity => ENTITIES[entity] ?? entity);
const bareHost = (host: string) => host.toLowerCase().replace(/^www\./, '');

function storeEmails(html: string, domain: string): string[] {
  const found = (html.match(EMAIL_IN_TEXT) ?? []).flatMap(raw => {
    const email = normalizeEmail(raw);
    if (!email) return [];
    const host = email.split('@')[1];
    return host === domain || host.endsWith(`.${domain}`) || COMMON_PROVIDERS.has(host) ? [email] : [];
  });
  return [...new Set(found)].slice(0, MAX_EMAILS);
}

function contactPathOf(html: string, domain: string): string | null {
  for (const [, href] of html.matchAll(HREF)) {
    let url: URL;
    try {
      url = new URL(decode(href), `https://${domain}/`);
    } catch {
      continue;
    }
    if ((url.protocol === 'https:' || url.protocol === 'http:') && bareHost(url.hostname) === domain && /contact/i.test(url.pathname)) return url.pathname;
  }
  return null;
}

export function scanHomepage(html: string, domain: string): HomepageScan {
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
  const cleanTitle = title ? decode(title).replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE) : '';
  return {
    isShopify: SHOPIFY_MARKERS.test(html),
    title: cleanTitle || null,
    emails: storeEmails(html, domain),
    contactPath: contactPathOf(html, domain),
  };
}

/** Addresses only, for the contact page. */
export const emailsOnPage = (html: string, domain: string): string[] => storeEmails(html, domain);

export const RESEARCH_USER_AGENT_TOKEN = 'mirraeresearch';

interface Rule {
  allow: boolean;
  pattern: RegExp;
  length: number;
}

const toPattern = (path: string) =>
  new RegExp(`^${path.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$')}`);

/** A robots.txt checker: the group naming us wins over "*", and the longest matching rule decides (Allow on a tie). */
export function parseRobots(text: string): (path: string) => boolean {
  const groups: { agents: string[]; rules: Rule[] }[] = [];
  let current: { agents: string[]; rules: Rule[] } | null = null;
  let lastWasAgent = false;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    const match = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (!match) continue;
    const [, key, value] = match;
    const field = key.toLowerCase();
    if (field === 'user-agent') {
      if (!lastWasAgent || !current) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current || (field !== 'allow' && field !== 'disallow') || value === '') continue;
    current.rules.push({ allow: field === 'allow', pattern: toPattern(value), length: value.length });
  }

  const ours = groups.filter(group => group.agents.some(agent => agent.includes(RESEARCH_USER_AGENT_TOKEN)));
  const rules = (ours.length > 0 ? ours : groups.filter(group => group.agents.includes('*'))).flatMap(group => group.rules);

  return (path: string) => {
    const best = rules
      .filter(rule => rule.pattern.test(path))
      .sort((a, b) => b.length - a.length || Number(b.allow) - Number(a.allow))[0];
    return best ? best.allow : true;
  };
}
