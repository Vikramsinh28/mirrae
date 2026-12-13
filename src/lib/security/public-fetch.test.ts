import { fetchPublicText, parseFetchableUrl, publicOnlyLookup, PublicFetchError } from './public-fetch';

const lookupOf = (host: string, all = false) =>
  new Promise<{ error: NodeJS.ErrnoException | null; address: unknown }>(resolve =>
    publicOnlyLookup(host, { all } as never, (error, address) => resolve({ error, address }))
  );

describe('parseFetchableUrl', () => {
  test.each(['https://daydress.co.uk/', 'https://www.daydress.co.uk/products.json?limit=50', 'https://a.co.uk:443/x'])('allows %s', url => {
    expect(parseFetchableUrl(url)).not.toBeNull();
  });

  test.each(['http://daydress.co.uk/', 'https://user:pw@a.co.uk/', 'https://a.co.uk:8443/', 'https://127.0.0.1/', 'https://[::1]/', 'file:///etc/passwd', 'not a url'])('refuses %s', url => {
    expect(parseFetchableUrl(url)).toBeNull();
  });
});

describe('publicOnlyLookup', () => {
  test('refuses a host that resolves to a loopback address', async () => {
    const { error } = await lookupOf('localhost');
    expect(error?.code).toBe('ENONPUBLIC');
  });
});

describe('fetchPublicText', () => {
  test('never connects to a host on our own network', async () => {
    await expect(fetchPublicText('https://localhost/')).rejects.toEqual(new PublicFetchError('NON_PUBLIC_ADDRESS'));
  });

  test('refuses a plain-http address before any lookup', async () => {
    await expect(fetchPublicText('http://example.com/')).rejects.toEqual(new PublicFetchError('NOT_ALLOWED'));
  });
});
