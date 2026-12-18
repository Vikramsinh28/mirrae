import { parseShopId, requireMerchant } from '@/app/api/shops/shop-route-helpers';
import { successResponse, validationErrorResponse } from '@/lib/utils/response/response';
import { formatZodError } from '@/lib/utils/validation/validation';
import { storeConfigPatchSchema } from '@/lib/store/config';
import { StoreService } from '@/services/internal/store';
import { NextRequest } from 'next/server';

import { storeError, storeNotFound } from '../store-route-helpers';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Params) {
  try {
    const merchant = await requireMerchant(request);
    if (!merchant.ok) return merchant.response;

    const shopId = parseShopId((await params).id);
    const result = shopId ? await StoreService.get(merchant.userId, shopId) : null;
    return result?.ok ? successResponse({ store: result.store }) : storeNotFound();
  } catch (error) {
    return storeError('loading a store', error);
  }
}

export async function PATCH(request: NextRequest, { params }: Params) {
  try {
    const merchant = await requireMerchant(request);
    if (!merchant.ok) return merchant.response;

    const shopId = parseShopId((await params).id);
    if (!shopId) return storeNotFound();

    const parsed = storeConfigPatchSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return validationErrorResponse('Invalid input data', formatZodError(parsed.error));

    const result = await StoreService.updateConfig(merchant.userId, shopId, parsed.data);
    return result.ok ? successResponse({ saved: true }) : storeNotFound();
  } catch (error) {
    return storeError('saving a store design', error);
  }
}
