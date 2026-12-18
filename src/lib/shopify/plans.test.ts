import {
  allowanceLeft,
  currentUsage,
  findPaidPlan,
  PLAN_ORDER,
  PLAN_PERIOD_MS,
  periodEnd,
  planFromSubscriptionName,
  PLANS,
  splitCharge,
  subscriptionNameFor,
  subscriptionStatusFromShopify,
  viewsForPlan,
} from './plans';

// Cost per credit with retries (see billing.ts); every paid plan must keep this margin at full use.
const COST_PER_CREDIT_USD = 0.076;
const MIN_MARGIN = 0.38;

const start = new Date('2026-12-01T00:00:00Z');
const at = (ms: number) => new Date(start.getTime() + ms);

describe('plans', () => {
  test('plans grow in price and allowance in their listed order', () => {
    const plans = PLAN_ORDER.map(id => PLANS[id]);

    plans.slice(1).forEach((plan, index) => {
      expect(plan.priceUsd).toBeGreaterThan(plans[index].priceUsd);
      expect(plan.monthlyCredits).toBeGreaterThan(plans[index].monthlyCredits);
    });
  });

  test('every paid plan keeps its margin even when the whole allowance is used', () => {
    PLAN_ORDER.filter(id => id !== 'FREE').forEach(id => {
      const plan = PLANS[id];
      const margin = 1 - (plan.monthlyCredits * COST_PER_CREDIT_USD) / plan.priceUsd;

      expect(margin).toBeGreaterThanOrEqual(MIN_MARGIN);
    });
  });

  test('the free plan serves the front view only; paid plans serve multi-view', () => {
    expect(viewsForPlan('FREE', 'multi')).toBe('single');
    expect(viewsForPlan('FREE', 'single')).toBe('single');
    expect(viewsForPlan('STARTER', 'multi')).toBe('multi');
    expect(viewsForPlan('PRO', 'single')).toBe('single');
  });

  test('findPaidPlan answers only for a known paid plan id', () => {
    expect(findPaidPlan('GROWTH')).toBe(PLANS.GROWTH);
    expect(findPaidPlan('FREE')).toBeNull();
    expect(findPaidPlan('growth')).toBeNull();
    expect(findPaidPlan('__proto__')).toBeNull();
    expect(findPaidPlan('toString')).toBeNull();
    expect(findPaidPlan(42)).toBeNull();
  });

  test('a subscription name maps back to its plan, and nothing else does', () => {
    expect(planFromSubscriptionName(subscriptionNameFor(PLANS.PRO))).toBe('PRO');
    expect(planFromSubscriptionName(subscriptionNameFor(PLANS.FREE))).toBeNull();
    expect(planFromSubscriptionName('Some other app')).toBeNull();
  });
});

describe('currentUsage', () => {
  const usage = { plan: 'STARTER' as const, periodStart: start, creditsUsed: 40 };

  test('keeps the usage inside the period', () => {
    expect(currentUsage(usage, at(PLAN_PERIOD_MS - 1))).toBe(usage);
  });

  test('starts a new period with nothing used once the period is over', () => {
    expect(currentUsage(usage, at(PLAN_PERIOD_MS))).toEqual({ ...usage, periodStart: at(PLAN_PERIOD_MS), creditsUsed: 0 });
  });

  test('skips whole idle periods, keeping the same renewal day', () => {
    const later = currentUsage(usage, at(3 * PLAN_PERIOD_MS + 5_000));

    expect(later.periodStart).toEqual(at(3 * PLAN_PERIOD_MS));
    expect(periodEnd(later)).toEqual(at(4 * PLAN_PERIOD_MS));
    expect(later.creditsUsed).toBe(0);
  });

  test('does not change the usage it was given', () => {
    currentUsage(usage, at(2 * PLAN_PERIOD_MS));

    expect(usage.creditsUsed).toBe(40);
    expect(usage.periodStart).toBe(start);
  });
});

describe('allowanceLeft and splitCharge', () => {
  test('allowance left is the plan allowance minus what was used, never below zero', () => {
    expect(allowanceLeft({ plan: 'FREE', periodStart: start, creditsUsed: 4 })).toBe(11);
    // A downgrade from Starter after using 100 leaves nothing on Free, not a negative number
    expect(allowanceLeft({ plan: 'FREE', periodStart: start, creditsUsed: 100 })).toBe(0);
  });

  test('a charge is paid from the plan first, the rest from bought credits', () => {
    expect(splitCharge(2, 5)).toEqual({ fromPlan: 2, fromCredits: 0 });
    expect(splitCharge(2, 1)).toEqual({ fromPlan: 1, fromCredits: 1 });
    expect(splitCharge(1, 0)).toEqual({ fromPlan: 0, fromCredits: 1 });
    expect(splitCharge(1, -3)).toEqual({ fromPlan: 0, fromCredits: 1 });
  });
});

describe('subscriptionStatusFromShopify', () => {
  test('reads known statuses and refuses anything else', () => {
    expect(subscriptionStatusFromShopify('active')).toBe('ACTIVE');
    expect(subscriptionStatusFromShopify(' CANCELLED ')).toBe('CANCELLED');
    expect(subscriptionStatusFromShopify('ACCEPTED')).toBeNull();
    expect(subscriptionStatusFromShopify(null)).toBeNull();
  });
});
