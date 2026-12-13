'use client';

import Link from 'next/link';
import { useDeferredValue, useState } from 'react';

import { PageHeaderWithAction } from '@/components/molecules/common/PageHeaderWithAction';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useGrowthLeads, useResearchQueue, useStartResearch } from '@/hooks/useGrowth';
import { LEAD_STAGE_LABELS, LEAD_STAGES, type LeadStage } from '@/lib/growth/stages';
import type { GrowthLeadRow } from '@/services/api/growth';

import { AddLeadsCard } from './AddLeadsCard';
import { LeadStageBadge } from './LeadStageBadge';

const PAGE_SIZE = 50;

function StageTabs({ counts, value, onChange }: { counts: Partial<Record<LeadStage, number>>; value: LeadStage | ''; onChange: (stage: LeadStage | '') => void }) {
  const total = Object.values(counts).reduce((sum, count) => sum + (count ?? 0), 0);
  const tabs: { stage: LeadStage | ''; label: string; count: number }[] = [
    { stage: '', label: 'All', count: total },
    ...LEAD_STAGES.map(stage => ({ stage, label: LEAD_STAGE_LABELS[stage], count: counts[stage] ?? 0 })),
  ];
  return (
    <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Pipeline stages">
      {tabs.map(tab => (
        <Button key={tab.stage || 'all'} type="button" role="tab" aria-selected={value === tab.stage} size="sm" variant={value === tab.stage ? 'default' : 'outline'} onClick={() => onChange(tab.stage)}>
          {tab.label} <span className="ml-1 opacity-70">{tab.count}</span>
        </Button>
      ))}
    </div>
  );
}

function LeadRow({ lead }: { lead: GrowthLeadRow }) {
  return (
    <TableRow>
      <TableCell>
        <Link href={`/app/admin/growth/leads/${lead.id}`} className="font-medium underline-offset-2 hover:underline">
          {lead.name ?? lead.domain}
        </Link>
        <div className="text-text-muted text-[11px]">{lead.domain}</div>
      </TableCell>
      <TableCell><LeadStageBadge stage={lead.stage} /></TableCell>
      <TableCell className="text-right">{lead.score ?? '–'}</TableCell>
      <TableCell className="text-text-muted">{lead.country ?? '–'}</TableCell>
      <TableCell className="text-text-muted hidden md:table-cell">{lead.category ?? '–'}</TableCell>
      <TableCell className="text-right">{lead.contactCount}</TableCell>
      <TableCell className="text-text-muted hidden lg:table-cell">{lead.source}</TableCell>
      <TableCell className="text-text-muted hidden sm:table-cell">{new Date(lead.updatedAt).toLocaleDateString()}</TableCell>
    </TableRow>
  );
}

const RESEARCH_BATCH = 20;

function ResearchBar() {
  const queue = useResearchQueue();
  const start = useStartResearch();
  const busy = !!queue.data && (queue.data.queued > 0 || queue.data.current !== null);
  const waiting = (queue.data?.queued ?? 0) + (queue.data?.current ? 1 : 0);

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <Button type="button" size="sm" variant="outline" disabled={busy || start.isPending} onClick={() => start.mutate({ next: RESEARCH_BATCH })}>
        Research next {RESEARCH_BATCH} new leads
      </Button>
      {busy && <span className="text-text-muted">Researching… {waiting} left (about half a minute each)</span>}
      {!busy && start.data && <span className="text-text-muted">{start.data.accepted === 0 ? 'Nothing new to research.' : 'Done.'}</span>}
    </div>
  );
}

/** The outreach pipeline: every lead by stage, with adding and importing on top. */
export function GrowthLeadsPage() {
  const [stage, setStage] = useState<LeadStage | ''>('');
  const [search, setSearch] = useState('');
  const [country, setCountry] = useState('');
  const [offset, setOffset] = useState(0);
  const deferredSearch = useDeferredValue(search.trim());
  const countryFilter = /^[a-z]{2}$/i.test(country.trim()) ? country.trim() : undefined;

  const { data, isLoading, isError, isFetching } = useGrowthLeads({ stage: stage || undefined, country: countryFilter, search: deferredSearch || undefined, limit: PAGE_SIZE, offset });

  const onFilter = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setOffset(0);
  };

  const total = data?.total ?? 0;
  const first = total === 0 ? 0 : offset + 1;
  const last = Math.min(offset + PAGE_SIZE, total);

  return (
    <div className="min-h-screen">
      <PageHeaderWithAction title="Growth" description="Stores we may approach, from first find to paying shop. Every change is kept on the lead's timeline." />

      <div className="grid gap-4 p-4 max-sm:p-3">
        <AddLeadsCard />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            <Input value={search} onChange={event => onFilter(setSearch)(event.target.value)} placeholder="Search store, website or email" className="h-9 max-w-xs text-xs" aria-label="Search leads" />
            <Input value={country} onChange={event => onFilter(setCountry)(event.target.value)} placeholder="Country" className="h-9 w-24 text-xs" aria-label="Filter by country code" maxLength={2} />
          </div>
          <div className="flex gap-3">
            <Link href="/app/admin/growth/outbox" className="text-text-muted text-xs underline-offset-2 hover:underline">
              Outbox
            </Link>
            <Link href="/app/admin/growth/do-not-contact" className="text-text-muted text-xs underline-offset-2 hover:underline">
              Do-not-contact list
            </Link>
          </div>
        </div>

        <ResearchBar />

        <StageTabs counts={data?.stageCounts ?? {}} value={stage} onChange={onFilter(setStage)} />

        {isLoading && <Skeleton className="h-48 rounded-lg" />}
        {isError && <p role="alert" className="text-destructive text-xs">Could not load leads. Please try again.</p>}

        {data && (
          <>
            {data.leads.length === 0 ? (
              <p className="text-text-muted text-xs">No leads here yet.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Store</TableHead>
                    <TableHead>Stage</TableHead>
                    <TableHead className="text-right">Score</TableHead>
                    <TableHead>Country</TableHead>
                    <TableHead className="hidden md:table-cell">Category</TableHead>
                    <TableHead className="text-right">Contacts</TableHead>
                    <TableHead className="hidden lg:table-cell">Source</TableHead>
                    <TableHead className="hidden sm:table-cell">Updated</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.leads.map(lead => (
                    <LeadRow key={lead.id} lead={lead} />
                  ))}
                </TableBody>
              </Table>
            )}

            <div className="text-text-muted flex items-center justify-between text-xs">
              <span>{total === 0 ? 'No leads' : `${first}–${last} of ${total}`}{isFetching ? ' · updating…' : ''}</span>
              <div className="flex gap-2">
                <Button type="button" size="sm" variant="outline" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>Previous</Button>
                <Button type="button" size="sm" variant="outline" disabled={offset + PAGE_SIZE >= total} onClick={() => setOffset(offset + PAGE_SIZE)}>Next</Button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
