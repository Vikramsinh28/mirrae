import { EXAMPLE_SIZE_CHART, parseMeasure, recommendSize, sizeChartSchema, type SizeChart } from './size';

const chart: SizeChart = {
  unit: 'in',
  rows: [
    { size: 'S', chest: 36, waist: 30, weight: 55 },
    { size: 'M', chest: 38, waist: 32, weight: 65 },
    { size: 'L', chest: 40, waist: 34, weight: 75 },
  ],
};

const size = (body: Parameters<typeof recommendSize>[1]) => recommendSize(chart, body);

describe('recommendSize from measurements', () => {
  test('picks the smallest size the chest fits', () => {
    expect(size({ chest: 37, fit: 'regular' })).toEqual({ ok: true, size: 'M', basis: 'measurements' });
  });

  test('chest and waist must both fit, so the bigger need wins', () => {
    expect(size({ chest: 35, waist: 33, fit: 'regular' })).toMatchObject({ size: 'L' });
  });

  test('a tight fit allows one inch over', () => {
    expect(size({ chest: 39, fit: 'tight' })).toMatchObject({ size: 'M' });
  });

  test('a tight fit in centimetres allows about the same', () => {
    const metric: SizeChart = { unit: 'cm', rows: [{ size: 'M', chest: 96, waist: null, weight: null }] };

    expect(recommendSize(metric, { chest: 98, fit: 'tight' })).toMatchObject({ size: 'M' });
    expect(recommendSize(metric, { chest: 99, fit: 'tight' })).toEqual({ ok: false, reason: 'TOO_BIG' });
  });

  test('a loose fit goes one size up, and stops at the largest', () => {
    expect(size({ chest: 36, fit: 'loose' })).toMatchObject({ size: 'M' });
    expect(size({ chest: 40, fit: 'loose' })).toMatchObject({ size: 'L' });
  });

  test('says so when nothing fits', () => {
    expect(size({ chest: 46, fit: 'regular' })).toEqual({ ok: false, reason: 'TOO_BIG' });
  });
});

describe('recommendSize from weight', () => {
  test('is used only when there is no usable measurement', () => {
    expect(size({ weight: 60, fit: 'regular' })).toEqual({ ok: true, size: 'M', basis: 'weight' });
    expect(size({ weight: 60, chest: 40, fit: 'regular' })).toMatchObject({ size: 'L', basis: 'measurements' });
  });

  test('asks for a measurement the chart knows about', () => {
    const chestOnly: SizeChart = { unit: 'in', rows: [{ size: 'M', chest: 38, waist: null, weight: null }] };

    expect(recommendSize(chestOnly, { weight: 60, fit: 'regular' })).toEqual({ ok: false, reason: 'NEED_MORE' });
    expect(size({ fit: 'regular' })).toEqual({ ok: false, reason: 'NEED_MORE' });
  });
});

describe('sizeChartSchema', () => {
  test('accepts the example the editor offers', () => {
    expect(sizeChartSchema.safeParse(EXAMPLE_SIZE_CHART).success).toBe(true);
  });

  test.each([
    ['no rows', { unit: 'in', rows: [] }],
    ['a column filled for some sizes only', { unit: 'in', rows: [chart.rows[0], { ...chart.rows[1], waist: null }] }],
    ['a row with no numbers', { unit: 'in', rows: [{ size: 'S', chest: null, waist: null, weight: null }] }],
    ['a size listed twice', { unit: 'in', rows: [chart.rows[0], chart.rows[0]] }],
    ['sizes that get smaller down the list', { unit: 'in', rows: [chart.rows[2], chart.rows[0]] }],
    ['a negative number', { unit: 'in', rows: [{ size: 'S', chest: -1, waist: null, weight: null }] }],
    ['more than 12 rows', { unit: 'in', rows: Array.from({ length: 13 }, (_, i) => ({ size: `${i}`, chest: 30 + i, waist: null, weight: null })) }],
  ])('refuses %s', (_name, value) => {
    expect(sizeChartSchema.safeParse(value).success).toBe(false);
  });
});

describe('parseMeasure', () => {
  test.each([['40', 40], [' 40.5 ', 40.5], ['40,5', 40.5], ['٤٠', 40], ['४०.५', 40.5]])('reads %p', (text, value) => {
    expect(parseMeasure(text)).toBe(value);
  });

  test('an empty box is simply not given', () => {
    expect(parseMeasure('  ')).toBeUndefined();
  });

  test.each(['40 in', '40"', '36-38', '0', '-4', 'abc', '1,000.5', '9999'])('%p is unreadable, never silently ignored', text => {
    expect(parseMeasure(text)).toBeNull();
  });
});
