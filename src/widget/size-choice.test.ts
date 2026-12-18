import { chooseSize } from './size-choice';

const sizes = [
  { label: 'S', soldOut: false },
  { label: 'M', soldOut: false },
  { label: 'L', soldOut: true },
];

test('what the shopper taps wins and is not a guess', () => {
  expect(chooseSize({ sizes, picked: 'S', measured: 'M', guess: 'M' })).toEqual({ size: 'S', guessed: false, unavailable: null });
});

test('their measured size is preselected, then the guess from the photo', () => {
  expect(chooseSize({ sizes, picked: null, measured: 'm', guess: 'S' })).toMatchObject({ size: 'M', guessed: false });
  expect(chooseSize({ sizes, picked: null, measured: null, guess: 'M' })).toMatchObject({ size: 'M', guessed: true });
});

test('a sold-out size is never chosen, and is named', () => {
  expect(chooseSize({ sizes, picked: null, measured: 'L', guess: null })).toEqual({ size: null, guessed: false, unavailable: 'L' });
  expect(chooseSize({ sizes, picked: 'L', measured: null, guess: null })).toMatchObject({ size: null });
});

test('a size the item does not come in is ignored', () => {
  expect(chooseSize({ sizes, picked: null, measured: null, guess: 'XXL' })).toEqual({ size: null, guessed: false, unavailable: null });
});

test('the only size there is needs no choosing', () => {
  expect(chooseSize({ sizes: [{ label: 'Free', soldOut: false }], picked: null, measured: 'M', guess: null })).toMatchObject({ size: 'Free' });
});

test('an item without sizes keeps the shopper’s own size or the guess', () => {
  expect(chooseSize({ sizes: [], picked: null, measured: 'M', guess: null })).toEqual({ size: 'M', guessed: false, unavailable: null });
  expect(chooseSize({ sizes: [], picked: null, measured: null, guess: 'S' })).toEqual({ size: 'S', guessed: true, unavailable: null });
});
