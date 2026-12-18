import { PLAN_PERIOD_MS } from '@/lib/shopify/plans';
import {
  cancelRecurringSubscription,
  createRecurringSubscription,
  fetchSubscriptionStatuses,
  ShopifyApiError,
} from '@/services/external/shopify/admin';
import * as shopifyRepo from '@/services/repositories/shopify';
import * as subscriptionRepo from '@/services/repositories/shopify-subscription';
import { planSummary, ShopifyPlanService } from './shopify-plans';

jest.mock('@/services/external/shopify/admin', () => ({
  createRecurringSubscription: jest.fn(),
  cancelRecurringSubscription: jest.fn(),
  fetchSubscriptionStatuses: jest.fn(),
  ShopifyApiError: class extends Error {},
}));
jest.mock('@/services/repositories/shopify');
jest.mock('@/services/repositories/shopify-subscription');

const shops = shopifyRepo as jest.Mocked<typeof shopifyRepo>;
const subscriptions = subscriptionRepo as jest.Mocked<typeof subscriptionRepo>;
const createSubscription = createRecurringSubscription as jest.Mock;
const cancelSubscription = cancelRecurringSubscription as jest.Mock;
const fetchStatuses = fetchSubscriptionStatuses as jest.Mock;

const SHOP = 'my-store.myshopify.com';
const CONFIG = { clientId: 'client-id', clientSecret: 'secret' };
const session = { shop: SHOP, sessionToken: 'jwt', config: CONFIG };
const row = { id: 'shop-1', domain: SHOP, status: 'ACTIVE', ownerId: 9, plan: 'FREE' };
const GID = 'gid://shopify/AppSubscription/1';

beforeEach(() => {
  jest.resetAllMocks();
  shops.findShopifyShop.mockResolvedValue(row as never);
  subscriptions.countRecentPendingSubscriptions.mockResolvedValue(0);
  subscriptions.listOpenSubscriptions.mockResolvedValue([]);
  createSubscription.mockResolvedValue({ gid: GID, confirmationUrl: `https://${SHOP}/admin/charges/1/confirm` });
  delete process.env.SHOPIFY_BILLING_LIVE;
});

describe('ShopifyPlanService.subscribe', () => {
  test('asks Shopify to bill the plan price every 30 days, remembers it as pending, and returns the approval page', async () => {
    const result = await ShopifyPlanService.subscribe({ ...session, planId: 'GROWTH' });

    expect(result).toEqual({ ok: true, confirmationUrl: `https://${SHOP}/admin/charges/1/confirm` });
    expect(createSubscription).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Mirrae Growth', priceUsd: 39, returnUrl: `https://${SHOP}/admin/apps/client-id`, test: true })
    );
    expect(subscriptions.createSubscription).toHaveBeenCalledWith({ shopId: 'shop-1', shopDomain: SHOP, gid: GID, plan: 'GROWTH', priceUsd: 39, test: true });
    // The plan itself only changes when Shopify reports the subscription active
    expect(subscriptions.settleSubscription).not.toHaveBeenCalled();
  });

  test.each(['FREE', 'ENTERPRISE', '__proto__'])('refuses plan id %p without calling Shopify', async planId => {
    expect(await ShopifyPlanService.subscribe({ ...session, planId })).toEqual({ ok: false, reason: 'UNKNOWN_PLAN' });
    expect(createSubscription).not.toHaveBeenCalled();
  });

  test('refuses the plan the shop is already on', async () => {
    shops.findShopifyShop.mockResolvedValue({ ...row, plan: 'PRO' } as never);

    expect(await ShopifyPlanService.subscribe({ ...session, planId: 'PRO' })).toEqual({ ok: false, reason: 'ALREADY_ON_PLAN' });
  });

  test.each(['UNINSTALLED', 'SUSPENDED'])('refuses a %s shop', async status => {
    shops.findShopifyShop.mockResolvedValue({ ...row, status } as never);

    expect(await ShopifyPlanService.subscribe({ ...session, planId: 'STARTER' })).toEqual({ ok: false, reason: 'LOCKED' });
  });

  test('refuses when too many plan changes are already waiting for approval', async () => {
    subscriptions.countRecentPendingSubscriptions.mockResolvedValue(5);

    expect(await ShopifyPlanService.subscribe({ ...session, planId: 'STARTER' })).toEqual({ ok: false, reason: 'TOO_MANY_PENDING' });
    expect(createSubscription).not.toHaveBeenCalled();
  });

  test('never sends the merchant to an approval page that is not Shopify', async () => {
    createSubscription.mockResolvedValue({ gid: GID, confirmationUrl: 'https://evil.example.com/confirm' });

    expect(await ShopifyPlanService.subscribe({ ...session, planId: 'STARTER' })).toEqual({ ok: false, reason: 'SHOPIFY_ERROR' });
    expect(subscriptions.createSubscription).not.toHaveBeenCalled();
  });

  test('a Shopify failure is a SHOPIFY_ERROR', async () => {
    createSubscription.mockRejectedValue(new ShopifyApiError('refused'));
    jest.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(await ShopifyPlanService.subscribe({ ...session, planId: 'STARTER' })).toEqual({ ok: false, reason: 'SHOPIFY_ERROR' });
  });
});

