import { prisma } from '@/lib/prisma';
import { currentUsage, type PaidPlanId, type PlanId, type SubscriptionStatus } from '@/lib/shopify/plans';

/** Data access for monthly plan subscriptions made through Shopify Billing. */

export interface NewSubscription {
  shopId: string;
  shopDomain: string;
  gid: string;
  plan: PaidPlanId;
  priceUsd: number;
  test: boolean;
}

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

const ENDED: readonly SubscriptionStatus[] = ['DECLINED', 'EXPIRED', 'CANCELLED'];

export const createSubscription = (data: NewSubscription) => prisma.shopifySubscription.create({ data });

export const findSubscription = (gid: string) => prisma.shopifySubscription.findUnique({ where: { gid } });

/** Subscriptions of a shop that have not ended (waiting, running or frozen), with their status as we last saw it. */
export const listOpenSubscriptions = (shopId: string) =>
  prisma.shopifySubscription.findMany({
    where: { shopId, status: { in: ['PENDING', 'ACTIVE', 'FROZEN'] } },
    orderBy: { createdAt: 'desc' },
    select: { gid: true, status: true },
  });

export const countRecentPendingSubscriptions = (shopId: string, since: Date) =>
  prisma.shopifySubscription.count({ where: { shopId, status: 'PENDING', createdAt: { gte: since } } });

/**
 * A paid plan just became active: its allowance period starts today, so it renews on the day Shopify bills it. The
 * credits already used in the current period are kept, so starting a plan never hands out a fresh allowance.
 */
async function startPaidPeriod(tx: Tx, shopId: string, now: Date): Promise<void> {
  const shop = await tx.shop.findUniqueOrThrow({ where: { id: shopId }, select: { plan: true, planPeriodStart: true, planCreditsUsed: true } });
  const usage = currentUsage({ plan: shop.plan, periodStart: shop.planPeriodStart, creditsUsed: shop.planCreditsUsed }, now);
  await tx.shop.update({ where: { id: shopId }, data: { planPeriodStart: now, planCreditsUsed: usage.creditsUsed } });
}

/** The shop's plan is the plan of its most recently activated ACTIVE subscription, or FREE when it has none. */
async function refreshShopPlan(tx: Tx, shopId: string): Promise<PlanId> {
  const active = await tx.shopifySubscription.findFirst({
    where: { shopId, status: 'ACTIVE' },
    orderBy: { activatedAt: 'desc' },
    select: { plan: true },
  });
  const plan = active?.plan ?? 'FREE';
  await tx.shop.update({ where: { id: shopId }, data: { plan } });
  return plan;
}

/**
 * Records Shopify's status for a subscription and sets the shop's plan to match, in one transaction with the shop
 * row locked, so the page sync and the webhook can both report it in any order. A subscription that ended never
 * comes back; a FROZEN one (the store's own Shopify bill is unpaid) can become ACTIVE again.
 * Returns the shop's plan afterwards, or null when the subscription is unknown or no longer belongs to a shop.
 */
export async function settleSubscription(gid: string, status: SubscriptionStatus, now: Date = new Date()): Promise<PlanId | null> {
  return prisma.$transaction(async tx => {
    const subscription = await tx.shopifySubscription.findUnique({ where: { gid }, select: { shopId: true, status: true } });
    if (!subscription?.shopId) return null;

    await tx.$queryRaw`SELECT id FROM "Shop" WHERE id = ${subscription.shopId}::uuid FOR UPDATE`;

    const current = await tx.shopifySubscription.findUniqueOrThrow({ where: { gid }, select: { status: true } });
    const canChange = !ENDED.includes(current.status) && current.status !== status;
    if (canChange && status === 'ACTIVE') await startPaidPeriod(tx, subscription.shopId, now);
    if (canChange) {
      await tx.shopifySubscription.update({
        where: { gid },
        data: {
          status,
          ...(status === 'ACTIVE' ? { activatedAt: now } : {}),
          ...(ENDED.includes(status) ? { endedAt: now } : {}),
        },
      });
    }
    return refreshShopPlan(tx, subscription.shopId);
  });
}
