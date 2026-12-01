import { DEFAULT_OFFSET_PX, floatingStyle, MAX_OFFSET_PX, parseOffset, parsePosition } from './floating-position';

describe('parsePosition', () => {
  test('accepts the two corners', () => {
    expect(parsePosition('bottom-end')).toBe('bottom-end');
    expect(parsePosition('bottom-start')).toBe('bottom-start');
  });

  test.each([undefined, '', 'top-end', 'left', 'bottom-end; x', ' bottom-start '])('falls back to the bottom end for %p', value => {
    expect(parsePosition(value)).toBe('bottom-end');
  });
});

describe('parseOffset', () => {
  test('reads a whole number of pixels, trimmed', () => {
    expect(parseOffset('60')).toBe(60);
    expect(parseOffset(' 0 ')).toBe(0);
    expect(parseOffset(String(MAX_OFFSET_PX))).toBe(MAX_OFFSET_PX);
  });

  test.each([undefined, '', 'abc', '-5', '40.5', '201', '1e2', '20px', 'calc(1px)'])('falls back to the default for %p', value => {
    expect(parseOffset(value)).toBe(DEFAULT_OFFSET_PX);
  });
});

describe('floatingStyle', () => {
  test('the default is 20px from the end edge and 20px up, plus the phone home-bar inset (0 on pages without viewport-fit=cover)', () => {
    expect(floatingStyle('bottom-end', DEFAULT_OFFSET_PX)).toEqual({
      position: 'fixed',
      bottom: 'calc(20px + env(safe-area-inset-bottom, 0px))',
      'inset-inline-end': '20px',
      'z-index': '2147483000',
    });
  });

  test('the start corner uses the start edge instead, so it also works right to left', () => {
    const style = floatingStyle('bottom-start', 20);

    expect(style['inset-inline-start']).toBe('20px');
    expect(style).not.toHaveProperty('inset-inline-end');
  });

  test('lifts the button by the chosen number of pixels, above the phone home bar', () => {
    expect(floatingStyle('bottom-end', 96).bottom).toBe('calc(96px + env(safe-area-inset-bottom, 0px))');
  });
});
