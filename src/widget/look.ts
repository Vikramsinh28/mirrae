import { chooseSize, type ItemSize, type SizeChoice } from './size-choice';

/** "Complete the look": which items can be added to a try-on result, and the sizes of the whole look. */

export interface LookItem {
  productId: string;
  name?: string;
  category?: string | null;
  /** The sizes this item comes in; the shopper picks one before ordering. */
  sizes?: readonly ItemSize[];
}

/** An item the store offers to add, shown as a small picture under the result. */
export interface MatchItem extends LookItem {
  name: string;
  imageUrl: string;
  category: string | null;
  sizes: readonly ItemSize[];
}

export interface LookChoice {
  productId: string;
  choice: SizeChoice;
}

interface KnownSizes {
  /** What the shopper tapped, by item id. */
  picked: Readonly<Record<string, string>>;
  measured: string | null | undefined;
  guess: string | null;
}

const categoryKey = (category: string | null | undefined) => category?.trim().toLowerCase() || null;
const soldOut = (item: LookItem) => Boolean(item.sizes?.length) && item.sizes!.every(size => size.soldOut);

/**
 * One item per category: a second pair of trousers would only replace the first. An item without a category
 * stays on offer, since nothing says it clashes.
 */
export function matchOptions(items: readonly MatchItem[], look: readonly LookItem[]): MatchItem[] {
  const ids = new Set(look.map(item => item.productId));
  const taken = new Set(look.map(item => categoryKey(item.category)).filter(Boolean));

  return items.filter(item => {
    const category = categoryKey(item.category);
    return !ids.has(item.productId) && !(category && taken.has(category)) && !soldOut(item);
  });
}

export function lookChoices(look: readonly LookItem[], { picked, measured, guess }: KnownSizes): LookChoice[] {
  return look.map((item, index) => {
    // Their clothing size says nothing about an added scarf or bag. The first item keeps passing it on.
    const unsizedExtra = index > 0 && !item.sizes?.length;
    const choice = chooseSize({
      sizes: item.sizes ?? [],
      picked: picked[item.productId] ?? null,
      measured: unsizedExtra ? null : measured,
      guess: unsizedExtra ? null : guess,
    });
    return { productId: item.productId, choice };
  });
}

/** True while an item that can be bought in a size has none chosen: such an order only means another message. */
export function missingSize(look: readonly LookItem[], choices: readonly LookChoice[]): boolean {
  return look.some(
    (item, index) => Boolean(item.sizes?.some(size => !size.soldOut)) && !choices[index]?.choice.size
  );
}
