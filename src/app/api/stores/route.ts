import { conflictResponse, requireMerchant } from '@/app/api/shops/shop-route-helpers';
import { successResponse, validationErrorResponse } from '@/lib/utils/response/response';
import { formatZodError } from '@/lib/utils/validation/validation';
import { MAX_SHOPS_PER_OWNER } from '@/services/internal/shop';
import { StoreService } from '@/services/internal/store';
import { createStoreSchema } from '@/validations/store';
import { NextRequest } from 'next/server';

import { storeError } from './store-route-helpers';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const merchant = await requireMerchant(request);
    if (!merchant.ok) return merchant.response;

    const parsed = createStoreSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return validationErrorResponse('Invalid input data', formatZodError(parsed.error));

    const result = await StoreService.create(merchant.userId, parsed.data);
    if (result.ok) return successResponse({ shopId: result.shopId }, 201);

    return conflictResponse(
      result.reason === 'LIMIT_REACHED'
        ? `You can have up to ${MAX_SHOPS_PER_OWNER} shops.`
        : 'That link name is taken. Try another one.'
    );
  } catch (error) {
    return storeError('creating a store', error);
  }
}
