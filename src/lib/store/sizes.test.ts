import { itemSizesSchema, keepSoldOut, parseSizeList } from './sizes';

describe('parseSizeList', () => {
  test.each([
    ['S, M, L', ['S', 'M', 'L']],
    [' 32 34,  36 ', ['32', '34', '36']],
    ['s/m/l', ['s', 'm', 'l']],
    ['Free size', ['Free size']],
    ['M, m, M', ['M']],
    ['UK 8, UK 10', ['UK 8', 'UK 10']],
    ['2-3 Y, 4-5 Y', ['2-3 Y', '4-5 Y']],
    ['6 months, 12 months', ['6 months', '12 months']],
    ['UK 8', ['UK 8']],
    ['S M L XL XXL', ['S', 'M', 'L', 'XL', 'XXL']],
    ['', []],
  ])('reads %p', (text, sizes) => {
    expect(parseSizeList(text)).toEqual(sizes);
  });
});

describe('itemSizesSchema', () => {
  test('refuses long names and too many sizes', () => {
    expect(itemSizesSchema.safeParse(['Extra extra large']).success).toBe(false);
    expect(itemSizesSchema.safeParse(Array.from({ length: 13 }, (_, i) => `${i}`)).success).toBe(false);
    expect(itemSizesSchema.safeParse(['S', 'Free size']).success).toBe(true);
  });
});

describe('keepSoldOut', () => {
  test('follows the sizes the item comes in, however they are capitalised', () => {
    expect(keepSoldOut(['S', 'M', 'L'], ['l', 'XXL'])).toEqual(['L']);
  });
});
