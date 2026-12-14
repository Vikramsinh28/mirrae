import { NextRequest } from 'next/server';
import { z } from 'zod';

import { refusal, reply, serverError } from '@/app/api/shopify/shopify-route-helpers';
import { authenticateShopifyRequest } from '@/lib/shopify/request';
import { ShopifyPlanService } from '@/services/internal/shopify-plans';

export const dynamic = 'force-dynamic';

const planSchema = z.object({ planId: z.enum(['FREE', 'STARTER', 'GROWTH', 'PRO']) });

/**
 * Changes the shop's monthly plan. A paid plan returns the Shopify page where the merchant approves it (the plan
 * changes once Shopify reports it active); FREE cancels the running subscription at once.
 */
export async function POST(request: NextRequest) {
  try {
    const auth = authenticateShopifyRequest(request.headers.get('authorization'));
    if (!auth.ok) return refusal(auth);

    const body = planSchema.safeParse(await request.json().catch(() => null));
    if (!body.success) return reply({ success: false, message: 'Invalid input data' }, 400);

    const session = { shop: auth.identity.shop, sessionToken: auth.token, config: auth.config };

    if (body.data.planId === 'FREE') {
      const result = await ShopifyPlanService.downgradeToFree(session);
      if (result.ok) return reply({ success: true, data: { plan: result.plan } });
      return result.reason === 'NOT_FOUND'
        ? reply({ success: false, message: 'Shop not found' }, 404)
        : reply({ success: false, message: 'Shopify could not cancel the plan. Please try again.' }, 502);
    }

    const result = await ShopifyPlanService.subscribe({ ...session, planId: body.data.planId });
    if (result.ok) return reply({ success: true, data: { confirmationUrl: result.confirmationUrl } });

    const failures = {
      UNKNOWN_PLAN: reply({ success: false, message: 'That plan does not exist' }, 400),
      NOT_FOUND: reply({ success: false, message: 'Shop not found' }, 404),
      LOCKED: reply({ success: false, message: 'The plan cannot be changed for this shop right now. Please contact support.' }, 403),
      ALREADY_ON_PLAN: reply({ success: false, message: 'You are already on this plan' }, 409),
      DOWNGRADE_VIA_FREE: reply({ success: false, message: 'To move to a smaller plan, switch to Free first, then choose it.' }, 409),
      FROZEN: reply(
        { success: false, message: 'Your plan is on hold until your Shopify bill is paid. It comes back by itself once the bill is settled.' },
        409
      ),
      TOO_MANY_PENDING: reply(
        { success: false, message: 'Several plan changes are already waiting for your approval. Approve one in Shopify, or try again tomorrow.' },
        429
      ),
      SHOPIFY_ERROR: reply({ success: false, message: 'Shopify could not start the plan change. Please try again.' }, 502),
    } as const;
    return failures[result.reason];
  } catch (error) {
    return serverError(error, 'changing the Shopify plan');
  }
}
