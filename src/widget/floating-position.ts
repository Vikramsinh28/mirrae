/**
 * Where the floating "Try it on" button sits. A floating button always covers something, and on a phone it can land on
 * the store's own Buy button, so the merchant can choose the corner and lift it. Values come from data-* attributes
 * and from the page, so nothing is used unless it is one of the known values (the result goes into inline styles).
 */

export type ButtonPosition = 'bottom-end' | 'bottom-start';

export const DEFAULT_POSITION: ButtonPosition = 'bottom-end';
export const DEFAULT_OFFSET_PX = 20;
export const MAX_OFFSET_PX = 200;

const EDGE_GAP = '20px';
const POSITIONS: readonly ButtonPosition[] = ['bottom-end', 'bottom-start'];
const WHOLE_NUMBER = /^\d{1,3}$/;

export function parsePosition(value: string | undefined): ButtonPosition {
  return POSITIONS.find(position => position === value) ?? DEFAULT_POSITION;
}

export function parseOffset(value: string | undefined): number {
  const trimmed = value?.trim() ?? '';
  if (!WHOLE_NUMBER.test(trimmed)) return DEFAULT_OFFSET_PX;
  const offset = Number(trimmed);
  return offset <= MAX_OFFSET_PX ? offset : DEFAULT_OFFSET_PX;
}

/** Inline style properties for the floating button host; logical edges so it also works right to left. */
export function floatingStyle(position: ButtonPosition, offsetPx: number): Record<string, string> {
  return {
    position: 'fixed',
    // env() lifts the button above the home bar on phones that have one; it is 0 elsewhere.
    bottom: `calc(${offsetPx}px + env(safe-area-inset-bottom, 0px))`,
    [position === 'bottom-start' ? 'inset-inline-start' : 'inset-inline-end']: EDGE_GAP,
    'z-index': '2147483000',
  };
}