describe('ShopifyPlanService.subscribe guards against refunds and double billing', () => {
  test('a smaller paid plan must go through Free (a replaced plan would be refunded)', async () => {
    shops.findShopifyShop.mockResolvedValue({ ...row, plan: 'PRO' } as never);

    expect(await ShopifyPlanService.subscribe({ ...session, planId: 'STARTER' })).toEqual({ ok: false, reason: 'DOWNGRADE_VIA_FREE' });
    expect(createSubscription).not.toHaveBeenCalled();
  });

  test('a bigger plan is allowed from a paid plan', async () => {
    shops.findShopifyShop.mockResolvedValue({ ...row, plan: 'STARTER' } as never);
    subscriptions.listOpenSubscriptions.mockResolvedValue([{ gid: GID, status: 'ACTIVE' }] as never);

    expect((await ShopifyPlanService.subscribe({ ...session, planId: 'PRO' })).ok).toBe(true);
  });

  test('refuses while a frozen subscription exists, so the shop is never billed twice', async () => {
    subscriptions.listOpenSubscriptions.mockResolvedValue([{ gid: GID, status: 'FROZEN' }] as never);

    expect(await ShopifyPlanService.subscribe({ ...session, planId: 'STARTER' })).toEqual({ ok: false, reason: 'FROZEN' });
    expect(createSubscription).not.toHaveBeenCalled();
  });
});

describe('ShopifyPlanService.downgradeToFree', () => {
  test('cancels the running subscription at Shopify and records the status Shopify answered', async () => {
    subscriptions.listOpenSubscriptions.mockResolvedValue([{ gid: GID, status: 'ACTIVE' }] as never);
    fetchStatuses.mockResolvedValue([{ gid: GID, status: 'ACTIVE' }]);
    cancelSubscription.mockResolvedValue('CANCELLED');
    shops.findShopifyShop.mockResolvedValueOnce({ ...row, plan: 'GROWTH' } as never).mockResolvedValueOnce(row as never);

    expect(await ShopifyPlanService.downgradeToFree(session)).toEqual({ ok: true, plan: 'FREE' });
    expect(cancelSubscription).toHaveBeenCalledWith(expect.objectContaining({ gid: GID }));
    expect(subscriptions.settleSubscription).toHaveBeenCalledWith(GID, 'CANCELLED');
  });

  test('closes subscriptions still waiting for approval, without calling Shopify to cancel them', async () => {
    subscriptions.listOpenSubscriptions.mockResolvedValue([{ gid: GID, status: 'PENDING' }] as never);
    fetchStatuses.mockResolvedValue([{ gid: GID, status: 'PENDING' }]);

    expect((await ShopifyPlanService.downgradeToFree(session)).ok).toBe(true);
    expect(cancelSubscription).not.toHaveBeenCalled();
    expect(subscriptions.settleSubscription).toHaveBeenCalledWith(GID, 'CANCELLED');
  });

  test('a subscription Shopify already ended (lost webhook) is recorded, not cancelled again', async () => {
    subscriptions.listOpenSubscriptions
      .mockResolvedValueOnce([{ gid: GID, status: 'ACTIVE' }] as never)
      .mockResolvedValueOnce([] as never);
    fetchStatuses.mockResolvedValue([{ gid: GID, status: 'CANCELLED' }]);

    expect((await ShopifyPlanService.downgradeToFree(session)).ok).toBe(true);
    expect(subscriptions.settleSubscription).toHaveBeenCalledWith(GID, 'CANCELLED');
    expect(cancelSubscription).not.toHaveBeenCalled();
  });

  test('keeps the plan when Shopify refuses the cancellation', async () => {
    subscriptions.listOpenSubscriptions.mockResolvedValue([{ gid: GID, status: 'ACTIVE' }] as never);
    fetchStatuses.mockResolvedValue([{ gid: GID, status: 'ACTIVE' }]);
    cancelSubscription.mockRejectedValue(new ShopifyApiError('refused'));
    jest.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(await ShopifyPlanService.downgradeToFree(session)).toEqual({ ok: false, reason: 'SHOPIFY_ERROR' });
    expect(subscriptions.settleSubscription).not.toHaveBeenCalled();
  });
});

