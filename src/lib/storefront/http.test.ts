import { NextRequest } from 'next/server';

import { BodyInterruptedError, clientIp, readBodyCapped, requestOrigin } from './http';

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

describe('clientIp', () => {
  const forwarded = (value: string) => clientIp(request({ 'x-forwarded-for': value }));

  test('takes the last address, the one our own proxy appended', () => {
    expect(forwarded('198.51.100.1, 203.0.113.9')).toBe('203.0.113.9');
  });

  test('a caller cannot choose the address it is limited by', () => {
    expect(forwarded('1.1.1.1, 203.0.113.9')).toBe(forwarded('2.2.2.2, 3.3.3.3, 203.0.113.9'));
  });

  test('ignores empty entries', () => {
    expect(forwarded('203.0.113.9, ')).toBe('203.0.113.9');
  });

  test.each([
    ['2001:db8:abcd:12:aaaa:bbbb:cccc:dddd', '2001:db8:abcd:12::/64'],
    ['2001:DB8:ABCD:0012::1', '2001:db8:abcd:12::/64'],
    ['2001:db8::1', '2001:db8:0:0::/64'],
    ['::1', '0:0:0:0::/64'],
  ])('counts the IPv6 address %s by its /64 network, since one caller holds all of it', (address, network) => {
    expect(forwarded(address)).toBe(network);
  });

  test('treats an IPv4 address written as IPv6 as that IPv4 address', () => {
    expect(forwarded('::ffff:203.0.113.9')).toBe('203.0.113.9');
  });

  test('is "unknown" without the header, and never trusts X-Real-IP, which any caller can send', () => {
    expect(clientIp(request({}))).toBe('unknown');
    expect(clientIp(request({ 'x-real-ip': '198.51.100.1' }))).toBe('unknown');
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
