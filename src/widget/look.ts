import { chooseSize, type ItemSize, type SizeChoice } from './size-choice';
import { slotOf, slotsClash } from './slot';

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

/** By the parts of the body when both can be read, else by category: two of one kind replace each other. */
function clashes(on: LookItem, next: LookItem): boolean {
  const [onSlot, nextSlot] = [slotOf(on), slotOf(next)];
  if (onSlot && nextSlot) return slotsClash(onSlot, nextSlot);
  const category = categoryKey(next.category);
  return Boolean(category) && category === categoryKey(on.category);
}

/** What can still go on the picture without taking something off it. */
export function matchOptions(items: readonly MatchItem[], look: readonly LookItem[]): MatchItem[] {
  const ids = new Set(look.map(item => item.productId));
  return items.filter(item => !ids.has(item.productId) && !soldOut(item) && !look.some(on => clashes(on, item)));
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
