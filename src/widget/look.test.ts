import { lookChoices, matchOptions, missingSize, type MatchItem } from './look';

const match = (productId: string, category: string | null, soldOut: boolean[] = []): MatchItem => ({
  productId,
  name: productId,
  imageUrl: `https://s3/${productId}.jpg`,
  category,
  sizes: soldOut.map((isSoldOut, index) => ({ label: `S${index}`, soldOut: isSoldOut })),
});

const ids = (items: MatchItem[]) => items.map(item => item.productId);

describe('matchOptions (what can still be added to the look)', () => {
  const catalogue = [match('shirt', 'Tops'), match('other-shirt', 'Tops'), match('jeans', 'Bottoms'), match('loafers', 'Shoes')];

  test('offers the other categories, not the item itself or more of the same kind', () => {
    expect(ids(matchOptions(catalogue, [{ productId: 'shirt', category: 'Tops' }]))).toEqual(['jeans', 'loafers']);
  });

  test('drops each category as it is added to the look', () => {
    const look = [{ productId: 'shirt', category: 'Tops' }, { productId: 'jeans', category: 'bottoms ' }];
    expect(ids(matchOptions(catalogue, look))).toEqual(['loafers']);
  });

  test('keeps items without a category, since nothing says they clash', () => {
    const items = [match('shirt', null), match('jacket', null)];
    expect(ids(matchOptions(items, [{ productId: 'shirt', category: null }]))).toEqual(['jacket']);
  });

  test('leaves out an item with every size sold out, so no try-on is spent on it', () => {
    const items = [match('gone', 'Bottoms', [true, true]), match('some-left', 'Bottoms', [true, false])];
    expect(ids(matchOptions(items, [{ productId: 'shirt', category: 'Tops' }]))).toEqual(['some-left']);
  });
});

describe('lookChoices (a size for every item in the look)', () => {
  const sized = (productId: string, labels: string[]): MatchItem => ({
    ...match(productId, null),
    sizes: labels.map(label => ({ label, soldOut: false })),
  });
  const look = [sized('top', ['S', 'M']), sized('jeans', ['28', '30'])];
  const known = { picked: {}, measured: 'M', guess: null };

  test('keeps each tap with its own item and uses their size only where the item has it', () => {
    const choices = lookChoices(look, { ...known, picked: { jeans: '30' } });

    expect(choices.map(entry => [entry.productId, entry.choice.size])).toEqual([['top', 'M'], ['jeans', '30']]);
  });

  test('says an order is not ready while an item that comes in sizes has none chosen', () => {
    expect(missingSize(look, lookChoices(look, known))).toBe(true);
    expect(missingSize(look, lookChoices(look, { ...known, picked: { jeans: '28' } }))).toBe(false);
  });

  test('an added item without sizes is not given their clothing size', () => {
    const choices = lookChoices([sized('top', ['S', 'M']), match('scarf', null)], known);

    expect(choices[1].choice).toMatchObject({ size: null, guessed: false });
  });

  test('a single item without sizes still tells the shop what is known about them', () => {
    expect(lookChoices([match('kurta', null)], known)[0].choice.size).toBe('M');
  });

  test('an item without sizes never holds the order back', () => {
    const plain = [match('scarf', null)];
    expect(missingSize(plain, lookChoices(plain, known))).toBe(false);
  });
});
