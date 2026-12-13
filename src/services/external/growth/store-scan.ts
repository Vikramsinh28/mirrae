import { summariseCatalogue, type CatalogueSummary } from '@/lib/growth/catalogue';
import { emailsOnPage, parseRobots, scanHomepage } from '@/lib/growth/page-scan';
import { fetchPublicText, PublicFetchError, type PublicFetchResult } from '@/lib/security/public-fetch';

/**
 * Looks at a store's public website politely: robots.txt, the homepage, a contact page it links to, and (Shopify
 * only) its public catalogue. At most four requests, a few seconds apart. A 403 or 429 stops at once and is never
 * retried around; whatever was found before it is kept.
 */

export const SCAN_GAP_MS = 5_000;
const CATALOGUE_PATH = '/products.json?limit=50';

export type ScanStatus = 'OK' | 'BLOCKED' | 'FAILED';

export interface StoreScan {
  status: ScanStatus;
  stopReason: string | null;
  isShopify: boolean | null;
  title: string | null;
  emails: { email: string; sourceUrl: string }[];
  catalogue: CatalogueSummary | null;
  sourceUrls: string[];
}

export interface ScanDeps {
  fetchText: (url: string) => Promise<PublicFetchResult>;
  sleep: (ms: number) => Promise<void>;
}

const defaultDeps: ScanDeps = { fetchText: url => fetchPublicText(url), sleep: ms => new Promise(resolve => setTimeout(resolve, ms)) };

class Stop extends Error {
  constructor(readonly status: Exclude<ScanStatus, 'OK'>, readonly reason: string) {
    super(reason);
  }
}

export async function scanStore(domain: string, deps: ScanDeps = defaultDeps): Promise<StoreScan> {
  const base = `https://${domain}`;
  const result: StoreScan = { status: 'OK', stopReason: null, isShopify: null, title: null, emails: [], catalogue: null, sourceUrls: [] };
  let requests = 0;

  // One request at a time, with a gap before every one after the first; refusals stop the whole scan
  const get = async (path: string) => {
    if (requests > 0) await deps.sleep(SCAN_GAP_MS);
    requests += 1;
    let response: PublicFetchResult;
    try {
      response = await deps.fetchText(`${base}${path}`);
    } catch (error) {
      throw new Stop('FAILED', error instanceof PublicFetchError ? error.reason : 'UNREACHABLE');
    }
    if (response.status === 403 || response.status === 429) throw new Stop('BLOCKED', `HTTP ${response.status}`);
    return response;
  };
  const addEmails = (emails: string[], sourceUrl: string) => {
    const known = new Set(result.emails.map(item => item.email));
    result.emails = [...result.emails, ...emails.filter(email => !known.has(email)).map(email => ({ email, sourceUrl }))];
  };

  try {
    const robots = await get('/robots.txt');
    const allowed = parseRobots(robots.status === 200 ? robots.body : '');
    if (!allowed('/')) throw new Stop('BLOCKED', 'robots.txt');

    const home = await get('/');
    if (home.status !== 200) throw new Stop('FAILED', `HTTP ${home.status}`);
    const page = scanHomepage(home.body, domain);
    result.isShopify = page.isShopify;
    result.title = page.title;
    result.sourceUrls = [home.url];
    addEmails(page.emails, home.url);

    if (page.contactPath && allowed(page.contactPath)) {
      const contact = await get(page.contactPath);
      if (contact.status === 200) {
        result.sourceUrls = [...result.sourceUrls, contact.url];
        addEmails(emailsOnPage(contact.body, domain), contact.url);
      }
    }

    if (page.isShopify && allowed(CATALOGUE_PATH)) {
      const catalogue = await get(CATALOGUE_PATH);
      if (catalogue.status === 200) {
        result.sourceUrls = [...result.sourceUrls, catalogue.url];
        try {
          result.catalogue = summariseCatalogue(JSON.parse(catalogue.body));
        } catch {
          result.catalogue = null;
        }
      }
    }
  } catch (error) {
    if (!(error instanceof Stop)) throw error;
    return { ...result, status: error.status, stopReason: error.reason };
  }
  return result;
}
