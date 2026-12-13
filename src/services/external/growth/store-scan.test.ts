import { PublicFetchError } from '@/lib/security/public-fetch';

import { SCAN_GAP_MS, scanStore, type ScanDeps } from './store-scan';

const HOME = '<title>Daydress</title><script src="https://cdn.shopify.com/x.js"></script><a href="/pages/contact">Contact</a> info@daydress.co.uk';
const CONTACT = 'Write to hello@daydress.co.uk or info@daydress.co.uk';
const CATALOGUE = JSON.stringify({ products: [{ title: 'Midi dress', images: [{}] }, { title: 'Linen shirt', images: [{}] }] });

function site(pages: Record<string, { status: number; body?: string } | Error>) {
  const calls: string[] = [];
  const sleeps: number[] = [];
  const deps: ScanDeps = {
    fetchText: async url => {
      calls.push(url);
      const page = pages[url.replace('https://daydress.co.uk', '')] ?? { status: 404 };
      if (page instanceof Error) throw page;
      return { status: page.status, body: page.body ?? '', url };
    },
    sleep: async ms => {
      sleeps.push(ms);
    },
  };
  return { deps, calls, sleeps };
}

describe('scanStore', () => {
  test('reads robots, home, the contact page and the catalogue, one at a time with a gap between', async () => {
    const { deps, calls, sleeps } = site({
      '/robots.txt': { status: 200, body: 'User-agent: *\nDisallow: /checkout' },
      '/': { status: 200, body: HOME },
      '/pages/contact': { status: 200, body: CONTACT },
      '/products.json?limit=50': { status: 200, body: CATALOGUE },
    });

    const result = await scanStore('daydress.co.uk', deps);

    expect(calls.map(url => url.replace('https://daydress.co.uk', ''))).toEqual(['/robots.txt', '/', '/pages/contact', '/products.json?limit=50']);
    expect(sleeps).toEqual([SCAN_GAP_MS, SCAN_GAP_MS, SCAN_GAP_MS]);
    expect(result).toMatchObject({ status: 'OK', isShopify: true, title: 'Daydress' });
    expect(result.emails).toEqual([
      { email: 'info@daydress.co.uk', sourceUrl: 'https://daydress.co.uk/' },
      { email: 'hello@daydress.co.uk', sourceUrl: 'https://daydress.co.uk/pages/contact' },
    ]);
    expect(result.catalogue).toEqual({ productCount: 2, withImages: 2, clothingShare: 1, categories: ['dresses', 'tops'] });
  });

  test('stops at the first 429 and keeps what it already had', async () => {
    const { deps, calls } = site({
      '/robots.txt': { status: 404 },
      '/': { status: 200, body: HOME },
      '/pages/contact': { status: 429 },
    });

    const result = await scanStore('daydress.co.uk', deps);

    expect(result).toMatchObject({ status: 'BLOCKED', stopReason: 'HTTP 429', isShopify: true });
    expect(result.emails.map(item => item.email)).toEqual(['info@daydress.co.uk']);
    expect(calls).toHaveLength(3);
  });

  test('does not touch a site whose robots.txt shuts us out', async () => {
    const { deps, calls } = site({ '/robots.txt': { status: 200, body: 'User-agent: *\nDisallow: /' } });

    expect(await scanStore('daydress.co.uk', deps)).toMatchObject({ status: 'BLOCKED', stopReason: 'robots.txt' });
    expect(calls).toHaveLength(1);
  });

  test('skips the catalogue when robots.txt disallows it, and when the store is not on Shopify', async () => {
    const blocked = site({ '/robots.txt': { status: 200, body: 'User-agent: *\nDisallow: /products.json' }, '/': { status: 200, body: HOME.replace('/pages/contact', '/about') } });
    expect((await scanStore('daydress.co.uk', blocked.deps)).catalogue).toBeNull();
    expect(blocked.calls).toHaveLength(2);

    const plain = site({ '/robots.txt': { status: 404 }, '/': { status: 200, body: '<title>Plain</title>' } });
    expect(await scanStore('daydress.co.uk', plain.deps)).toMatchObject({ status: 'OK', isShopify: false, catalogue: null });
    expect(plain.calls).toHaveLength(2);
  });

  test('an unreachable site or a missing homepage is a failure', async () => {
    expect(await scanStore('daydress.co.uk', site({ '/robots.txt': new PublicFetchError('TIMEOUT') }).deps)).toMatchObject({ status: 'FAILED', stopReason: 'TIMEOUT' });
    expect(await scanStore('daydress.co.uk', site({ '/robots.txt': { status: 404 }, '/': { status: 500 } }).deps)).toMatchObject({ status: 'FAILED', stopReason: 'HTTP 500' });
  });
});
