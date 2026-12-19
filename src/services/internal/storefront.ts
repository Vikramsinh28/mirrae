import { randomUUID } from 'node:crypto';

import { viewsForPlan } from '@/lib/shopify/plans';
import { startOfUtcDay } from '@/lib/time';
import { fetchProductImage, ProductImageError } from '@/lib/security/product-image';
import { storefrontLimits } from '@/lib/storefront/limits';
import { siteNetworkOf } from '@/lib/storefront/network';
import { signStorefrontToken, verifyStorefrontToken, type StorefrontSession } from '@/lib/storefront/token';
import type { Shop, StorefrontEventType } from '@/lib/prisma/generated/client';
import { parseStoreConfig } from '@/lib/store/config';
import { keepSoldOut } from '@/lib/store/sizes';
import { hostedOrigins } from '@/lib/store/origins';
import { getObjectBytes, putObject } from '@/services/external/aws/s3';
import { findPersonProblem, guessSize, type PhotoProblem } from '@/services/external/tryon-check';
import * as eventRepo from '@/services/repositories/storefront-event';
import * as shopRepo from '@/services/repositories/shop';
import * as storeRepo from '@/services/repositories/store';
import { getBucketName } from './files/file-upload/file-upload-config';
import { PHOTO_PROBLEM_MESSAGES, TryOnService, type TryOnStatusResult, type TryOnViews } from './tryon';
import { prepareTryOnImage } from './tryon-image';

/**
 * The anonymous storefront API: a shopper on a merchant's website, with no account, starts a try-on that the
 * merchant (the shop owner) pays for. Everything here assumes hostile callers: a signed session token bound
 * to one shop and an allowed origin, rate limits, a per-shop daily cap, safe product image downloads, and
 * keys that only this shopper session can use.
 */

const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

// A shopper uploads once per try-on and sometimes retakes the photo, so checks allowed are a few times the
// try-on cap. The floor is high because a check is cheap and running out closes the store to every shopper.
const PHOTO_CHECKS_PER_CAPPED_TRYON = 3;
const MIN_PHOTO_CHECKS_PER_DAY = 200;

export type StorefrontFailure =
  | 'UNKNOWN_SHOP'
  | 'SHOP_INACTIVE'
  | 'ORIGIN_NOT_ALLOWED'
  | 'INVALID_TOKEN'
  | 'RATE_LIMITED';

type Rejected<Reason extends string> = { ok: false; reason: Reason; retryAfterMs?: number };

type Authorized = { ok: true; shop: Shop; session: StorefrontSession } | Rejected<StorefrontFailure>;

/** A shop serves shoppers only while it is live and installed, and a website shop only once the merchant proved they own the website. */
const isServable = (shop: Shop) =>
  shop.status === 'ACTIVE' && !shop.uninstalledAt && (shop.platform !== 'WEB' || shop.verifiedAt !== null);

const originAllowed = (shop: Shop, origin: string) =>
  origin !== '' && (shop.platform === 'HOSTED' ? hostedOrigins() : shop.allowedOrigins).includes(origin);

type ProductPicture = Awaited<ReturnType<typeof fetchProductImage>>;

/**
 * The picture of the item being tried on. A hosted store page may only name one of its own items; a store's
 * own website may only send an address on its allowed hosts. Null means the request cannot be served.
 */
async function loadProductPicture(shop: Shop, item: { productId?: string; productImageUrl?: string }): Promise<ProductPicture | null> {
  if (shop.platform === 'HOSTED') {
    const product = item.productId ? await storeRepo.findVisibleProduct(shop.id, item.productId) : null;
    // A page left open may still offer an item that has since sold out: do not spend a credit on it.
    const soldOut = product?.sizes?.length && keepSoldOut(product.sizes, product.soldOutSizes).length === product.sizes.length;
    if (!product || soldOut) return null;
    const stored = await getObjectBytes(getBucketName('private'), product.imageKey, MAX_PHOTO_BYTES);
    return stored as ProductPicture;
  }

  if (!item.productImageUrl) return null;
  try {
    return await fetchProductImage(item.productImageUrl, { allowedHosts: [...shop.imageHosts, shop.domain] });
  } catch (error) {
    if (error instanceof ProductImageError) return null;
    throw error;
  }
}

function rateLimited(...checks: ReturnType<typeof storefrontLimits.sessionByIp.check>[]): Rejected<'RATE_LIMITED'> | null {
  const blocked = checks.find(check => !check.allowed);
  return blocked ? { ok: false, reason: 'RATE_LIMITED', retryAfterMs: blocked.retryAfterMs } : null;
}

