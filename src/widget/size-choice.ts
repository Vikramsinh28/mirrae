/** Which size the order is for: what the shopper tapped, else what we already know about them. */

export interface ItemSize {
  label: string;
  soldOut: boolean;
}

export interface SizeChoice {
  size: string | null;
  /** True when the size only comes from looking at their photo. */
  guessed: boolean;
  /** Their size, when this item has it but it is sold out. */
  unavailable: string | null;
}

interface Inputs {
  sizes: readonly ItemSize[];
  picked: string | null;
  measured: string | null | undefined;
  guess: string | null;
}

export function chooseSize({ sizes, picked, measured, guess }: Inputs): SizeChoice {
  const theirs = measured ?? guess;
  const guessed = !measured && Boolean(guess);
  // An item with no sizes listed: pass on what we know about the shopper.
  if (sizes.length === 0) return { size: theirs ?? null, guessed, unavailable: null };

  const find = (label: string | null | undefined) =>
    label ? sizes.find(size => size.label.toLowerCase() === label.toLowerCase()) : undefined;

  const tapped = find(picked);
  if (tapped && !tapped.soldOut) return { size: tapped.label, guessed: false, unavailable: null };
  if (sizes.length === 1 && !sizes[0].soldOut) return { size: sizes[0].label, guessed: false, unavailable: null };

  const mine = find(theirs);
  if (!mine) return { size: null, guessed: false, unavailable: null };
  return mine.soldOut
    ? { size: null, guessed: false, unavailable: mine.label }
    : { size: mine.label, guessed, unavailable: null };
}
