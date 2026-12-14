import { NextRequest } from 'next/server';

import { refusal, reply, serverError } from '@/app/api/shopify/shopify-route-helpers';
import { authenticateShopifyRequest } from '@/lib/shopify/request';
import { ShopifyBillingService } from '@/services/internal/shopify-billing';
import { ShopifyPlanService } from '@/services/internal/shopify-plans';

export const dynamic = 'force-dynamic';

/** Adds the credits for any purchase the merchant has approved since the last visit. Safe to call any number of times. */
export async function POST(request: NextRequest) {
  try {
    const auth = authenticateShopifyRequest(request.headers.get('authorization'));
    if (!auth.ok) return refusal(auth);

    const session = { shop: auth.identity.shop, sessionToken: auth.token, config: auth.config };
    const [purchases, plans] = await Promise.all([ShopifyBillingService.syncPurchases(session), ShopifyPlanService.sync(session)]);
    if (purchases.ok && plans.ok) return reply({ success: true, data: { credited: purchases.credited, plan: plans.plan } });

    const notFound = (!purchases.ok && purchases.reason === 'NOT_FOUND') || (!plans.ok && plans.reason === 'NOT_FOUND');
    return notFound
      ? reply({ success: false, message: 'Shop not found' }, 404)
      : reply({ success: false, message: 'Could not reach Shopify. Please reload.' }, 502);
  } catch (error) {
    return serverError(error, 'syncing Shopify purchases');
  }
}
