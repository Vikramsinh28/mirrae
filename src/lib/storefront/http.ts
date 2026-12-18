import { isIPv6 } from 'node:net';
import { NextRequest, NextResponse } from 'next/server';

/** HTTP plumbing shared by the anonymous storefront routes. */

export const STOREFRONT_TOKEN_HEADER = 'x-storefront-token';
export const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

const FAILURES: Record<string, { status: number; message: string }> = {
  UNKNOWN_SHOP: { status: 404, message: 'Unknown shop key' },
  SHOP_INACTIVE: { status: 403, message: 'Try-on is not active for this shop' },
  ORIGIN_NOT_ALLOWED: { status: 403, message: 'This website is not allowed to use this shop key' },
  INVALID_TOKEN: { status: 401, message: 'Your session expired. Please reload the page.' },
  RATE_LIMITED: { status: 429, message: 'Too many requests. Please wait a moment and try again.' },
  // The shopper never learns about the merchant's billing: both of these read as "unavailable".
  DAILY_CAP_REACHED: { status: 503, message: 'Try-on is temporarily unavailable. Please try again later.' },
  INSUFFICIENT_CREDITS: { status: 503, message: 'Try-on is temporarily unavailable. Please try again later.' },
  INVALID_PRODUCT_IMAGE: { status: 400, message: 'This product image cannot be used for a try-on.' },
  INVALID_PHOTO: { status: 400, message: 'We could not read that photo. Please upload a JPEG, PNG or WebP image.' },
  CONSENT_REQUIRED: { status: 400, message: 'Consent to process the photo is required' },
  PHOTO_PROBLEM: { status: 422, message: 'This photo cannot be used for a try-on.' },
  NOT_FOUND: { status: 404, message: 'Try-on not found' },
  UNSUPPORTED_MEDIA_TYPE: { status: 415, message: 'Send the photo as an image' },
  PAYLOAD_TOO_LARGE: { status: 413, message: 'That photo is too large' },
  BAD_REQUEST: { status: 400, message: 'Invalid request' },
  SERVER_ERROR: { status: 500, message: 'Something went wrong. Please try again.' },
  // The shopper's connection dropped while the photo was uploading: a client problem, not a server fault.
  UPLOAD_INTERRUPTED: { status: 400, message: 'The upload was interrupted. Please try again.' },
  MISSING_TOKEN: { status: 401, message: 'Your session expired. Please reload the page.' },
};

/**
 * The page origin that made the request. Browsers always send Origin on cross-origin requests (every real
 * merchant site) but omit it on same-origin GETs (our own demo page). Sec-Fetch-Site cannot be forged by page
 * scripts, so "same-origin" with no Origin means the request came from our own site. Anything else with no
 * Origin is unknown and gets refused by the service.
 */
export function requestOrigin(request: NextRequest): string {
  const origin = request.headers.get('origin');
  if (origin) return origin;
  if (request.headers.get('sec-fetch-site') !== 'same-origin') return '';

  // Behind a proxy the request's own URL can carry an internal address, so rebuild it from what the browser asked for.
  const host = request.headers.get('host');
  if (!host) return request.nextUrl.origin;
  const protocol = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || request.nextUrl.protocol.replace(':', '');
  return `${protocol}://${host}`;
}

const IPV4_WRITTEN_AS_IPV6 = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i;
const IPV6_GROUPS = 8;
const IPV6_NETWORK_GROUPS = 4;

/** The /64 network of an IPv6 address. One subscriber usually holds a whole /64, so limiting single addresses stops nobody. */
function ipv6Network(address: string): string {
  const [head, tail] = address.split('%')[0].split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const skipped = tail === undefined ? 0 : Math.max(0, IPV6_GROUPS - left.length - right.length);
  const groups = [...left, ...Array<string>(skipped).fill('0'), ...right];
  const network = groups.slice(0, IPV6_NETWORK_GROUPS).map(group => Number.parseInt(group, 16).toString(16));
  return `${network.join(':')}::/64`;
}

/**
 * The address the rate limits count by: the LAST entry of X-Forwarded-For, which our own proxy (Cloud Run's front
 * end) appends. Everything before it is whatever the caller chose to send, as is X-Real-IP, so neither is trusted.
 * If a load balancer is ever put in front of the service it appends its own address last: change this then.
 */
export function clientIp(request: NextRequest): string {
  const address = request.headers
    .get('x-forwarded-for')
    ?.split(',')
    .map(entry => entry.trim())
    .filter(Boolean)
    .at(-1);
  if (!address) return 'unknown';

  const ipv4 = IPV4_WRITTEN_AS_IPV6.exec(address)?.[1];
  if (ipv4) return ipv4;
  return isIPv6(address) ? ipv6Network(address) : address;
}

/**
 * Every response is readable by the page that made the request. This is safe because nothing sensitive is
 * returned and the service has already enforced the token and the shop's allowed origins; the CORS header
 * only lets the widget read the answer (including errors it must act on).
 */
function withCors(request: NextRequest, response: NextResponse): NextResponse {
  const origin = request.headers.get('origin');
  if (origin) {
    response.headers.set('Access-Control-Allow-Origin', origin);
    response.headers.set('Access-Control-Expose-Headers', 'Retry-After');
  }
  response.headers.set('Vary', 'Origin');
  response.headers.set('Cache-Control', 'no-store');
  return response;
}

export function storefrontJson(request: NextRequest, data: unknown, status = 200): NextResponse {
  return withCors(request, NextResponse.json({ success: true, data }, { status }));
}

export function storefrontFailure(
  request: NextRequest,
  failure: { reason: string; retryAfterMs?: number; problem?: string; message?: string }
): NextResponse {
  const known = FAILURES[failure.reason] ?? FAILURES.BAD_REQUEST;
  const response = NextResponse.json(
    {
      success: false,
      code: failure.reason,
      message: failure.message ?? known.message,
      ...(failure.problem ? { problem: failure.problem } : {}),
    },
    { status: known.status }
  );
  if (failure.retryAfterMs) response.headers.set('Retry-After', String(Math.ceil(failure.retryAfterMs / 1000)));
  return withCors(request, response);
}

/** The client closed or lost the connection before the whole body arrived. */
export class BodyInterruptedError extends Error {
  constructor() {
    super('Request body was interrupted');
    this.name = 'BodyInterruptedError';
  }
}

/** Reads a request body into memory, refusing it as soon as it passes the limit (the length header can lie). */
export async function readBodyCapped(request: NextRequest, maxBytes: number): Promise<Uint8Array | null> {
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) return null;

  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array(0);

  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    let chunk: ReadableStreamReadResult<Uint8Array>;
    try {
      chunk = await reader.read();
    } catch {
      throw new BodyInterruptedError();
    }
    const { done, value } = chunk;
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}
