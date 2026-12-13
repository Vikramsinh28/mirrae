import { createHash, timingSafeEqual } from 'node:crypto';

const MIN_SECRET_LENGTH = 32;

/**
 * Checks `Authorization: Bearer <secret>` against OUTREACH_TICK_SECRET in constant time. With no secret set (or a
 * short one) every call is refused, so a missing setting can never open the endpoint.
 */
export function isTickAuthorised(header: string | null, secret = process.env.OUTREACH_TICK_SECRET): boolean {
  if (!secret || secret.length < MIN_SECRET_LENGTH || !header?.startsWith('Bearer ')) return false;
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(header.slice('Bearer '.length)), digest(secret));
}
