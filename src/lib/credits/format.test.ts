import { formatCredits } from './format';

describe('formatCredits', () => {
  test.each([
    [22, '22'],
    [22.0, '22'],
    [0, '0'],
    [1000, '1,000'],
    [22.5, '22.5'],
    [22.456, '22.46'],
  ])('%p reads %p', (value, expected) => {
    expect(formatCredits(value)).toBe(expected);
  });
});
