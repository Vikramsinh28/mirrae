import { z } from 'zod';

/** The sizes one item comes in, as the shop writes them: "S", "32", "Free size". */

export const MAX_ITEM_SIZES = 12;
const MAX_SIZE_NAME = 12;

/** A size that can stand on its own between spaces: S, XL, XXL, 32. */
const PLAIN_SIZE = /^(\d{1,3}|x{0,4}[sml])$/i;

/**
 * "S, M, L", "s/m/l" or "32 34 36" as a list. Commas and slashes always separate. Spaces separate only plain
 * sizes, so "UK 8", "Free size" and "6 months" stay whole. Repeats are dropped.
 */
export function parseSizeList(text: string): string[] {
  const names = text.split(/[,/|]/).flatMap(piece => {
    const words = piece.trim().split(/\s+/);
    return words.every(word => PLAIN_SIZE.test(word)) ? words : [piece.trim()];
  }).filter(Boolean);
  return names.filter((name, index) => names.findIndex(other => other.toLowerCase() === name.toLowerCase()) === index);
}

/** The item's sizes that are marked sold out, spelled as the sizes are now. */
export function keepSoldOut(sizes: readonly string[], soldOut: readonly string[]): string[] {
  const marked = new Set(soldOut.map(size => size.toLowerCase()));
  return sizes.filter(size => marked.has(size.toLowerCase()));
}

export const itemSizesSchema = z.array(z.string().trim().min(1).max(MAX_SIZE_NAME)).max(MAX_ITEM_SIZES);
