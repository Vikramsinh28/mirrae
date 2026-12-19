import { getObjectBytes, putObject } from '@/services/external/aws/s3';
import * as storeRepo from '@/services/repositories/store';
import { findPersonProblem, guessSize } from '@/services/external/tryon-check';
import { fetchProductImage, ProductImageError } from '@/lib/security/product-image';
import { storefrontLimits } from '@/lib/storefront/limits';
import { verifyStorefrontToken } from '@/lib/storefront/token';
import * as shopRepo from '@/services/repositories/shop';
import * as eventRepo from '@/services/repositories/storefront-event';
import { StorefrontService } from './storefront';
import { TryOnService } from './tryon';
import { prepareTryOnImage } from './tryon-image';

jest.mock('@/services/external/aws/s3');
jest.mock('@/services/external/tryon-check', () => ({ findPersonProblem: jest.fn(), guessSize: jest.fn() }));
jest.mock('@/lib/security/product-image', () => ({
  fetchProductImage: jest.fn(),
  ProductImageError: class extends Error {},
}));
jest.mock('@/lib/storefront/limits', () => {
  const open = { allowed: true, remaining: 1, retryAfterMs: 0 };
  const allow = () => ({ check: jest.fn().mockReturnValue(open), peek: jest.fn().mockReturnValue(open), size: () => 0 });
  return {
    storefrontLimits: {
      sessionByIp: allow(),
      photoBySession: allow(),
      photoByIp: allow(),
      tryOnBySession: allow(),
      tryOnByIp: allow(),
      eventBySession: allow(),
      sessionByNetwork: allow(),
      photoByNetwork: allow(),
      tryOnByNetwork: allow(),
      photoChecksByShop: allow(),
      photoChecksByShopAddress: allow(),
    },
  };
});
jest.mock('@/services/repositories/shop');
jest.mock('@/services/repositories/store', () => ({ findVisibleProduct: jest.fn() }));
jest.mock('@/services/repositories/storefront-event');
jest.mock('./tryon', () => ({
  TryOnService: { createJob: jest.fn(), processJob: jest.fn(), getStatusForSession: jest.fn() },
  PHOTO_PROBLEM_MESSAGES: { NO_PERSON: 'We could not find a person in your photo.' },
}));
jest.mock('./tryon-image', () => ({
  prepareTryOnImage: jest.fn(),
  TryOnImageError: class extends Error {},
}));

const events = eventRepo as jest.Mocked<typeof eventRepo>;
const shops = shopRepo as jest.Mocked<typeof shopRepo>;
const tryOn = TryOnService as jest.Mocked<typeof TryOnService>;
const limits = storefrontLimits as unknown as Record<string, { check: jest.Mock; peek: jest.Mock }>;

const ORIGIN = 'https://www.example.com';
const IP = '203.0.113.9';
const shop = {
  id: '8a1f0c52-1111-4222-8333-444455556666',
  ownerId: 7,
  name: 'Example Store',
  domain: 'www.example.com',
  publicKey: 'pk_live_abc',
  allowedOrigins: [ORIGIN],
  imageHosts: ['cdn.shopify.com'],
  status: 'ACTIVE',
  dailyTryOnCap: 200,
};

const open = async () => {
  const result = await StorefrontService.openSession({ publicKey: shop.publicKey, origin: ORIGIN, ip: IP });
  if (!result.ok) throw new Error('could not open session');
  return result;
};

