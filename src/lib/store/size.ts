import { z } from 'zod';

/**
 * "What is my size?" for a store page. The merchant lists the body measurements each size fits; the answer
 * comes from the customer's own numbers, never from a photo. Worked out on the customer's phone.
 */

export const FITS = ['tight', 'regular', 'loose'] as const;
export type Fit = (typeof FITS)[number];

const MAX_ROWS = 12;
/** How far over a size a measurement may be for someone who likes it tight (about one inch). */
const TIGHT_ALLOWANCE = { in: 1, cm: 2.5 } as const;
const COLUMNS = ['chest', 'waist', 'weight'] as const;

const measure = z.number().positive().max(300).nullable();

const rowSchema = z
  .object({ size: z.string().trim().min(1).max(8), chest: measure, waist: measure, weight: measure })
  .refine(row => COLUMNS.some(column => row[column] !== null), 'Each size needs at least one number');

export const sizeChartSchema = z.object({
  unit: z.enum(['in', 'cm']),
  rows: z
    .array(rowSchema)
    .min(1)
    .max(MAX_ROWS)
    // A blank in a used column would silently skip that size and suggest a bigger one.
    .refine(
      rows => COLUMNS.every(column => rows.every(row => row[column] === null) || rows.every(row => row[column] !== null)),
      'Fill each column for every size, or leave the whole column empty'
    )
    .refine(rows => new Set(rows.map(row => row.size.toLowerCase())).size === rows.length, 'Each size should appear once')
    .refine(
      rows =>
        COLUMNS.every(column => {
          const values = rows.map(row => row[column]).filter((value): value is number => value !== null);
          return values.every((value, index) => index === 0 || value >= values[index - 1]);
        }),
      'List sizes from smallest to largest'
    ),
});

export type SizeChart = z.infer<typeof sizeChartSchema>;
export type SizeRow = SizeChart['rows'][number];

/** A starting point the merchant edits to match their own clothes. */
export const EXAMPLE_SIZE_CHART: SizeChart = {
  unit: 'in',
  rows: [
    { size: 'S', chest: 36, waist: 30, weight: 55 },
    { size: 'M', chest: 38, waist: 32, weight: 65 },
    { size: 'L', chest: 40, waist: 34, weight: 75 },
    { size: 'XL', chest: 42, waist: 36, weight: 85 },
    { size: 'XXL', chest: 44, waist: 38, weight: 95 },
  ],
};

const MAX_MEASURE = 300;
/** Arabic-Indic, extended Arabic-Indic and Devanagari digits start here. */
const DIGIT_ZEROS = [0x0660, 0x06f0, 0x0966];

/**
 * A number as someone types it: undefined when the box is empty, null when it cannot be read. A typo is
 * reported, never dropped, because dropping it would give advice from the other boxes only.
 */
export function parseMeasure(text: string): number | undefined | null {
  const plain = [...text.trim()]
    .map(character => {
      const code = character.charCodeAt(0);
      const zero = DIGIT_ZEROS.find(start => code >= start && code <= start + 9);
      return zero === undefined ? character : String(code - zero);
    })
    .join('');
  if (plain === '') return undefined;
  if (!/^\d+([.,\u066b]\d+)?$/.test(plain)) return null;

  const value = Number(plain.replace(/[,\u066b]/, '.'));
  return value > 0 && value <= MAX_MEASURE ? value : null;
}

export interface Body {
  chest?: number;
  waist?: number;
  weight?: number;
  fit: Fit;
}

export type SizeAdvice =
  | { ok: true; size: string; basis: 'measurements' | 'weight' }
  | { ok: false; reason: 'NEED_MORE' | 'TOO_BIG' };

type Column = (typeof COLUMNS)[number];

export function recommendSize(chart: SizeChart, body: Body): SizeAdvice {
  // A number only helps if the chart has something to compare it with.
  const usable = (columns: readonly Column[]) =>
    columns.filter(column => body[column] !== undefined && chart.rows.some(row => row[column] !== null));

  const measured = usable(['chest', 'waist']);
  const columns = measured.length ? measured : usable(['weight']);
  if (!columns.length) return { ok: false, reason: 'NEED_MORE' };

  const allowance = body.fit === 'tight' && measured.length ? TIGHT_ALLOWANCE[chart.unit] : 0;
  const fits = (row: SizeRow) =>
    columns.every(column => row[column] !== null && (body[column] as number) <= (row[column] as number) + allowance);

  const found = chart.rows.findIndex(fits);
  if (found === -1) return { ok: false, reason: 'TOO_BIG' };

  const index = body.fit === 'loose' ? Math.min(found + 1, chart.rows.length - 1) : found;
  return { ok: true, size: chart.rows[index].size, basis: measured.length ? 'measurements' : 'weight' };
}
