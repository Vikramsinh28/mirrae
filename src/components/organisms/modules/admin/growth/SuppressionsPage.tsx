'use client';

import Link from 'next/link';
import { useDeferredValue, useState } from 'react';

import { PageHeaderWithAction } from '@/components/molecules/common/PageHeaderWithAction';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAddSuppression, useSuppressions } from '@/hooks/useGrowth';

const PAGE_SIZE = 50;

function AddSuppressionCard() {
  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const add = useAddSuppression();

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!value.trim() || reason.trim().length < 3) return;
    try {
      const result = await add.mutateAsync({ value: value.trim(), reason: reason.trim() });
      setMessage(`${result.value} added.${result.stoppedLeads > 0 ? ` ${result.stoppedLeads} lead(s) stopped.` : ''}`);
      setValue('');
      setReason('');
    } catch {
      setMessage(null);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Add to the list</CardTitle>
        <CardDescription>An email address or a website. Entries are permanent; any lead it matches is stopped at once.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-2">
        <form onSubmit={handleSubmit} className="flex flex-wrap gap-2">
          <Input value={value} onChange={event => setValue(event.target.value)} placeholder="info@store.co.uk or store.co.uk" aria-label="Email or website" className="h-9 max-w-xs text-xs" />
          <Input value={reason} onChange={event => setReason(event.target.value)} placeholder="Reason" aria-label="Reason" maxLength={200} className="h-9 max-w-xs text-xs" />
          <Button type="submit" size="sm" disabled={!value.trim() || reason.trim().length < 3 || add.isPending}>
            Add
          </Button>
        </form>
        {message && <p role="status" className="text-text-muted text-xs">{message}</p>}
      </CardContent>
    </Card>
  );
}

/** Everyone we must never contact. Checked when leads are added (and, later, right before every send). */
export function SuppressionsPage() {
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const deferredSearch = useDeferredValue(search.trim());
  const { data, isLoading, isError } = useSuppressions({ search: deferredSearch || undefined, limit: PAGE_SIZE, offset });
  const total = data?.total ?? 0;

  return (
    <div className="min-h-screen">
      <PageHeaderWithAction title="Do-not-contact list" description="Addresses and websites that must never receive outreach." />
      <div className="grid gap-4 p-4 max-sm:p-3">
        <Link href="/app/admin/growth" className="text-text-muted w-fit text-xs underline-offset-2 hover:underline">
          ← Pipeline
        </Link>
        <AddSuppressionCard />
        <Input value={search} onChange={event => { setSearch(event.target.value); setOffset(0); }} placeholder="Search" aria-label="Search the list" className="h-9 max-w-xs text-xs" />
        {isLoading && <Skeleton className="h-32 rounded-lg" />}
        {isError && <p role="alert" className="text-destructive text-xs">Could not load the list. Please try again.</p>}
        {data && (data.entries.length === 0 ? (
          <p className="text-text-muted text-xs">Nobody on the list.</p>
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Email or website</TableHead>
                  <TableHead>Kind</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead className="hidden sm:table-cell">Added</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.entries.map(entry => (
                  <TableRow key={entry.id}>
                    <TableCell className="font-medium break-all">{entry.value}</TableCell>
                    <TableCell><Badge variant="outline">{entry.kind === 'EMAIL' ? 'Email' : 'Website'}</Badge></TableCell>
                    <TableCell className="text-text-muted">{entry.reason}</TableCell>
                    <TableCell className="text-text-muted hidden sm:table-cell">{new Date(entry.createdAt).toLocaleDateString()}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <div className="text-text-muted flex items-center justify-between text-xs">
              <span>{total} on the list</span>
              <div className="flex gap-2">
                <Button type="button" size="sm" variant="outline" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>Previous</Button>
                <Button type="button" size="sm" variant="outline" disabled={offset + PAGE_SIZE >= total} onClick={() => setOffset(offset + PAGE_SIZE)}>Next</Button>
              </div>
            </div>
          </>
        ))}
      </div>
    </div>
  );
}
