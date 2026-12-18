import { parseShopId, requireMerchant } from '@/app/api/shops/shop-route-helpers';
import { successResponse, validationErrorResponse } from '@/lib/utils/response/response';
import { formatZodError } from '@/lib/utils/validation/validation';
import { StoreService } from '@/services/internal/store';
import { updateProductSchema } from '@/validations/store';
import { NextRequest } from 'next/server';

import { storeError, storeNotFound } from '../../../store-route-helpers';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string; productId: string }> };

async function identify({ params }: Params) {
  const { id, productId } = await params;
  const shopId = parseShopId(id);
  const itemId = parseShopId(productId);
  return shopId && itemId ? { shopId, itemId } : null;
}

export async function PATCH(request: NextRequest, context: Params) {
  try {
    const merchant = await requireMerchant(request);
    if (!merchant.ok) return merchant.response;

    const ids = await identify(context);
    if (!ids) return storeNotFound();

    const parsed = updateProductSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return validationErrorResponse('Invalid input data', formatZodError(parsed.error));

    const result = await StoreService.updateProduct(merchant.userId, ids.shopId, ids.itemId, parsed.data);
    return result.ok ? successResponse({ saved: true }) : storeNotFound();
  } catch (error) {
    return storeError('changing an item', error);
  }
}

export async function DELETE(request: NextRequest, context: Params) {
  try {
    const merchant = await requireMerchant(request);
    if (!merchant.ok) return merchant.response;

    const ids = await identify(context);
    const result = ids ? await StoreService.deleteProduct(merchant.userId, ids.shopId, ids.itemId) : null;
    return result?.ok ? successResponse({ deleted: true }) : storeNotFound();
  } catch (error) {
    return storeError('deleting an item', error);
  }
}
