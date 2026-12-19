/**
 * Which part of the body an item covers, read from its name and else its category, so that "Complete the
 * look" does not offer a dress on top of a top. The words are English: an item it cannot read gets no slot.
 */

export type Slot = 'top' | 'bottom' | 'full' | 'outer' | 'shoes';

/** Words that decide on their own, wherever they stand: "Saree with Blouse" is a saree. */
const WHOLE_OUTFITS = [
  'saree', 'sari', 'lehenga', 'lehnga', 'ghagra', 'sharara', 'gharara', 'sherwani', 'gown', 'jumpsuit', 'dungaree', 'tracksuit',
  'abaya', 'anarkali',
];

const words: Record<Slot, readonly string[]> = {
  top: ['top', 'shirt', 'tshirt', 'tee', 'blouse', 'turtleneck', 'sweater', 'sweatshirt', 'hoodie', 'pullover', 'kurta', 'kurti', 'kameez', 'polo', 'camisole', 'tunic'],
  // Some only in the plural: a "denim shirt" or "cargo shirt" is a shirt, and "short" is mostly "short kurti".
  bottom: [
    'jeans', 'jean', 'trousers', 'trouser', 'pants', 'pant', 'trackpants', 'sweatpants', 'skirt', 'shorts', 'leggings', 'legging',
    'jeggings', 'jegging', 'joggers', 'jogger', 'chinos', 'chino', 'capri', 'culottes', 'culotte', 'cargos', 'denims', 'slacks',
    'palazzo', 'dhoti', 'salwar', 'churidar', 'pyjama', 'pajama', 'bottom',
  ],
  full: [...WHOLE_OUTFITS, 'dress', 'frock', 'romper', 'playsuit', 'kaftan', 'suit', 'set', 'coord'],
  outer: ['jacket', 'blazer', 'bomber', 'coat', 'cardigan', 'shrug', 'waistcoat', 'overshirt'],
  shoes: ['shoe', 'sneaker', 'heel', 'sandal', 'boot', 'loafer', 'pump', 'stiletto', 'flats', 'footwear'],
};

const slotOfWord = new Map<string, Slot>(
  (Object.keys(words) as Slot[]).flatMap(slot => words[slot].map(word => [word, slot] as const))
);

/** The listed form of a word: "jeans" is listed as written, "shirts" and "dresses" lose their ending. */
const lookUpKey = (word: string) =>
  [word, word.replace(/s$/, ''), word.replace(/es$/, '')].find(form => slotOfWord.has(form)) ?? word;

const lookUp = (word: string) => slotOfWord.get(lookUpKey(word));

const wordsIn = (text: string) =>
  text
    .toLowerCase()
    .replace(/\bt[- ]shirt/g, 'tshirt')
    .replace(/\bco[- ]ord/g, 'coord')
    .split(/[^a-z]+/)
    .filter(Boolean);

/** The last word that means something is what the item is: a "dress shirt" is a shirt. */
function slotOfName(name: string): Slot | null {
  const found = wordsIn(name);
  if (found.some(word => WHOLE_OUTFITS.includes(lookUpKey(word)))) return 'full';
  const slots = found.flatMap(word => lookUp(word) ?? []);
  // "Kurta with Palazzo" is both pieces.
  if (slots.includes('top') && slots.includes('bottom')) return 'full';
  return slots[slots.length - 1] ?? null;
}

/** A category only counts when all of it points one way: "Tops & Jackets" or "Men" say nothing. */
function slotOfCategory(category: string): Slot | null {
  const found = wordsIn(category);
  // "Kurta Sets" holds whole outfits, whatever the other word says.
  if (found.some(word => word === 'set' || word === 'sets')) return 'full';
  const slots = new Set(found.flatMap(word => lookUp(word) ?? []));
  return slots.size === 1 ? [...slots][0] : null;
}

export function slotOf({ name, category }: { name?: string; category?: string | null }): Slot | null {
  return slotOfName(name ?? '') ?? slotOfCategory(category ?? '');
}

/**
 * What may not go on after each part. The try-on model draws the new item in place of what it covers: a top
 * added over a jacket takes the jacket off, while a jacket over a top is just layering.
 */
const REPLACES: Record<Slot, readonly Slot[]> = {
  top: ['top', 'full'],
  bottom: ['bottom', 'full'],
  full: ['top', 'bottom', 'full', 'outer'],
  outer: ['outer', 'top', 'full'],
  shoes: ['shoes'],
};

export const slotsClash = (on: Slot, next: Slot): boolean => REPLACES[on].includes(next);
