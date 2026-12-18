'use client';

import { Trash2 } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useSaveDesign } from '@/hooks/useStores';
import { EXAMPLE_SIZE_CHART, parseMeasure, sizeChartSchema, type SizeChart } from '@/lib/store/size';

type Column = 'chest' | 'waist' | 'weight';

/** One row as typed: numbers stay text until saved, so a half-typed "3." is not lost. */
interface DraftRow {
  key: number;
  size: string;
  chest: string;
  waist: string;
  weight: string;
}

let nextKey = 0;
const toDraft = (row: SizeChart['rows'][number]): DraftRow => ({
  key: nextKey++,
  size: row.size,
  chest: row.chest?.toString() ?? '',
  waist: row.waist?.toString() ?? '',
  weight: row.weight?.toString() ?? '',
});

const CM_PER_INCH = 2.54;

/** The same measurement in the other unit, to the nearest half. Anything unreadable is left as typed. */
function convert(text: string, to: SizeChart['unit']): string {
  const value = parseMeasure(text);
  if (value === undefined || value === null) return text;
  const converted = to === 'cm' ? value * CM_PER_INCH : value / CM_PER_INCH;
  return String(Math.round(converted * 2) / 2);
}

export function SizeChartCard({ shopId, chart }: { shopId: string; chart: SizeChart | null }) {
  const save = useSaveDesign(shopId);
  const [unit, setUnit] = useState<SizeChart['unit']>(chart?.unit ?? 'in');
  const [rows, setRows] = useState<DraftRow[]>(() => chart?.rows.map(toDraft) ?? []);
  const [error, setError] = useState<string | null>(null);

  const columns: { field: Column; label: string }[] = [
    { field: 'chest', label: `Chest up to (${unit})` },
    { field: 'waist', label: `Waist up to (${unit})` },
    { field: 'weight', label: 'Weight up to (kg)' },
  ];

  const change = (key: number, field: keyof Omit<DraftRow, 'key'>, value: string) =>
    setRows(current => current.map(row => (row.key === key ? { ...row, [field]: value } : row)));

  const changeUnit = (next: SizeChart['unit']) => {
    if (next === unit) return;
    setUnit(next);
    setRows(current => current.map(row => ({ ...row, chest: convert(row.chest, next), waist: convert(row.waist, next) })));
  };

  const handleSave = () => {
    const read = rows.map(row => ({
      size: row.size,
      chest: parseMeasure(row.chest),
      waist: parseMeasure(row.waist),
      weight: parseMeasure(row.weight),
    }));
    for (const row of read) {
      const bad = columns.find(column => row[column.field] === null);
      if (bad) {
        setError(`Check size ${row.size || '(no name)'}: "${bad.label}" must be one number, like 38 or 38.5.`);
        return;
      }
    }
    const parsed = sizeChartSchema.safeParse({
      unit,
      rows: read.map(row => ({ size: row.size, chest: row.chest ?? null, waist: row.waist ?? null, weight: row.weight ?? null })),
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }
    setError(null);
    save.mutate({ sizeChart: parsed.data });
  };

  const handleRemove = () => {
    if (!window.confirm('Remove the size chart? "Find my size" will disappear from your store.')) return;
    setError(null);
    // Emptied only once the server agrees, so a failed request cannot leave an editor that overwrites the chart.
    save.mutate({ sizeChart: null }, { onSuccess: () => setRows([]) });
  };

  const useExample = () => {
    setUnit(EXAMPLE_SIZE_CHART.unit);
    setRows(EXAMPLE_SIZE_CHART.rows.map(toDraft));
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Size chart</CardTitle>
        <CardDescription>
          Adds &quot;Find my size&quot; to your store. Enter the body measurements each size fits, smallest first. Leave a box
          empty if you do not use it.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        {rows.length === 0 ? (
          <div>
            <Button type="button" variant="outline" onClick={useExample}>
              Start with an example chart
            </Button>
          </div>
        ) : (
          <>
            <label className="flex items-center gap-2 text-xs">
              Chest and waist in
              <select value={unit} onChange={event => changeUnit(event.target.value as SizeChart['unit'])} className="bg-background rounded-md border px-2 py-1">
                <option value="in">inches</option>
                <option value="cm">centimetres</option>
              </select>
            </label>
            <p className="text-text-muted text-xs">Check every number against your own clothes before saving.</p>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-xs">
                <thead>
                  <tr className="text-left">
                    <th className="p-1 font-medium">Size</th>
                    {columns.map(column => (
                      <th key={column.field} className="p-1 font-medium">{column.label}</th>
                    ))}
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map(row => (
                    <tr key={row.key}>
                      <td className="p-1">
                        <Input aria-label="Size name" value={row.size} maxLength={8} onChange={event => change(row.key, 'size', event.target.value)} />
                      </td>
                      {columns.map(column => (
                        <td key={column.field} className="p-1">
                          <Input
                            aria-label={`${column.label} for size ${row.size}`}
                            value={row[column.field]}
                            inputMode="decimal"
                            onChange={event => change(row.key, column.field, event.target.value)}
                          />
                        </td>
                      ))}
                      <td className="p-1">
                        <Button type="button" variant="ghost" size="icon" aria-label={`Remove size ${row.size}`} onClick={() => setRows(current => current.filter(item => item.key !== row.key))}>
                          <Trash2 className="size-4" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {error && <p role="alert" className="text-destructive text-xs">{error}</p>}

        {rows.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <Button type="button" isLoading={save.isPending} loadingText="Saving…" onClick={handleSave}>
              Save size chart
            </Button>
            <Button type="button" variant="outline" disabled={rows.length >= 12} onClick={() => setRows(current => [...current, toDraft({ size: '', chest: null, waist: null, weight: null })])}>
              Add a size
            </Button>
          </div>
        )}
        {chart && (
          <div>
            <Button type="button" variant="ghost" size="sm" onClick={handleRemove}>
              Remove size chart
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
