import { z } from 'zod';

/** Reads a Shopify store's public catalogue (/products.json) for what it sells. Clothing is what we can try on. */

export interface CatalogueSummary {
  productCount: number;
  withImages: number;
  clothingShare: number;
  categories: string[];
}

const GARMENTS: Record<string, string[]> = {
  dresses: ['dress', 'gown', 'frock'],
  tops: ['shirt', 'blouse', 'top', 'tee', 't-shirt', 'tshirt', 'polo', 'tunic'],
  trousers: ['trouser', 'jean', 'pant', 'chino', 'short', 'legging', 'jogger'],
  skirts: ['skirt'],
  outerwear: ['jacket', 'coat', 'blazer', 'gilet', 'parka', 'hoodie'],
  knitwear: ['knit', 'jumper', 'sweater', 'cardigan', 'sweatshirt'],
  suits: ['suit', 'waistcoat'],
  jumpsuits: ['jumpsuit', 'playsuit', 'dungaree'],
  ethnic: ['saree', 'sari', 'kurta', 'kurti', 'lehenga', 'abaya', 'kaftan', 'salwar', 'sherwani'],
};
const MATCHERS = Object.entries(GARMENTS).map(([category, words]) => ({ category, pattern: new RegExp(`\\b(${words.join('|')})`, 'i') }));

const catalogueSchema = z.object({
  products: z
    .array(
      z.object({
        title: z.string().default(''),
        product_type: z.string().nullish(),
        tags: z.union([z.array(z.string()), z.string()]).nullish(),
        images: z.array(z.unknown()).nullish(),
      })
    )
    .min(1),
});

export function summariseCatalogue(json: unknown): CatalogueSummary | null {
  const parsed = catalogueSchema.safeParse(json);
  if (!parsed.success) return null;
  const { products } = parsed.data;

  const kinds = products.map(product => {
    const tags = Array.isArray(product.tags) ? product.tags.join(' ') : (product.tags ?? '');
    const text = `${product.title} ${product.product_type ?? ''} ${tags}`;
    return MATCHERS.filter(({ pattern }) => pattern.test(text)).map(({ category }) => category);
  });
  const clothing = kinds.filter(found => found.length > 0).length;

  return {
    productCount: products.length,
    withImages: products.filter(product => (product.images?.length ?? 0) > 0).length,
    clothingShare: Math.round((clothing / products.length) * 100) / 100,
    categories: [...new Set(kinds.flat())].sort(),
  };
}
