import { createRateLimiter } from '@/lib/rate-limit';

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/**
 * Per-process limits for the anonymous storefront API. Every try-on costs real money, so these are the
 * first line against bots; the per-shop daily cap and the merchant's credits are the second.
 */
export const storefrontLimits = {
  sessionByIp: createRateLimiter({ limit: 30, windowMs: MINUTE_MS }),
  photoBySession: createRateLimiter({ limit: 10, windowMs: MINUTE_MS }),
  photoByIp: createRateLimiter({ limit: 60, windowMs: HOUR_MS }),
  tryOnBySession: createRateLimiter({ limit: 5, windowMs: MINUTE_MS }),
  tryOnByIp: createRateLimiter({ limit: 30, windowMs: HOUR_MS }),
  eventBySession: createRateLimiter({ limit: 30, windowMs: MINUTE_MS }),
  // For a whole IPv6 /48: a full one is refused before the per-address limit, so one site cannot fill that
  // limit's table, and only requests the per-address limit allowed are counted against it.
  // Ten times one address, because many real shoppers on one mobile network can share a /48.
  sessionByNetwork: createRateLimiter({ limit: 300, windowMs: MINUTE_MS }),
  photoByNetwork: createRateLimiter({ limit: 600, windowMs: HOUR_MS }),
  tryOnByNetwork: createRateLimiter({ limit: 300, windowMs: HOUR_MS }),
  // Every photo check is a paid AI call that a merchant's daily try-on cap does not count. The limit is per
  // store, from its cap (see `uploadPhoto`).
  photoChecksByShop: createRateLimiter({ limit: 1, windowMs: DAY_MS }),
  // One caller's share of a store's photo checks, so a single address cannot use them all up. A day-long window
  // holds many keys, and a full table would refuse new callers on every store, hence the larger table.
  photoChecksByShopAddress: createRateLimiter({ limit: 30, windowMs: DAY_MS, maxKeys: 100_000 }),
};
