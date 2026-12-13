import { summariseCatalogue } from './catalogue';

const product = (title: string, type = '', images = 1) => ({ title, product_type: type, tags: [], images: Array.from({ length: images }, () => ({})) });

describe('summariseCatalogue', () => {
  test('counts clothing, photos and the garment kinds sold', () => {
    const result = summariseCatalogue({
      products: [product('Frill midi dress', 'Dresses'), product('Linen shirt', ''), product('Leather tote', 'Bags'), product('Wool cardigan', 'Knitwear', 0)],
    });

    expect(result).toEqual({ productCount: 4, withImages: 3, clothingShare: 0.75, categories: ['dresses', 'knitwear', 'tops'] });
  });

  test('anything that is not a Shopify catalogue reads as unknown', () => {
    expect(summariseCatalogue({ nope: 1 })).toBeNull();
    expect(summariseCatalogue(null)).toBeNull();
    expect(summariseCatalogue({ products: [] })).toBeNull();
  });
});
