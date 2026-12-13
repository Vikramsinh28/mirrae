import { QUALIFIED_SCORE, scoreLead, type ScoreFacts } from './score';

const base: ScoreFacts = {
  isShopify: null,
  hasBusinessEmail: false,
  hasAnyEmail: false,
  catalogue: null,
  company: null,
  country: null,
};

describe('scoreLead', () => {
  test('a UK clothing brand on Shopify with a business address and an active company scores 100', () => {
    const result = scoreLead({
      isShopify: true,
      hasBusinessEmail: true,
      hasAnyEmail: true,
      catalogue: { productCount: 40, withImages: 40, clothingShare: 0.9, categories: ['dresses'] },
      company: { status: 'active', type: 'ltd' },
      country: 'GB',
    });

    expect(result.score).toBe(100);
    expect(result.breakdown.map(item => item.reason)).toEqual(['Sells clothing', 'On Shopify', 'Business address found', 'Active UK company', 'Products have photos', 'Country we can email']);
  });

  test('not clothing, no address and a dissolved company sink the score to zero', () => {
    const result = scoreLead({ ...base, catalogue: { productCount: 10, withImages: 10, clothingShare: 0, categories: [] }, company: { status: 'dissolved', type: 'ltd' } });

    expect(result.score).toBe(0);
    expect(result.breakdown).toEqual([
      { reason: 'Does not sell clothing', points: -50 },
      { reason: 'No address found', points: -20 },
      { reason: 'Company not active', points: -40 },
    ]);
  });

  test('unknown facts give no points either way', () => {
    expect(scoreLead({ ...base, hasAnyEmail: true })).toEqual({ score: 0, breakdown: [] });
  });

  test('a personal address only counts as an address, not a business one', () => {
    const result = scoreLead({ ...base, isShopify: true, hasAnyEmail: true, country: 'GB' });
    expect(result.score).toBe(30);
  });

  test('the suggested bar for qualified is 60', () => {
    expect(QUALIFIED_SCORE).toBe(60);
  });
});
