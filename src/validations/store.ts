import { z } from 'zod';

import { itemSizesSchema, parseSizeList } from '@/lib/store/sizes';
import { isValidSlug } from '@/lib/store/slug';

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform(value => value || null)
    .nullable();

export const createStoreSchema = z.object({
  name: z.string().trim().min(1, 'Enter your shop name').max(80),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .refine(isValidSlug, 'Use 3 to 40 small letters, numbers or dashes, like riya-boutique'),
});

export const newProductSchema = z.object({
  name: z.string().trim().min(1).max(80),
  priceLabel: optionalText(20).default(null),
  category: optionalText(30).default(null),
  // Sent in the upload address as one line: "S, M, L".
  sizes: z
    .string()
    .nullish()
    .transform(text => parseSizeList(text ?? ''))
    .pipe(itemSizesSchema),
});

export const updateProductSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    priceLabel: optionalText(20),
    category: optionalText(30),
    hidden: z.boolean(),
    sizes: itemSizesSchema,
    soldOutSizes: itemSizesSchema,
  })
  .partial()
  .strict()
  .refine(changes => Object.keys(changes).length > 0, 'Nothing to change');

export const storeImageKindSchema = z.enum(['logo', 'cover']);

export type CreateStoreInput = z.infer<typeof createStoreSchema>;
export type NewProductInput = z.infer<typeof newProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
export type StoreImageKind = z.infer<typeof storeImageKindSchema>;
