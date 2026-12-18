import { z } from 'zod';

export const storefrontSessionSchema = z.object({
  publicKey: z.string().min(1).max(128).startsWith('pk_'),
});

const tryOnFields = z.object({
  photoKey: z.string().min(1).max(512),
  // A store's own website sends the picture address; a hosted store page sends the item's id. Exactly one.
  productImageUrl: z.string().url().max(2048).optional(),
  productId: z.string().uuid().optional(),
  // 'single' = front view (1 credit); 'multi' = front + side + back (2 credits)
  views: z.enum(['single', 'multi']).default('single'),
  consent: z.literal(true, {
    errorMap: () => ({ message: 'Consent to process the photo is required' }),
  }),
});

export const storefrontTryOnSchema = tryOnFields.refine(
  input => (input.productImageUrl === undefined) !== (input.productId === undefined),
  { message: 'Send either productImageUrl or productId', path: ['productImageUrl'] }
);

export const storefrontStatusQuerySchema = z.object({
  jobId: z.string().uuid('jobId must be a valid id'),
});

export const storefrontEventSchema = z.object({
  type: z.enum(['WIDGET_OPENED', 'RESULT_VIEWED', 'ADD_TO_CART', 'SHARED']),
});
