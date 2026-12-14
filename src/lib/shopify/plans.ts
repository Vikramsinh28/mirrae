/**
 * Monthly plans for Shopify shops. Each plan gives the shop a number of credits every 30 days; try-ons are paid from
 * that allowance first and then from the owner's bought credits (packs). Prices live here, on the server side: the
 * client only ever names a plan id.
 *
 * Allowances (set 2026-12-14) keep about 40% gross margin at full use, from a cost of about $0.076 per credit
 * (see `billing.ts`). Raise them once a cheaper engine is in production.
 */

export type PlanId = 'FREE' | 'STARTER' | 'GROWTH' | 'PRO';
export type PaidPlanId = Exclude<PlanId, 'FREE'>;

export interface Plan {
  id: PlanId;
  name: string;
  priceUsd: number;
  monthlyCredits: number;
  /** Whether shoppers may get the front, side and back views (2 credits) instead of the front view only. */
  multiView: boolean;
}

export const PLANS: Readonly<Record<PlanId, Plan>> = {
  FREE: { id: 'FREE', name: 'Free', priceUsd: 0, monthlyCredits: 15, multiView: false },
  STARTER: { id: 'STARTER', name: 'Starter', priceUsd: 19, monthlyCredits: 150, multiView: true },
  GROWTH: { id: 'GROWTH', name: 'Growth', priceUsd: 39, monthlyCredits: 300, multiView: true },
  PRO: { id: 'PRO', name: 'Pro', priceUsd: 99, monthlyCredits: 750, multiView: true },
};

export const PLAN_ORDER: readonly PlanId[] = ['FREE', 'STARTER', 'GROWTH', 'PRO'];

/** The allowance renews every 30 days from the shop's first period start (Shopify bills plans every 30 days too). */
export const PLAN_PERIOD_MS = 30 * 24 * 60 * 60 * 1000;

export const findPaidPlan = (id: unknown): Plan | null =>
  typeof id === 'string' && id !== 'FREE' && Object.hasOwn(PLANS, id) ? PLANS[id as PaidPlanId] : null;

/** The name Shopify shows on the merchant's approval page and invoice; also how a subscription is mapped back to a plan. */
export const subscriptionNameFor = (plan: Plan): string => `Mirrae ${plan.name}`;

export function planFromSubscriptionName(name: string): PaidPlanId | null {
  const match = PLAN_ORDER.find(id => id !== 'FREE' && subscriptionNameFor(PLANS[id]) === name.trim());
  return (match as PaidPlanId | undefined) ?? null;
}

export interface PlanUsage {
  plan: PlanId;
  periodStart: Date;
  creditsUsed: number;
}

/**
 * The usage as it stands at `now`: when one or more whole periods have passed, the period start moves forward by
 * whole periods and the used credits go back to zero. The period never moves on a plan change, so switching plans
 * back and forth cannot hand out a fresh allowance.
 */
export function currentUsage(usage: PlanUsage, now: Date): PlanUsage {
  const elapsed = now.getTime() - usage.periodStart.getTime();
  if (elapsed < PLAN_PERIOD_MS) return usage;

  const periods = Math.floor(elapsed / PLAN_PERIOD_MS);
  return { ...usage, periodStart: new Date(usage.periodStart.getTime() + periods * PLAN_PERIOD_MS), creditsUsed: 0 };
}

export const periodEnd = (usage: PlanUsage): Date => new Date(usage.periodStart.getTime() + PLAN_PERIOD_MS);

/** Credits still left in this period's allowance (never negative: a downgrade can leave more used than allowed). */
export const allowanceLeft = (usage: PlanUsage): number => Math.max(0, PLANS[usage.plan].monthlyCredits - usage.creditsUsed);

/** How a charge is paid: as much as possible from the plan's allowance, the rest from bought credits. */
export function splitCharge(amount: number, left: number): { fromPlan: number; fromCredits: number } {
  const fromPlan = Math.min(amount, Math.max(0, left));
  return { fromPlan, fromCredits: amount - fromPlan };
}

/** The views a shopper actually gets: a plan without multi-view serves the front view only. */
export const viewsForPlan = (plan: PlanId, requested: 'single' | 'multi'): 'single' | 'multi' =>
  PLANS[plan].multiView ? requested : 'single';

export type SubscriptionStatus = 'PENDING' | 'ACTIVE' | 'DECLINED' | 'EXPIRED' | 'CANCELLED' | 'FROZEN';

const KNOWN_SUBSCRIPTION_STATUSES: readonly string[] = ['PENDING', 'ACTIVE', 'DECLINED', 'EXPIRED', 'CANCELLED', 'FROZEN'];

/** Shopify's subscription status as ours, or null for anything unknown: only an explicit ACTIVE turns a plan on. */
export function subscriptionStatusFromShopify(value: unknown): SubscriptionStatus | null {
  if (typeof value !== 'string') return null;
  const status = value.trim().toUpperCase();
  return KNOWN_SUBSCRIPTION_STATUSES.includes(status) ? (status as SubscriptionStatus) : null;
}