describe('ShopifyPlanService.sync', () => {
  test('answers from the database without calling Shopify when no subscription is open (every free shop)', async () => {
    subscriptions.listOpenSubscriptions.mockResolvedValue([]);

    expect(await ShopifyPlanService.sync(session)).toEqual({ ok: true, plan: 'FREE' });
    expect(fetchStatuses).not.toHaveBeenCalled();
  });

  test('applies an approval, leaves still-pending ones alone, and reports the plan after it', async () => {
    subscriptions.listOpenSubscriptions.mockResolvedValue([
      { gid: GID, status: 'PENDING' },
      { gid: 'gid://shopify/AppSubscription/2', status: 'PENDING' },
    ] as never);
    fetchStatuses.mockResolvedValue([
      { gid: GID, status: 'ACTIVE' },
      { gid: 'gid://shopify/AppSubscription/2', status: 'PENDING' },
    ]);
    shops.findShopifyShop.mockResolvedValueOnce(row as never).mockResolvedValueOnce({ ...row, plan: 'STARTER' } as never);

    expect(await ShopifyPlanService.sync(session)).toEqual({ ok: true, plan: 'STARTER' });
    expect(subscriptions.settleSubscription).toHaveBeenCalledTimes(1);
    expect(subscriptions.settleSubscription).toHaveBeenCalledWith(GID, 'ACTIVE');
  });

  test('catches an end whose webhook never arrived', async () => {
    subscriptions.listOpenSubscriptions.mockResolvedValue([{ gid: GID, status: 'ACTIVE' }] as never);
    fetchStatuses.mockResolvedValue([{ gid: GID, status: 'CANCELLED' }]);

    await ShopifyPlanService.sync(session);

    expect(subscriptions.settleSubscription).toHaveBeenCalledWith(GID, 'CANCELLED');
  });

  test('never acts on a status it does not know', async () => {
    subscriptions.listOpenSubscriptions.mockResolvedValue([{ gid: GID, status: 'PENDING' }] as never);
    fetchStatuses.mockResolvedValue([{ gid: GID, status: 'ACCEPTED' }]);

    await ShopifyPlanService.sync(session);

    expect(subscriptions.settleSubscription).not.toHaveBeenCalled();
  });
});

describe('ShopifyPlanService.applyWebhook', () => {
  test('settles a known subscription of the shop that sent it', async () => {
    subscriptions.findSubscription.mockResolvedValue({ gid: GID, shopDomain: SHOP } as never);

    await ShopifyPlanService.applyWebhook({ shop: SHOP, gid: GID, status: 'CANCELLED' });

    expect(subscriptions.settleSubscription).toHaveBeenCalledWith(GID, 'CANCELLED');
  });

  test("ignores another shop's subscription, an unknown one, and unknown statuses", async () => {
    subscriptions.findSubscription.mockResolvedValueOnce({ gid: GID, shopDomain: 'other.myshopify.com' } as never).mockResolvedValueOnce(null);

    await ShopifyPlanService.applyWebhook({ shop: SHOP, gid: GID, status: 'ACTIVE' });
    await ShopifyPlanService.applyWebhook({ shop: SHOP, gid: GID, status: 'ACTIVE' });
    await ShopifyPlanService.applyWebhook({ shop: SHOP, gid: GID, status: 'whatever' });

    expect(subscriptions.settleSubscription).not.toHaveBeenCalled();
  });
});

describe('planSummary', () => {
  test('shows what is left this period and when it renews', () => {
    const start = new Date('2026-12-01T00:00:00Z');
    const summary = planSummary({ plan: 'STARTER', planPeriodStart: start, planCreditsUsed: 30 }, new Date('2026-12-10T00:00:00Z'));

    expect(summary).toMatchObject({ plan: 'STARTER', allowance: 150, used: 30, left: 120, multiView: true });
    expect(summary.renewsAt).toBe(new Date(start.getTime() + PLAN_PERIOD_MS).toISOString());
    expect(summary.plans.map(plan => plan.id)).toEqual(['FREE', 'STARTER', 'GROWTH', 'PRO']);
  });

  test('a period that is over shows a fresh allowance', () => {
    const start = new Date('2026-10-01T00:00:00Z');

    expect(planSummary({ plan: 'FREE', planPeriodStart: start, planCreditsUsed: 15 }, new Date('2026-12-10T00:00:00Z'))).toMatchObject({
      used: 0,
      left: 15,
    });
  });
});
