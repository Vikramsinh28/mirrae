import { NextRequest, NextResponse } from 'next/server';

import { BodyInterruptedError, MAX_PHOTO_BYTES, readBodyCapped } from '@/lib/storefront/http';
import { internalServerErrorResponse, notFoundResponse } from '@/lib/utils/response/response';

/** Shared by the hosted-store routes. */

export const storeNotFound = () => notFoundResponse('Store not found');

export const badImage = (message: string, status = 400) => NextResponse.json({ success: false, message }, { status });

/** The uploaded picture from the request body, or the response to send instead. */
export async function readImageBody(
  request: NextRequest
): Promise<{ ok: true; bytes: Uint8Array } | { ok: false; response: NextResponse }> {
  if (!request.headers.get('content-type')?.startsWith('image/')) {
    return { ok: false, response: badImage('Send the photo as an image', 415) };
  }
  try {
    const bytes = await readBodyCapped(request, MAX_PHOTO_BYTES);
    if (!bytes) return { ok: false, response: badImage('That photo is too large. Use one under 8 MB.', 413) };
    return bytes.byteLength > 0 ? { ok: true, bytes } : { ok: false, response: badImage('The photo is empty') };
  } catch (error) {
    if (error instanceof BodyInterruptedError) {
      return { ok: false, response: badImage('The upload was interrupted. Please try again.') };
    }
    throw error;
  }
}

export function storeError(context: string, error: unknown) {
  console.error(`Error ${context}:`, error);
  return internalServerErrorResponse();
}
