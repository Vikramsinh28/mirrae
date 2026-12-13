'use client';

import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useImportLeads } from '@/hooks/useGrowth';
import { parseLeadCsv } from '@/lib/growth/csv';
import type { LeadImportInput, LeadImportResult } from '@/services/api/growth';

const MAX_FILE_BYTES = 1_000_000;
const MAX_SOURCE_LENGTH = 80;
const EMPTY_FORM = { website: '', name: '', country: '', email: '' };

function ImportSummary({ result, parseErrors }: { result: LeadImportResult; parseErrors: number }) {
  const problems = [...result.invalid, ...result.warnings];
  return (
    <div role="status" className="bg-muted/40 grid gap-1 rounded-md p-3 text-xs">
      <p className="text-text font-medium">
        Added {result.created} · already in the pipeline {result.duplicates.length} · on do-not-contact {result.suppressed.length}
        {parseErrors > 0 ? ` · unreadable rows ${parseErrors}` : ''}
      </p>
      {problems.slice(0, 10).map(problem => (
        <p key={`${problem.line ?? ''}-${problem.value}-${problem.message}`} className="text-text-muted">
          {problem.line ? `Row ${problem.line}: ` : ''}
          {problem.value} – {problem.message}
        </p>
      ))}
      {problems.length > 10 && <p className="text-text-muted">…and {problems.length - 10} more</p>}
    </div>
  );
}

/** Adds one store by hand, or a CSV list (columns: website, name, country, category, company number, email). */
export function AddLeadsCard() {
  const [form, setForm] = useState(EMPTY_FORM);
  const [result, setResult] = useState<{ result: LeadImportResult; parseErrors: number } | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const importLeads = useImportLeads();

  const run = async (source: string, leads: LeadImportInput[], parseErrors: number) => {
    try {
      setResult({ result: await importLeads.mutateAsync({ source, leads }), parseErrors });
      return true;
    } catch {
      // Shown by the shared API error handling
      return false;
    }
  };

  const handleAdd = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form.website.trim()) return;
    const lead = Object.fromEntries(Object.entries(form).filter(([, value]) => value.trim() !== '')) as unknown as LeadImportInput;
    if (await run('manual', [lead], 0)) setForm(EMPTY_FORM);
  };

  const handleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    setFileError(null);
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) return setFileError('That file is over 1 MB. Split it into smaller files.');

    const parsed = parseLeadCsv(await file.text());
    if (parsed.rows.length === 0) return setFileError(parsed.errors[0]?.message ?? 'No rows found');
    await run(`csv:${file.name}`.slice(0, MAX_SOURCE_LENGTH), parsed.rows, parsed.errors.length);
  };

  const field = (key: keyof typeof EMPTY_FORM) => ({ value: form[key], onChange: (event: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: event.target.value }) });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Add leads</CardTitle>
        <CardDescription>
          One store by hand, or a CSV file with a website column (also read: name, country, category, company number, email). Stores already in the pipeline or on the do-not-contact list are skipped.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        <form onSubmit={handleAdd} className="flex flex-wrap items-end gap-2">
          <Input {...field('website')} placeholder="Website, e.g. daydress.co.uk" aria-label="Website" className="h-9 max-w-xs text-xs" required />
          <Input {...field('name')} placeholder="Store name" aria-label="Store name" className="h-9 max-w-[12rem] text-xs" />
          <Input {...field('country')} placeholder="GB" aria-label="Country code" className="h-9 w-16 text-xs" maxLength={2} />
          <Input {...field('email')} placeholder="info@…" aria-label="Email" className="h-9 max-w-[14rem] text-xs" type="email" />
          <Button type="submit" size="sm" disabled={!form.website.trim() || importLeads.isPending}>
            Add
          </Button>
        </form>
        <label className="text-text-muted flex w-fit cursor-pointer items-center gap-2 text-xs">
          <span className="border-input rounded-md border px-3 py-2">Import CSV…</span>
          <input type="file" accept=".csv,text/csv" className="sr-only" onChange={handleFile} disabled={importLeads.isPending} />
        </label>
        {fileError && (
          <p role="alert" className="text-destructive text-xs">
            {fileError}
          </p>
        )}
        {result && <ImportSummary result={result.result} parseErrors={result.parseErrors} />}
      </CardContent>
    </Card>
  );
}