/**
 * Runs the per-address checks inside the limit for the whole network. A full network is refused before they run,
 * so it adds no keys to their tables. A request they refuse is not counted against the network, so one address
 * cannot shut out its neighbours.
 */
function withinNetwork(
  limiter: typeof storefrontLimits.sessionByNetwork,
  ip: string,
  addressChecks: () => Rejected<'RATE_LIMITED'> | null
): Rejected<'RATE_LIMITED'> | null {
  const network = siteNetworkOf(ip);
  if (!network) return addressChecks();
  return rateLimited(limiter.peek(network)) ?? addressChecks() ?? rateLimited(limiter.check(network));
}

/** Takes one paid photo check from the caller's share of the store's day, then from the store's own allowance. */
function takePhotoCheck(shop: Shop, ip: string): boolean {
  const caller = siteNetworkOf(ip) ?? ip;
  if (!storefrontLimits.photoChecksByShopAddress.check(`${shop.id}|${caller}`).allowed) return false;

  const allowed = Math.max(MIN_PHOTO_CHECKS_PER_DAY, shop.dailyTryOnCap * PHOTO_CHECKS_PER_CAPPED_TRYON);
  if (storefrontLimits.photoChecksByShop.check(shop.id, allowed).allowed) return true;

  console.warn(`Storefront photo checks are used up for shop ${shop.id} (limit ${allowed} a day)`);
  return false;
}

async function authorize(token: string, origin: string): Promise<Authorized> {
  const session = verifyStorefrontToken(token);
  if (!session) return { ok: false, reason: 'INVALID_TOKEN' };

  const shop = await shopRepo.findShopById(session.shopId);
  if (!shop) return { ok: false, reason: 'INVALID_TOKEN' };
  if (!isServable(shop)) return { ok: false, reason: 'SHOP_INACTIVE' };
  if (!originAllowed(shop, origin)) return { ok: false, reason: 'ORIGIN_NOT_ALLOWED' };

  return { ok: true, shop, session };
}

export class StorefrontService {
  static async openSession(input: { publicKey: string; origin: string; ip: string }): Promise<
    { ok: true; token: string; shopName: string } | Rejected<StorefrontFailure>
  > {
    const limited = withinNetwork(storefrontLimits.sessionByNetwork, input.ip, () =>
      rateLimited(storefrontLimits.sessionByIp.check(input.ip))
    );
    if (limited) return limited;

    const shop = await shopRepo.findShopByPublicKey(input.publicKey);
    if (!shop) return { ok: false, reason: 'UNKNOWN_SHOP' };
    if (!isServable(shop)) return { ok: false, reason: 'SHOP_INACTIVE' };
    if (!originAllowed(shop, input.origin)) return { ok: false, reason: 'ORIGIN_NOT_ALLOWED' };

    const token = signStorefrontToken({ shopId: shop.id, sessionId: randomUUID() });
    return { ok: true, token, shopName: shop.name };
  }

  /**
   * Cleans the shopper photo, checks it for a person right away (so a bad photo is reported in seconds,
   * before any try-on starts) and stores it under this shop and session.
   */
  static async uploadPhoto(input: { token: string; origin: string; ip: string; bytes: Uint8Array }): Promise<
    | { ok: true; photoKey: string; sizeGuess?: string }
    | { ok: false; reason: 'INVALID_PHOTO' | 'DAILY_CAP_REACHED' }
    | { ok: false; reason: 'PHOTO_PROBLEM'; problem: PhotoProblem; message: string }
    | Rejected<StorefrontFailure>
  > {
    const auth = await authorize(input.token, input.origin);
    if (!auth.ok) return auth;

    const limited = withinNetwork(storefrontLimits.photoByNetwork, input.ip, () =>
      rateLimited(storefrontLimits.photoBySession.check(auth.session.sessionId), storefrontLimits.photoByIp.check(input.ip))
    );
    if (limited) return limited;

    if (input.bytes.byteLength === 0 || input.bytes.byteLength > MAX_PHOTO_BYTES) {
      return { ok: false, reason: 'INVALID_PHOTO' };
    }

    let prepared: Awaited<ReturnType<typeof prepareTryOnImage>>;
    try {
      prepared = await prepareTryOnImage(input.bytes);
    } catch {
      return { ok: false, reason: 'INVALID_PHOTO' };
    }

    if (!takePhotoCheck(auth.shop, input.ip)) return { ok: false, reason: 'DAILY_CAP_REACHED' };

    // Only a hosted store with a size chart asks for a suggestion; it runs beside the check, not after it.
    const chart = auth.shop.platform === 'HOSTED' ? parseStoreConfig(auth.shop.storefrontConfig).sizeChart : null;
    const [problem, sizeGuess] = await Promise.all([
      findPersonProblem(prepared),
      chart ? guessSize(prepared, chart) : null,
    ]);
    if (problem) return { ok: false, reason: 'PHOTO_PROBLEM', problem, message: PHOTO_PROBLEM_MESSAGES[problem] };

    const { key } = await putObject(
      'TryOnPerson',
      auth.shop.id,
      auth.session.sessionId,
      prepared.contentType,
      new Uint8Array(Buffer.from(prepared.base64, 'base64'))
    );
    return { ok: true, photoKey: key, ...(sizeGuess ? { sizeGuess } : {}) };
  }

