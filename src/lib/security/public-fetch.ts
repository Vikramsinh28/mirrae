import { lookup as dnsLookup } from 'node:dns';
import { request } from 'node:https';
import { isIP, type LookupFunction } from 'node:net';

import { isPublicAddress } from './public-address';

/**
 * GETs a public web page or JSON file from a host we were given (a lead's store), as text. SSRF guard:
 *  - https on the default port only, no credentials, no IP literals;
 *  - the address check runs inside the connection's own DNS lookup, so the checked address IS the one connected to
 *    (no gap for DNS rebinding);
 *  - redirects are followed only within the same site (www. or not), at most twice;
 *  - size and time are capped; only HTML, JSON and plain text are read.
 */

export const PUBLIC_FETCH_USER_AGENT = 'MirraeResearch/1.0 (+https://mirrae.org/contact)';
const DEFAULT_MAX_BYTES = 1_000_000;
const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 2;
const TEXT_TYPES = /^(text\/html|text\/plain|application\/json|application\/xhtml\+xml)/i;

export type PublicFetchFailure = 'NOT_ALLOWED' | 'NON_PUBLIC_ADDRESS' | 'UNREACHABLE' | 'TIMEOUT' | 'TOO_LARGE' | 'NOT_TEXT' | 'REDIRECT_AWAY';

export class PublicFetchError extends Error {
  constructor(readonly reason: PublicFetchFailure) {
    super(`Public fetch failed: ${reason}`);
    this.name = 'PublicFetchError';
  }
}

export interface PublicFetchResult {
  status: number;
  body: string;
  url: string;
}

const bareHost = (host: string) => host.toLowerCase().replace(/^www\./, '');

/** The URL, if it is one we may fetch at all. */
export function parseFetchableUrl(raw: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) return null;
  if (isIP(url.hostname.replace(/^\[|\]$/g, '')) !== 0) return null;
  return url;
}

/** DNS lookup that refuses to hand the socket any non-public address. */
export const publicOnlyLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, '', 0);
    const list = addresses as { address: string; family: number }[];
    if (list.length === 0 || !list.every(({ address, family }) => isPublicAddress(address, family))) {
      return callback(Object.assign(new Error('Non-public address'), { code: 'ENONPUBLIC' }), '', 0);
    }
    if (options.all) return (callback as unknown as (e: null, a: typeof list) => void)(null, list);
    return callback(null, list[0].address, list[0].family);
  });
};

function getOnce(url: URL, maxBytes: number, timeoutMs: number): Promise<{ status: number; location?: string; contentType: string; body: string }> {
  return new Promise((resolve, reject) => {
    const req = request(url, { method: 'GET', lookup: publicOnlyLookup, headers: { 'user-agent': PUBLIC_FETCH_USER_AGENT, accept: 'text/html,application/json;q=0.9,*/*;q=0.1' }, timeout: timeoutMs }, response => {
      const status = response.statusCode ?? 0;
      const contentType = String(response.headers['content-type'] ?? '');
      const isText = TEXT_TYPES.test(contentType);
      // Redirects, refusals and errors are answered by their status alone; their body is never needed
      if (status !== 200) {
        response.resume();
        return resolve({ status, location: response.headers.location, contentType, body: '' });
      }
      if (!isText) {
        response.resume();
        return reject(new PublicFetchError('NOT_TEXT'));
      }
      const chunks: Buffer[] = [];
      let total = 0;
      response.on('data', (chunk: Buffer) => {
        total += chunk.length;
        if (total > maxBytes) {
          response.destroy();
          reject(new PublicFetchError('TOO_LARGE'));
          return;
        }
        chunks.push(chunk);
      });
      response.on('end', () => resolve({ status, contentType, body: Buffer.concat(chunks).toString('utf8') }));
      response.on('error', () => reject(new PublicFetchError('UNREACHABLE')));
    });
    req.on('timeout', () => req.destroy(new PublicFetchError('TIMEOUT')));
    req.on('error', error => {
      if (error instanceof PublicFetchError) return reject(error);
      reject(new PublicFetchError((error as NodeJS.ErrnoException).code === 'ENONPUBLIC' ? 'NON_PUBLIC_ADDRESS' : 'UNREACHABLE'));
    });
    req.end();
  });
}

/** Status and text of a public URL. A 403/429 comes back as a status (the caller stops); network problems throw. */
export async function fetchPublicText(raw: string, { maxBytes = DEFAULT_MAX_BYTES, timeoutMs = DEFAULT_TIMEOUT_MS } = {}): Promise<PublicFetchResult> {
  const first = parseFetchableUrl(raw);
  if (!first) throw new PublicFetchError('NOT_ALLOWED');
  let url: URL = first;
  const site = bareHost(url.hostname);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await getOnce(url, maxBytes, timeoutMs);
    const isRedirect = response.status >= 300 && response.status < 400;
    if (!isRedirect) return { status: response.status, body: response.body, url: url.toString() };

    const next: URL | null = response.location ? parseFetchableUrl(new URL(response.location, url).toString()) : null;
    if (!next || bareHost(next.hostname) !== site) throw new PublicFetchError('REDIRECT_AWAY');
    url = next;
  }
  throw new PublicFetchError('REDIRECT_AWAY');
}
