import { NextRequest } from 'next/server';

import { BodyInterruptedError, readBodyCapped, requestOrigin } from './http';

const request = (headers: Record<string, string>, url = 'http://localhost:3000/api/storefront/status') =>
  new NextRequest(url, { headers });

describe('requestOrigin', () => {
  test('uses the Origin header the browser sent', () => {
    expect(requestOrigin(request({ origin: 'https://shop.example.com', 'sec-fetch-site': 'cross-site' }))).toBe('https://shop.example.com');
  });

  test('the Origin header wins even for a same-origin request', () => {
    expect(requestOrigin(request({ origin: 'http://localhost:3000', 'sec-fetch-site': 'same-origin' }))).toBe('http://localhost:3000');
  });

  test('a same-origin GET carries no Origin, so it is our own site: use the request origin', () => {
    expect(requestOrigin(request({ 'sec-fetch-site': 'same-origin' }))).toBe('http://localhost:3000');
  });

  test.each([
    ['a cross-site request with no Origin', { 'sec-fetch-site': 'cross-site' }],
    ['a same-site (sibling domain) request with no Origin', { 'sec-fetch-site': 'same-site' }],
    ['a request with no fetch metadata at all', {}],
  ])('treats %s as unknown, never as trusted', (_name, headers) => {
    expect(requestOrigin(request(headers))).toBe('');
  });
});

describe('readBodyCapped', () => {
  const post = (body: ReadableStream<Uint8Array>) =>
    new NextRequest('http://localhost:3000/api/storefront/photo', {
      method: 'POST',
      body,
      duplex: 'half',
    } as ConstructorParameters<typeof NextRequest>[1]);

  test('returns the bytes of a complete body', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([1, 2, 3]));
        controller.close();
      },
    });
    expect(Array.from((await readBodyCapped(post(body), 10)) ?? [])).toEqual([1, 2, 3]);
  });

  test('returns null when the body passes the limit', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(20));
        controller.close();
      },
    });
    expect(await readBodyCapped(post(body), 10)).toBeNull();
  });

  test('throws BodyInterruptedError when the client drops the connection mid-upload', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([1]));
        controller.error(new Error('aborted'));
      },
    });
    await expect(readBodyCapped(post(body), 10)).rejects.toBeInstanceOf(BodyInterruptedError);
  });
});
