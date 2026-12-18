import { parseShopId, requireMerchant } from '@/app/api/shops/shop-route-helpers';
import { successResponse, validationErrorResponse } from '@/lib/utils/response/response';
import { formatZodError } from '@/lib/utils/validation/validation';
import { MAX_PRODUCTS_PER_STORE, StoreService } from '@/services/internal/store';
import { newProductSchema } from '@/validations/store';
import { NextRequest } from 'next/server';

import { badImage, readImageBody, storeError, storeNotFound } from '../../store-route-helpers';

export const dynamic = 'force-dynamic';

/** Adds one item: the picture is the request body, its details are in the address. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const merchant = await requireMerchant(request);
    if (!merchant.ok) return merchant.response;

    const shopId = parseShopId((await params).id);
    if (!shopId) return storeNotFound();

    const query = request.nextUrl.searchParams;
    const details = newProductSchema.safeParse({
      name: query.get('name') ?? '',
      priceLabel: query.get('priceLabel'),
      category: query.get('category'),
      sizes: query.get('sizes'),
    });
    if (!details.success) return validationErrorResponse('Invalid input data', formatZodError(details.error));

    const body = await readImageBody(request);
    if (!body.ok) return body.response;

    const result = await StoreService.addProduct(merchant.userId, shopId, body.bytes, details.data);
    if (result.ok) return successResponse({ product: result.product }, 201);
    if (result.reason === 'NOT_FOUND') return storeNotFound();
    return badImage(
      result.reason === 'LIMIT_REACHED'
        ? `A store can have up to ${MAX_PRODUCTS_PER_STORE} items.`
        : 'We could not read that photo. Use a JPEG, PNG or WebP picture.'
    );
  } catch (error) {
    return storeError('adding an item', error);
  }
}