  static async startTryOn(input: {
    token: string;
    origin: string;
    ip: string;
    photoKey: string;
    productImageUrl?: string;
    productId?: string;
    views: TryOnViews;
    consent: boolean;
  }): Promise<
    | { ok: true; jobId: string }
    | { ok: false; reason: 'DAILY_CAP_REACHED' | 'INVALID_PRODUCT_IMAGE' | 'INVALID_PHOTO' | 'CONSENT_REQUIRED' | 'INSUFFICIENT_CREDITS' }
    | Rejected<StorefrontFailure>
  > {
    const auth = await authorize(input.token, input.origin);
    if (!auth.ok) return auth;
    const { shop, session } = auth;

    const limited = withinNetwork(storefrontLimits.tryOnByNetwork, input.ip, () =>
      rateLimited(storefrontLimits.tryOnBySession.check(session.sessionId), storefrontLimits.tryOnByIp.check(input.ip))
    );
    if (limited) return limited;

    const startedToday = await shopRepo.countShopJobsSince(shop.id, startOfUtcDay(new Date()));
    if (startedToday >= shop.dailyTryOnCap) return { ok: false, reason: 'DAILY_CAP_REACHED' };

    const product = await loadProductPicture(shop, input);
    if (!product) return { ok: false, reason: 'INVALID_PRODUCT_IMAGE' };

    const { key: productImageKey } = await putObject(
      'TryOnProduct',
      shop.id,
      session.sessionId,
      product.contentType,
      product.bytes
    );

    const created = await TryOnService.createJob({
      userId: shop.ownerId,
      personImageKey: input.photoKey,
      productImageKey,
      consent: input.consent,
      // A hosted store's own setting and a Shopify shop's plan cap how many views are paid for: a visitor can ask
      // for fewer (an item added to a look is front only), never for more. Other shops pay per view as asked.
      views:
        shop.platform === 'HOSTED'
          ? input.views === 'single'
            ? 'single'
            : parseStoreConfig(shop.storefrontConfig).views
          : shop.platform === 'SHOPIFY'
            ? viewsForPlan(shop.plan, input.views)
            : input.views,
      storefront: { shopId: shop.id, sessionId: session.sessionId },
    });
    if (created.ok) return { ok: true, jobId: created.jobId };

    return { ok: false, reason: created.reason === 'INVALID_KEY' ? 'INVALID_PHOTO' : created.reason };
  }

  /** Notes that a shopper opened the widget, saw a result, added to cart or shared. Anonymous: only the session id is kept. */
  static async recordEvent(input: {
    token: string;
    origin: string;
    type: StorefrontEventType;
  }): Promise<{ ok: true } | Rejected<StorefrontFailure>> {
    const auth = await authorize(input.token, input.origin);
    if (!auth.ok) return auth;

    const limited = rateLimited(storefrontLimits.eventBySession.check(auth.session.sessionId));
    if (limited) return limited;

    await eventRepo.createStorefrontEvent({ shopId: auth.shop.id, sessionId: auth.session.sessionId, type: input.type });
    return { ok: true };
  }

  /** The caller starts processing (after the response is sent) with TryOnService.processJob(jobId). */
  static async getStatus(input: { token: string; origin: string; jobId: string }): Promise<
    { ok: true; status: TryOnStatusResult } | { ok: false; reason: 'NOT_FOUND' } | Rejected<StorefrontFailure>
  > {
    const auth = await authorize(input.token, input.origin);
    if (!auth.ok) return auth;

    const status = await TryOnService.getStatusForSession(input.jobId, auth.shop.id, auth.session.sessionId);
    return status ? { ok: true, status } : { ok: false, reason: 'NOT_FOUND' };
  }
}
