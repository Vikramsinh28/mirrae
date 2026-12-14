import { isBillingTest, MAX_PENDING_CHARGES, PENDING_CHARGE_WINDOW_MS, returnUrlFor, safeConfirmationUrl } from '@/lib/shopify/billing';
import type { ShopifyConfig } from '@/lib/shopify/config';
import {
  allowanceLeft,
  currentUsage,
  findPaidPlan,
  periodEnd,
  PLAN_ORDER,
  PLANS,
  subscriptionNameFor,
  subscriptionStatusFromShopify,
  type Plan,
  type PlanId,
} from '@/lib/shopify/plans';
import {
  cancelRecurringSubscription,
  createRecurringSubscription,
  fetchSubscriptionStatuses,
  ShopifyApiError,
} from '@/services/external/shopify/admin';
import * as shopRepo from '@/services/repositories/shopify';
import * as subscriptionRepo from '@/services/repositories/shopify-subscription';

/**
 * Monthly plans for Shopify merchants, billed by Shopify every 30 days. The shop's plan only changes when Shopify
 * reports a subscription's status (page sync or webhook), never because the merchant asked for it.
 */

type Session = { shop: string; sessionToken: string; config: ShopifyConfig };

export interface PlanSummary {
  plan: PlanId;
  allowance: number;
  used: number;
  left: number;
  renewsAt: string;
  multiView: boolean;
  plans: Plan[];
}

export type SubscribeResult =
  | { ok: true; confirmationUrl: string }
  | { ok: false; reason: 'UNKNOWN_PLAN' | 'NOT_FOUND' | 'LOCKED' | 'ALREADY_ON_PLAN' | 'DOWNGRADE_VIA_FREE' | 'FROZEN' | 'TOO_MANY_PENDING' | 'SHOPIFY_ERROR' };

export type DowngradeResult = { ok: true; plan: PlanId } | { ok: false; reason: 'NOT_FOUND' | 'SHOPIFY_ERROR' };

export type PlanSyncResult = { ok: true; plan: PlanId } | { ok: false; reason: 'NOT_FOUND' | 'SHOPIFY_ERROR' };

/** Runs a Shopify call, turning a Shopify failure into a value and letting real bugs through. */
async function shopifyCall<T>(what: string, call: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false }> {
  try {
    return { ok: true, value: await call() };
  } catch (error) {
    if (!(error instanceof ShopifyApiError)) throw error;
    console.error(`Shopify plan ${what} failed:`, error.message);
    return { ok: false };
  }
}

/**
 * Asks Shopify for the status of every subscription of the shop that has not ended and records any change. A
 * subscription Shopify no longer knows is left alone (it is never guessed to be ended or active).
 */
async function reconcile(session: Session, shopId: string): Promise<{ ok: boolean }> {
  const open = await subscriptionRepo.listOpenSubscriptions(shopId);
  if (open.length === 0) return { ok: true };

  const listed = await shopifyCall('subscription statuses', () => fetchSubscriptionStatuses({ ...session, gids: open.map(row => row.gid) }));
  if (!listed.ok) return { ok: false };

  const known = new Map(open.map(row => [row.gid, row.status]));
  for (const { gid, status: raw } of listed.value) {
    const status = subscriptionStatusFromShopify(raw);
    if (status === null || status === known.get(gid)) continue;
    await subscriptionRepo.settleSubscription(gid, status);
  }
  return { ok: true };
}

/** What the merchant sees about their plan: the allowance left in this period and when it renews. */
export function planSummary(shop: { plan: PlanId; planPeriodStart: Date; planCreditsUsed: number }, now: Date = new Date()): PlanSummary {
  const usage = currentUsage({ plan: shop.plan, periodStart: shop.planPeriodStart, creditsUsed: shop.planCreditsUsed }, now);
  const plan = PLANS[shop.plan];
  return {
    plan: plan.id,
    allowance: plan.monthlyCredits,
    used: usage.creditsUsed,
    left: allowanceLeft(usage),
    renewsAt: periodEnd(usage).toISOString(),
    multiView: plan.multiView,
    plans: PLAN_ORDER.map(id => PLANS[id]),
  };
}

