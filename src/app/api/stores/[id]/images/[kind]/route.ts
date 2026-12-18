import { parseShopId, requireMerchant } from '@/app/api/shops/shop-route-helpers';
import { successResponse } from '@/lib/utils/response/response';
import { StoreService } from '@/services/internal/store';
import { storeImageKindSchema } from '@/validations/store';
import { NextRequest } from 'next/server';

import { badImage, readImageBody, storeError, storeNotFound } from '../../../store-route-helpers';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string; kind: string }> };

async function identify({ params }: Params) {
  const { id, kind } = await params;
  const shopId = parseShopId(id);
  const parsed = storeImageKindSchema.safeParse(kind);
  return shopId && parsed.success ? { shopId, kind: parsed.data } : null;
}

/** Sets the store's logo or cover picture. */
export async function PUT(request: NextRequest, context: Params) {
  try {
    const merchant = await requireMerchant(request);
    if (!merchant.ok) return merchant.response;

    const ids = await identify(context);
    if (!ids) return storeNotFound();

    const body = await readImageBody(request);
    if (!body.ok) return body.response;

    const result = await StoreService.setImage(merchant.userId, ids.shopId, ids.kind, body.bytes);
    if (result.ok) return successResponse({ saved: true });
    return result.reason === 'NOT_FOUND' ? storeNotFound() : badImage('We could not read that photo. Use a JPEG, PNG or WebP picture.');
  } catch (error) {
    return storeError('saving a store picture', error);
  }
}

export async function DELETE(request: NextRequest, context: Params) {
  try {
    const merchant = await requireMerchant(request);
    if (!merchant.ok) return merchant.response;

    const ids = await identify(context);
    const result = ids ? await StoreService.removeImage(merchant.userId, ids.shopId, ids.kind) : null;
    return result?.ok ? successResponse({ saved: true }) : storeNotFound();
  } catch (error) {
    return storeError('removing a store picture', error);
  }
}