describe('StorefrontService', () => {
  const originalSecret = process.env.STOREFRONT_TOKEN_SECRET;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.STOREFRONT_TOKEN_SECRET = 'test-storefront-secret-with-enough-length-0123456789';
    Object.values(limits).forEach(limiter => {
      limiter.check.mockReturnValue({ allowed: true, remaining: 1, retryAfterMs: 0 });
      limiter.peek.mockReturnValue({ allowed: true, remaining: 1, retryAfterMs: 0 });
    });
    shops.findShopByPublicKey.mockResolvedValue(shop as never);
    shops.findShopById.mockResolvedValue(shop as never);
    shops.countShopJobsSince.mockResolvedValue(0);
    (prepareTryOnImage as jest.Mock).mockResolvedValue({ base64: Buffer.from([9, 9]).toString('base64'), contentType: 'image/jpeg' });
    (findPersonProblem as jest.Mock).mockResolvedValue(null);
    (putObject as jest.Mock).mockImplementation(async (purpose: string) => ({ key: `key-for-${purpose}`, bucket: 'b' }));
    (fetchProductImage as jest.Mock).mockResolvedValue({ bytes: new Uint8Array([1]), contentType: 'image/png' });
    tryOn.createJob.mockResolvedValue({ ok: true, jobId: 'job-1' });
  });

  afterAll(() => {
    if (originalSecret === undefined) delete process.env.STOREFRONT_TOKEN_SECRET;
    else process.env.STOREFRONT_TOKEN_SECRET = originalSecret;
  });

  describe('openSession', () => {
    test('opens a session for an allowed origin and returns a token bound to this shop', async () => {
      const result = await open();

      expect(result.shopName).toBe('Example Store');
      expect(verifyStorefrontToken(result.token)).toMatchObject({ shopId: shop.id });
      expect(verifyStorefrontToken(result.token)?.sessionId).toEqual(expect.any(String));
    });

    test('gives every session its own id', async () => {
      const first = verifyStorefrontToken((await open()).token);
      const second = verifyStorefrontToken((await open()).token);

      expect(first?.sessionId).not.toBe(second?.sessionId);
    });

    test.each([
      ['an unknown public key', () => shops.findShopByPublicKey.mockResolvedValue(null), 'UNKNOWN_SHOP'],
      ['a suspended shop', () => shops.findShopByPublicKey.mockResolvedValue({ ...shop, status: 'SUSPENDED' } as never), 'SHOP_INACTIVE'],
      ['an uninstalled shop', () => shops.findShopByPublicKey.mockResolvedValue({ ...shop, status: 'UNINSTALLED' } as never), 'SHOP_INACTIVE'],
      ['a shop stamped as uninstalled', () => shops.findShopByPublicKey.mockResolvedValue({ ...shop, status: 'ACTIVE', uninstalledAt: new Date() } as never), 'SHOP_INACTIVE'],
      [
        'a website shop whose owner has not proved they own the website',
        () => shops.findShopByPublicKey.mockResolvedValue({ ...shop, platform: 'WEB', verifiedAt: null } as never),
        'SHOP_INACTIVE',
      ],
    ])('refuses %s', async (_name, arrange, reason) => {
      arrange();
      await expect(StorefrontService.openSession({ publicKey: 'pk', origin: ORIGIN, ip: IP })).resolves.toMatchObject({ ok: false, reason });
    });

    test('serves a website shop once its owner has proved the website, and a Shopify shop (verified by Shopify) without a proof of its own', async () => {
      shops.findShopByPublicKey.mockResolvedValue({ ...shop, platform: 'WEB', verifiedAt: new Date() } as never);
      await expect(StorefrontService.openSession({ publicKey: 'pk', origin: ORIGIN, ip: IP })).resolves.toMatchObject({ ok: true });

      shops.findShopByPublicKey.mockResolvedValue({ ...shop, platform: 'SHOPIFY', verifiedAt: null } as never);
      await expect(StorefrontService.openSession({ publicKey: 'pk', origin: ORIGIN, ip: IP })).resolves.toMatchObject({ ok: true });
    });

    test('stops serving a session whose website shop is no longer verified (for example after an admin reset)', async () => {
      const { token } = await open();
      shops.findShopById.mockResolvedValue({ ...shop, platform: 'WEB', verifiedAt: null } as never);

      await expect(StorefrontService.getStatus({ token, origin: ORIGIN, jobId: 'job-1' })).resolves.toMatchObject({ ok: false, reason: 'SHOP_INACTIVE' });
    });

    test.each(['https://evil.example.org', 'http://www.example.com', 'https://www.example.com.evil.net', ''])(
      'refuses the origin %p that is not on the shop list',
      async origin => {
        await expect(StorefrontService.openSession({ publicKey: shop.publicKey, origin, ip: IP })).resolves.toMatchObject({
          ok: false,
          reason: 'ORIGIN_NOT_ALLOWED',
        });
      }
    );

    test('is rate limited per IP', async () => {
      limits.sessionByIp.check.mockReturnValue({ allowed: false, remaining: 0, retryAfterMs: 5000 });

      await expect(StorefrontService.openSession({ publicKey: shop.publicKey, origin: ORIGIN, ip: IP })).resolves.toMatchObject({
        ok: false,
        reason: 'RATE_LIMITED',
        retryAfterMs: 5000,
      });
      expect(shops.findShopByPublicKey).not.toHaveBeenCalled();
    });
  });

  describe('token checks on every other call', () => {
    test('rejects a forged token', async () => {
      await expect(
        StorefrontService.uploadPhoto({ token: 'forged.token', origin: ORIGIN, ip: IP, bytes: new Uint8Array([1]) })
      ).resolves.toMatchObject({ ok: false, reason: 'INVALID_TOKEN' });
    });

    test('rejects a token whose shop no longer exists', async () => {
      const { token } = await open();
      shops.findShopById.mockResolvedValue(null);

      await expect(StorefrontService.getStatus({ token, origin: ORIGIN, jobId: 'job-1' })).resolves.toMatchObject({
        ok: false,
        reason: 'INVALID_TOKEN',
      });
    });

    test('rejects the same token used from another origin', async () => {
      const { token } = await open();

      await expect(
        StorefrontService.getStatus({ token, origin: 'https://evil.example.org', jobId: 'job-1' })
      ).resolves.toMatchObject({ ok: false, reason: 'ORIGIN_NOT_ALLOWED' });
    });

    test('stops a session as soon as the shop is suspended', async () => {
      const { token } = await open();
      shops.findShopById.mockResolvedValue({ ...shop, status: 'SUSPENDED' } as never);

      await expect(StorefrontService.getStatus({ token, origin: ORIGIN, jobId: 'job-1' })).resolves.toMatchObject({
        ok: false,
        reason: 'SHOP_INACTIVE',
      });
    });
  });

  describe('limits for a whole IPv6 network', () => {
    const ip = '2001:db8:abcd:12::/64';
    const network = '2001:db8:abcd::/48';
    const blocked = { allowed: false, remaining: 0, retryAfterMs: 1000 };

    test.each([
      ['openSession', 'sessionByNetwork', 'sessionByIp', async () => StorefrontService.openSession({ publicKey: shop.publicKey, origin: ORIGIN, ip })],
      [
        'uploadPhoto',
        'photoByNetwork',
        'photoByIp',
        async (token: string) => StorefrontService.uploadPhoto({ token, origin: ORIGIN, ip, bytes: new Uint8Array([1]) }),
      ],
      [
        'startTryOn',
        'tryOnByNetwork',
        'tryOnByIp',
        async (token: string) =>
          StorefrontService.startTryOn({ token, origin: ORIGIN, ip, photoKey: 'k', productImageUrl: 'https://cdn.shopify.com/a.png', views: 'single', consent: true }),
      ],
    ])('%s: a refused network never gets an entry in the per-address table', async (_name, networkLimit, addressLimit, call) => {
      const { token } = await open();
      limits[addressLimit].check.mockClear();
      limits[networkLimit].check.mockClear();
      limits[networkLimit].peek.mockReturnValue(blocked);

      await expect(call(token)).resolves.toMatchObject({ ok: false, reason: 'RATE_LIMITED', retryAfterMs: 1000 });

      expect(limits[networkLimit].peek).toHaveBeenCalledWith(network);
      expect(limits[networkLimit].check).not.toHaveBeenCalled();
      expect(limits[addressLimit].check).not.toHaveBeenCalled();
    });

    test('a request its own address limit refuses does not count against the network it shares', async () => {
      limits.sessionByIp.check.mockReturnValue(blocked);

      await expect(StorefrontService.openSession({ publicKey: shop.publicKey, origin: ORIGIN, ip })).resolves.toMatchObject({
        reason: 'RATE_LIMITED',
      });

      expect(limits.sessionByNetwork.check).not.toHaveBeenCalled();
    });

    test('an allowed request counts against its network', async () => {
      await StorefrontService.openSession({ publicKey: shop.publicKey, origin: ORIGIN, ip });

      expect(limits.sessionByNetwork.check).toHaveBeenCalledWith(network);
    });

    test('an IPv4 address has no network limit', async () => {
      await open();

      expect(limits.sessionByNetwork.check).not.toHaveBeenCalled();
      expect(limits.sessionByIp.check).toHaveBeenCalledWith(IP);
    });
  });

  describe('uploadPhoto', () => {
    const bytes = new Uint8Array([1, 2, 3]);

    test.each([
      [200, 600],
      [100, 300],
      [50, 200],
      [1, 200],
    ])('a store with a daily try-on cap of %i may have %i photos checked a day', async (dailyTryOnCap, allowed) => {
      shops.findShopByPublicKey.mockResolvedValue({ ...shop, dailyTryOnCap } as never);
      shops.findShopById.mockResolvedValue({ ...shop, dailyTryOnCap } as never);
      const { token } = await open();

      await StorefrontService.uploadPhoto({ token, origin: ORIGIN, ip: IP, bytes });

      expect(limits.photoChecksByShop.check).toHaveBeenCalledWith(shop.id, allowed);
    });

    test('a store past its daily photo checks costs nothing more: no AI check, nothing stored', async () => {
      const { token } = await open();
      limits.photoChecksByShop.check.mockReturnValue({ allowed: false, remaining: 0, retryAfterMs: 1000 });

      await expect(StorefrontService.uploadPhoto({ token, origin: ORIGIN, ip: IP, bytes })).resolves.toMatchObject({
        ok: false,
        reason: 'DAILY_CAP_REACHED',
      });
      expect(findPersonProblem).not.toHaveBeenCalled();
      expect(guessSize).not.toHaveBeenCalled();
      expect(putObject).not.toHaveBeenCalled();
    });

    test.each([
      [IP, IP],
      ['2001:db8:abcd:12::/64', '2001:db8:abcd::/48'],
    ])("counts photo checks of one caller (%s) against its own share of the store's allowance", async (ip, caller) => {
      const { token } = await open();

      await StorefrontService.uploadPhoto({ token, origin: ORIGIN, ip, bytes });

      expect(limits.photoChecksByShopAddress.check).toHaveBeenCalledWith(`${shop.id}|${caller}`);
    });

    test("one caller past its share is refused without using up the store's allowance", async () => {
      const { token } = await open();
      limits.photoChecksByShopAddress.check.mockReturnValue({ allowed: false, remaining: 0, retryAfterMs: 1000 });

      await expect(StorefrontService.uploadPhoto({ token, origin: ORIGIN, ip: IP, bytes })).resolves.toEqual({
        ok: false,
        reason: 'DAILY_CAP_REACHED',
      });
      expect(limits.photoChecksByShop.check).not.toHaveBeenCalled();
      expect(findPersonProblem).not.toHaveBeenCalled();
    });

    test("a file that is not a picture does not use up the store's photo checks", async () => {
      const { token } = await open();
      (prepareTryOnImage as jest.Mock).mockRejectedValue(new Error('not an image'));

      await StorefrontService.uploadPhoto({ token, origin: ORIGIN, ip: IP, bytes });

      expect(limits.photoChecksByShop.check).not.toHaveBeenCalled();
    });

    test('stores the cleaned photo under this shop and session and returns its key', async () => {
      const { token } = await open();
      const sessionId = verifyStorefrontToken(token)?.sessionId;

      const result = await StorefrontService.uploadPhoto({ token, origin: ORIGIN, ip: IP, bytes });

      expect(result).toEqual({ ok: true, photoKey: 'key-for-TryOnPerson' });
      expect(putObject).toHaveBeenCalledWith('TryOnPerson', shop.id, sessionId, 'image/jpeg', expect.any(Uint8Array));
    });

    test('tells the shopper at once when the photo has a problem, and stores nothing', async () => {
      const { token } = await open();
      (findPersonProblem as jest.Mock).mockResolvedValue('NO_PERSON');

      const result = await StorefrontService.uploadPhoto({ token, origin: ORIGIN, ip: IP, bytes });

      expect(result).toEqual({ ok: false, reason: 'PHOTO_PROBLEM', problem: 'NO_PERSON', message: expect.any(String) });
      expect(putObject).not.toHaveBeenCalled();
    });

    test('refuses bytes that are not an image', async () => {
      const { token } = await open();
      (prepareTryOnImage as jest.Mock).mockRejectedValue(new Error('not an image'));

      await expect(StorefrontService.uploadPhoto({ token, origin: ORIGIN, ip: IP, bytes })).resolves.toMatchObject({
        ok: false,
        reason: 'INVALID_PHOTO',
      });
      expect(putObject).not.toHaveBeenCalled();
    });

    test.each([['empty', new Uint8Array(0)], ['over 8 MB', new Uint8Array(8 * 1024 * 1024 + 1)]])(
      'refuses a photo that is %s before decoding it',
      async (_name, big) => {
        const { token } = await open();

        await expect(StorefrontService.uploadPhoto({ token, origin: ORIGIN, ip: IP, bytes: big })).resolves.toMatchObject({
          ok: false,
          reason: 'INVALID_PHOTO',
        });
        expect(prepareTryOnImage).not.toHaveBeenCalled();
      }
    );

    test('is rate limited per session and per IP before any work is done', async () => {
      const { token } = await open();
      limits.photoBySession.check.mockReturnValue({ allowed: false, remaining: 0, retryAfterMs: 1000 });

      await expect(StorefrontService.uploadPhoto({ token, origin: ORIGIN, ip: IP, bytes })).resolves.toMatchObject({
        ok: false,
        reason: 'RATE_LIMITED',
      });
      expect(prepareTryOnImage).not.toHaveBeenCalled();

      limits.photoBySession.check.mockReturnValue({ allowed: true, remaining: 1, retryAfterMs: 0 });
      limits.photoByIp.check.mockReturnValue({ allowed: false, remaining: 0, retryAfterMs: 1000 });
      await expect(StorefrontService.uploadPhoto({ token, origin: ORIGIN, ip: IP, bytes })).resolves.toMatchObject({
        ok: false,
        reason: 'RATE_LIMITED',
      });
    });
  });

  describe('startTryOn', () => {
    const request = (token: string, overrides: object = {}) => ({
      token,
      origin: ORIGIN,
      ip: IP,
      photoKey: 'tryon/person/x/y/1.jpg',
      productImageUrl: 'https://cdn.shopify.com/p.png',
      views: 'multi' as const,
      consent: true,
      ...overrides,
    });

    test('downloads the product image safely, stores it for this session and starts a job paid by the shop owner', async () => {
      const { token } = await open();
      const sessionId = verifyStorefrontToken(token)?.sessionId;

      const result = await StorefrontService.startTryOn(request(token));

      expect(result).toEqual({ ok: true, jobId: 'job-1' });
      expect(fetchProductImage).toHaveBeenCalledWith('https://cdn.shopify.com/p.png', {
        allowedHosts: ['cdn.shopify.com', 'www.example.com'],
      });
      expect(putObject).toHaveBeenCalledWith('TryOnProduct', shop.id, sessionId, 'image/png', expect.any(Uint8Array));
      expect(tryOn.createJob).toHaveBeenCalledWith({
        userId: shop.ownerId,
        personImageKey: 'tryon/person/x/y/1.jpg',
        productImageKey: 'key-for-TryOnProduct',
        consent: true,
        views: 'multi',
        storefront: { shopId: shop.id, sessionId },
      });
    });

    test('a Shopify shop on the free plan gets the front view only, even when multi-view is asked for', async () => {
      const freeShopify = { ...shop, platform: 'SHOPIFY', plan: 'FREE' };
      shops.findShopByPublicKey.mockResolvedValue(freeShopify as never);
      shops.findShopById.mockResolvedValue(freeShopify as never);
      const { token } = await open();

      await StorefrontService.startTryOn(request(token));

      expect(tryOn.createJob).toHaveBeenCalledWith(expect.objectContaining({ views: 'single' }));
    });

    test('a Shopify shop on a paid plan gets the views it asked for', async () => {
      const paidShopify = { ...shop, platform: 'SHOPIFY', plan: 'STARTER' };
      shops.findShopByPublicKey.mockResolvedValue(paidShopify as never);
      shops.findShopById.mockResolvedValue(paidShopify as never);
      const { token } = await open();

      await StorefrontService.startTryOn(request(token));

      expect(tryOn.createJob).toHaveBeenCalledWith(expect.objectContaining({ views: 'multi' }));
    });

    test('stops at the shop daily cap without touching the product url or creating a job', async () => {
      const { token } = await open();
      shops.countShopJobsSince.mockResolvedValue(200);

      await expect(StorefrontService.startTryOn(request(token))).resolves.toMatchObject({
        ok: false,
        reason: 'DAILY_CAP_REACHED',
      });
      expect(fetchProductImage).not.toHaveBeenCalled();
      expect(tryOn.createJob).not.toHaveBeenCalled();
    });

    test('counts the cap from the start of the current UTC day', async () => {
      const { token } = await open();

      await StorefrontService.startTryOn(request(token));

      const since = shops.countShopJobsSince.mock.calls[0][1];
      expect([since.getUTCHours(), since.getUTCMinutes(), since.getUTCSeconds()]).toEqual([0, 0, 0]);
    });

    test('refuses a product image that fails the safety rules', async () => {
      const { token } = await open();
      (fetchProductImage as jest.Mock).mockRejectedValue(new ProductImageError('host not allowed'));

      await expect(StorefrontService.startTryOn(request(token))).resolves.toMatchObject({
        ok: false,
        reason: 'INVALID_PRODUCT_IMAGE',
      });
      expect(tryOn.createJob).not.toHaveBeenCalled();
    });

    test.each([
      ['INSUFFICIENT_CREDITS', 'INSUFFICIENT_CREDITS'],
      ['DAILY_CAP_REACHED', 'DAILY_CAP_REACHED'],
      ['CONSENT_REQUIRED', 'CONSENT_REQUIRED'],
      ['INVALID_KEY', 'INVALID_PHOTO'],
    ])('maps the service result %s to %s', async (serviceReason, expected) => {
      const { token } = await open();
      tryOn.createJob.mockResolvedValue({ ok: false, reason: serviceReason as never });

      await expect(StorefrontService.startTryOn(request(token))).resolves.toMatchObject({ ok: false, reason: expected });
    });

    test('is rate limited per session and per IP', async () => {
      const { token } = await open();
      limits.tryOnBySession.check.mockReturnValue({ allowed: false, remaining: 0, retryAfterMs: 1000 });
      await expect(StorefrontService.startTryOn(request(token))).resolves.toMatchObject({ ok: false, reason: 'RATE_LIMITED' });

      limits.tryOnBySession.check.mockReturnValue({ allowed: true, remaining: 1, retryAfterMs: 0 });
      limits.tryOnByIp.check.mockReturnValue({ allowed: false, remaining: 0, retryAfterMs: 1000 });
      await expect(StorefrontService.startTryOn(request(token))).resolves.toMatchObject({ ok: false, reason: 'RATE_LIMITED' });
      expect(tryOn.createJob).not.toHaveBeenCalled();
    });
  });

  describe('a hosted store page', () => {
    const APP = 'https://mirrae.org';
    const hosted = { ...shop, platform: 'HOSTED', domain: 'riya', allowedOrigins: [], imageHosts: [] };
    const originalApp = process.env.NEXT_PUBLIC_APP_URL;

    beforeEach(() => {
      process.env.NEXT_PUBLIC_APP_URL = APP;
      shops.findShopByPublicKey.mockResolvedValue(hosted as never);
      shops.findShopById.mockResolvedValue(hosted as never);
      shops.countShopJobsSince.mockResolvedValue(0);
      tryOn.createJob.mockResolvedValue({ ok: true, jobId: 'job-1' });
      (putObject as jest.Mock).mockResolvedValue({ key: 'tryon/product/x', bucket: 'b' });
      (getObjectBytes as jest.Mock).mockResolvedValue({ bytes: new Uint8Array([2]), contentType: 'image/jpeg' });
    });

    afterAll(() => {
      process.env.NEXT_PUBLIC_APP_URL = originalApp;
    });

    const start = async (item: { productId?: string; productImageUrl?: string; views?: 'single' | 'multi' }) => {
      const session = await StorefrontService.openSession({ publicKey: hosted.publicKey, origin: APP, ip: IP });
      if (!session.ok) throw new Error(session.reason);
      return StorefrontService.startTryOn({ token: session.token, origin: APP, ip: IP, photoKey: 'k', views: 'single', consent: true, ...item });
    };

    test('is served only from our own address', async () => {
      const result = await StorefrontService.openSession({ publicKey: hosted.publicKey, origin: ORIGIN, ip: IP });

      expect(result).toMatchObject({ ok: false, reason: 'ORIGIN_NOT_ALLOWED' });
    });

    test('tries on one of its own items using the stored picture', async () => {
      (storeRepo.findVisibleProduct as jest.Mock).mockResolvedValue({ imageKey: 'catalog/a' });

      expect(await start({ productId: 'p1' })).toEqual({ ok: true, jobId: 'job-1' });
      expect(storeRepo.findVisibleProduct).toHaveBeenCalledWith(hosted.id, 'p1');
      expect(getObjectBytes).toHaveBeenCalledWith(expect.any(String), 'catalog/a', expect.any(Number));
      expect(fetchProductImage).not.toHaveBeenCalled();
    });

    test('an item that is hidden or from another store is refused', async () => {
      (storeRepo.findVisibleProduct as jest.Mock).mockResolvedValue(null);

      expect(await start({ productId: 'other' })).toEqual({ ok: false, reason: 'INVALID_PRODUCT_IMAGE' });
      expect(tryOn.createJob).not.toHaveBeenCalled();
    });

    const sizeChart = { unit: 'in', rows: [{ size: 'M', chest: 38, waist: null, weight: null }] };
    const upload = async (shopRow: unknown) => {
      shops.findShopById.mockResolvedValue(shopRow as never);
      (shops.findShopByPublicKey as jest.Mock).mockResolvedValue(shopRow);
      const session = await StorefrontService.openSession({ publicKey: hosted.publicKey, origin: APP, ip: IP });
      if (!session.ok) throw new Error(session.reason);
      return StorefrontService.uploadPhoto({ token: session.token, origin: APP, ip: IP, bytes: new Uint8Array([1]) });
    };

    test('suggests a size from the photo when the store has a size chart', async () => {
      (guessSize as jest.Mock).mockResolvedValue('M');

      const result = await upload({ ...hosted, storefrontConfig: { sizeChart } });

      expect(result).toEqual({ ok: true, photoKey: expect.any(String), sizeGuess: 'M' });
      expect(guessSize).toHaveBeenCalledWith(expect.objectContaining({ contentType: 'image/jpeg' }), sizeChart);
    });

    test('does not look at the body for a store without a size chart', async () => {
      const result = await upload(hosted);

      expect(result).toEqual({ ok: true, photoKey: expect.any(String) });
      expect(guessSize).not.toHaveBeenCalled();
    });

    test('the store setting is not cut down by the Shopify plan field every shop has', async () => {
      const multi = { ...hosted, plan: 'FREE', storefrontConfig: { views: 'multi' } };
      shops.findShopByPublicKey.mockResolvedValue(multi as never);
      shops.findShopById.mockResolvedValue(multi as never);
      (storeRepo.findVisibleProduct as jest.Mock).mockResolvedValue({ imageKey: 'catalog/a' });

      await start({ productId: 'p1', views: 'multi' });

      expect(tryOn.createJob).toHaveBeenCalledWith(expect.objectContaining({ views: 'multi' }));
    });

    test('a front-only request on a 3-view store is charged as one view (adding an item to a look)', async () => {
      const multi = { ...hosted, storefrontConfig: { views: 'multi' } };
      shops.findShopByPublicKey.mockResolvedValue(multi as never);
      shops.findShopById.mockResolvedValue(multi as never);
      (storeRepo.findVisibleProduct as jest.Mock).mockResolvedValue({ imageKey: 'catalog/a' });

      await start({ productId: 'p1', views: 'single' });

      expect(tryOn.createJob).toHaveBeenCalledWith(expect.objectContaining({ views: 'single' }));
    });

    test('a visitor cannot ask for more views than the merchant chose to pay for', async () => {
      (storeRepo.findVisibleProduct as jest.Mock).mockResolvedValue({ imageKey: 'catalog/a' });
      const session = await StorefrontService.openSession({ publicKey: hosted.publicKey, origin: APP, ip: IP });
      if (!session.ok) throw new Error(session.reason);

      await StorefrontService.startTryOn({ token: session.token, origin: APP, ip: IP, photoKey: 'k', productId: 'p1', views: 'multi', consent: true });

      expect(tryOn.createJob).toHaveBeenCalledWith(expect.objectContaining({ views: 'single' }));
    });

    test('an item with every size sold out cannot be tried on, even from an old page', async () => {
      (storeRepo.findVisibleProduct as jest.Mock).mockResolvedValue({ imageKey: 'catalog/a', sizes: ['S'], soldOutSizes: ['S'] });

      await expect(start({ productId: 'p1' })).resolves.toEqual({ ok: false, reason: 'INVALID_PRODUCT_IMAGE' });
      expect(tryOn.createJob).not.toHaveBeenCalled();
    });

    test('never downloads an address a visitor supplies', async () => {
      expect(await start({ productImageUrl: 'https://evil.example/p.png' })).toEqual({ ok: false, reason: 'INVALID_PRODUCT_IMAGE' });
      expect(fetchProductImage).not.toHaveBeenCalled();
    });
  });

  describe('getStatus', () => {
    test("returns the status of this session's own job", async () => {
      const { token } = await open();
      const sessionId = verifyStorefrontToken(token)?.sessionId;
      tryOn.getStatusForSession.mockResolvedValue({ status: 'processing' });

      const result = await StorefrontService.getStatus({ token, origin: ORIGIN, jobId: 'job-1' });

      expect(result).toEqual({ ok: true, status: { status: 'processing' } });
      expect(tryOn.getStatusForSession).toHaveBeenCalledWith('job-1', shop.id, sessionId);
    });

    test('reports NOT_FOUND for a job from another session', async () => {
      const { token } = await open();
      tryOn.getStatusForSession.mockResolvedValue(null);

      await expect(StorefrontService.getStatus({ token, origin: ORIGIN, jobId: 'job-9' })).resolves.toMatchObject({
        ok: false,
        reason: 'NOT_FOUND',
      });
    });
  });

  describe('recordEvent', () => {
    test('stores the event for this shop and session, and nothing personal', async () => {
      const { token } = await open();
      const sessionId = verifyStorefrontToken(token)?.sessionId;

      const result = await StorefrontService.recordEvent({ token, origin: ORIGIN, type: 'ADD_TO_CART' });

      expect(result).toEqual({ ok: true });
      expect(events.createStorefrontEvent).toHaveBeenCalledWith({ shopId: shop.id, sessionId, type: 'ADD_TO_CART' });
    });

    test('refuses a page that is not one of the shop\'s allowed origins', async () => {
      const { token } = await open();

      const result = await StorefrontService.recordEvent({ token, origin: 'https://evil.example', type: 'SHARED' });

      expect(result).toMatchObject({ ok: false, reason: 'ORIGIN_NOT_ALLOWED' });
      expect(events.createStorefrontEvent).not.toHaveBeenCalled();
    });

    test('refuses a forged token', async () => {
      const result = await StorefrontService.recordEvent({ token: 'forged', origin: ORIGIN, type: 'SHARED' });

      expect(result).toMatchObject({ ok: false, reason: 'INVALID_TOKEN' });
      expect(events.createStorefrontEvent).not.toHaveBeenCalled();
    });

    test('rate limits a session that floods events', async () => {
      const { token } = await open();
      limits.eventBySession.check.mockReturnValue({ allowed: false, remaining: 0, retryAfterMs: 5000 });

      const result = await StorefrontService.recordEvent({ token, origin: ORIGIN, type: 'RESULT_VIEWED' });

      expect(result).toMatchObject({ ok: false, reason: 'RATE_LIMITED' });
      expect(events.createStorefrontEvent).not.toHaveBeenCalled();
    });
  });
});