export class ShopifyPlanService {
  /** Starts a plan subscription: Shopify bills it every 30 days once the merchant approves, on the page this returns. */
  static async subscribe(input: Session & { planId: string }): Promise<SubscribeResult> {
    const plan = findPaidPlan(input.planId);
    if (!plan) return { ok: false, reason: 'UNKNOWN_PLAN' };

    const shop = await shopRepo.findShopifyShop(input.shop);
    if (!shop) return { ok: false, reason: 'NOT_FOUND' };
    if (shop.status === 'UNINSTALLED' || shop.status === 'SUSPENDED') return { ok: false, reason: 'LOCKED' };
    if (shop.plan === plan.id) return { ok: false, reason: 'ALREADY_ON_PLAN' };
    // Shopify refunds the unused part of a replaced plan, so a shop could use a big plan's month and then move to a
    // smaller one for its money back. Smaller plans go through Free, which ends the plan without a refund.
    if (PLAN_ORDER.indexOf(plan.id) < PLAN_ORDER.indexOf(shop.plan)) return { ok: false, reason: 'DOWNGRADE_VIA_FREE' };

    // A frozen plan (the store's own Shopify bill is unpaid) comes back by itself once paid; a second one would double-bill
    const open = await subscriptionRepo.listOpenSubscriptions(shop.id);
    if (open.some(row => row.status === 'FROZEN')) return { ok: false, reason: 'FROZEN' };

    const waiting = await subscriptionRepo.countRecentPendingSubscriptions(shop.id, new Date(Date.now() - PENDING_CHARGE_WINDOW_MS));
    if (waiting >= MAX_PENDING_CHARGES) return { ok: false, reason: 'TOO_MANY_PENDING' };

    const test = isBillingTest();
    const created = await shopifyCall('create subscription', () =>
      createRecurringSubscription({
        ...input,
        name: subscriptionNameFor(plan),
        priceUsd: plan.priceUsd,
        returnUrl: returnUrlFor(input.shop, input.config.clientId),
        test,
      })
    );
    if (!created.ok) return { ok: false, reason: 'SHOPIFY_ERROR' };

    const confirmationUrl = safeConfirmationUrl(created.value.confirmationUrl, input.shop);
    if (!confirmationUrl) return { ok: false, reason: 'SHOPIFY_ERROR' };

    await subscriptionRepo.createSubscription({
      shopId: shop.id,
      shopDomain: input.shop,
      gid: created.value.gid,
      plan: plan.id as Exclude<PlanId, 'FREE'>,
      priceUsd: plan.priceUsd,
      test,
    });
    return { ok: true, confirmationUrl };
  }

  /**
   * Back to the free plan. Running subscriptions are cancelled at Shopify (no refund for the rest of the period: the
   * allowance was already handed out), and ones still waiting for approval are closed here, so approving an old
   * approval page later cannot put the shop back on a paid plan.
   */
  static async downgradeToFree(input: Session): Promise<DowngradeResult> {
    const shop = await shopRepo.findShopifyShop(input.shop);
    if (!shop) return { ok: false, reason: 'NOT_FOUND' };

    // Shopify's word first: a subscription it already ended (a lost webhook) must not be cancelled again
    const reconciled = await reconcile(input, shop.id);
    if (!reconciled.ok) return { ok: false, reason: 'SHOPIFY_ERROR' };

    for (const { gid, status } of await subscriptionRepo.listOpenSubscriptions(shop.id)) {
      if (status === 'PENDING') {
        await subscriptionRepo.settleSubscription(gid, 'CANCELLED');
        continue;
      }
      const cancelled = await shopifyCall('cancel subscription', () => cancelRecurringSubscription({ ...input, gid }));
      if (!cancelled.ok) return { ok: false, reason: 'SHOPIFY_ERROR' };
      await subscriptionRepo.settleSubscription(gid, subscriptionStatusFromShopify(cancelled.value) ?? 'CANCELLED');
    }

    const after = await shopRepo.findShopifyShop(input.shop);
    return { ok: true, plan: after?.plan ?? 'FREE' };
  }

  /**
   * Brings every subscription that has not ended in line with Shopify: approvals, declines, and also ends or freezes
   * whose webhook never arrived. Called on every embedded page load; a shop with no open subscription (every free
   * shop) is answered from the database without calling Shopify.
   */
  static async sync(input: Session): Promise<PlanSyncResult> {
    const shop = await shopRepo.findShopifyShop(input.shop);
    if (!shop) return { ok: false, reason: 'NOT_FOUND' };

    const reconciled = await reconcile(input, shop.id);
    if (!reconciled.ok) return { ok: false, reason: 'SHOPIFY_ERROR' };

    const after = await shopRepo.findShopifyShop(input.shop);
    return { ok: true, plan: after?.plan ?? shop.plan };
  }

  /** A signed Shopify webhook says a subscription changed. It must be one of ours, for the shop that sent it. */
  static async applyWebhook(input: { shop: string; gid: string; status: unknown }): Promise<void> {
    const status = subscriptionStatusFromShopify(input.status);
    if (status === null || status === 'PENDING') return;

    const subscription = await subscriptionRepo.findSubscription(input.gid);
    if (!subscription || subscription.shopDomain !== input.shop) return;

    await subscriptionRepo.settleSubscription(input.gid, status);
  }
}
