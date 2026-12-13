'use client';

import { useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useResearchQueue, useStartResearch } from '@/hooks/useGrowth';
import { QUALIFIED_SCORE } from '@/lib/growth/score';
import type { GrowthLead, LeadResearch } from '@/services/api/growth';

const COOLDOWN_MS = 7 * 86_400_000;

const STATUS_TEXT: Record<LeadResearch['status'], { label: string; variant: 'success' | 'warning' | 'error' }> = {
  OK: { label: 'Done', variant: 'success' },
  BLOCKED: { label: 'Store refused us', variant: 'warning' },
  FAILED: { label: 'Could not reach the site', variant: 'error' },
};

const COMPANY_LOOKUP_TEXT: Record<string, string> = {
  SKIPPED: 'Not looked up (not a UK lead)',
  NOT_CONFIGURED: 'Not looked up (Companies House key not set yet)',
  NOT_FOUND: 'Not found on Companies House',
  NO_EXACT_MATCH: 'No exact name match on Companies House (add the company number)',
  ERROR: 'Companies House did not answer',
};

const safeLink = (url: string) => (/^https:\/\//i.test(url) ? url : null);

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-0.5">
      <dt className="text-text-muted text-[11px]">{label}</dt>
      <dd className="text-text text-xs break-words">{children}</dd>
    </div>
  );
}

function ResearchDetails({ research }: { research: LeadResearch }) {
  const { facts } = research;
  const status = STATUS_TEXT[research.status];
  const catalogue = facts.catalogue;
  const company = facts.company;
  const companyText = company ? `${company.name} (${company.number}) · ${company.status} · ${company.type}` : (COMPANY_LOOKUP_TEXT[facts.companyLookup ?? ''] ?? '–');

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Badge variant={status.variant}>{status.label}</Badge>
        {facts.stopReason && <span className="text-text-muted">stopped at: {facts.stopReason}</span>}
        <span className="text-text-muted">{new Date(research.createdAt).toLocaleString()}</span>
      </div>

      {research.score !== null && (
        <div className="grid gap-1">
          <p className="text-text text-2xl font-semibold">
            {research.score}
            <span className="text-text-muted ml-1 text-xs font-normal">/ 100 {research.score >= QUALIFIED_SCORE ? '· worth qualifying' : ''}</span>
          </p>
          <ul className="grid gap-0.5">
            {research.breakdown.map(item => (
              <li key={item.reason} className={`text-xs ${item.points > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-destructive'}`}>
                {item.points > 0 ? '+' : ''}
                {item.points} {item.reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      {research.summary && <p className="text-text text-xs whitespace-pre-wrap">{research.summary}</p>}

      <dl className="grid gap-3 sm:grid-cols-2">
        <Fact label="Site title">{facts.title ?? '–'}</Fact>
        <Fact label="Shopify">{facts.isShopify === null || facts.isShopify === undefined ? 'Unknown' : facts.isShopify ? 'Yes' : 'No'}</Fact>
        <Fact label="Catalogue">
          {catalogue ? `${catalogue.productCount} products read · ${Math.round(catalogue.clothingShare * 100)}% clothing · ${catalogue.categories.join(', ') || 'no garment kinds'}` : 'Not read'}
        </Fact>
        <Fact label="Company">{companyText}</Fact>
        <Fact label="Addresses on the site">{facts.emailsFound?.length ? facts.emailsFound.join(', ') : 'None found'}</Fact>
        <Fact label="Pages read">
          <span className="grid gap-0.5">
            {research.sourceUrls.map(url => {
              const link = safeLink(url);
              return link ? (
                <a key={url} href={link} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:underline">
                  {new URL(link).pathname + new URL(link).search}
                </a>
              ) : null;
            })}
          </span>
        </Fact>
      </dl>
    </div>
  );
}

/** The last research of a lead and the button to run it (at most once a week per lead). */
export function LeadResearchCard({ lead }: { lead: GrowthLead }) {
  const start = useStartResearch();
  const queue = useResearchQueue();
  // Read once per mount: the cooldown is days long, so a stale clock for a page view does not matter
  const [now] = useState(() => Date.now());
  const latest = lead.research[0];
  const nextAllowed = lead.researchedAt ? new Date(new Date(lead.researchedAt).getTime() + COOLDOWN_MS) : null;
  const tooSoon = !!nextAllowed && nextAllowed.getTime() > now;
  const running = queue.data?.current === lead.id;
  const locked = lead.stage === 'DO_NOT_CONTACT';

  const handleClick = () => start.mutate({ leadIds: [lead.id] });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Research</CardTitle>
        <CardDescription>Reads the store&apos;s robots.txt, homepage, contact page and (Shopify) catalogue, a few seconds apart, and stops if the store refuses. UK leads are checked on Companies House.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {!locked && (
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" onClick={handleClick} disabled={tooSoon || running || start.isPending}>
              {running ? 'Researching…' : latest ? 'Research again' : 'Research now'}
            </Button>
            {tooSoon && nextAllowed && <span className="text-text-muted text-xs">Again from {nextAllowed.toLocaleDateString()}</span>}
            {start.data && start.data.accepted > 0 && !running && <span className="text-text-muted text-xs">Queued; takes about half a minute.</span>}
          </div>
        )}
        {latest ? <ResearchDetails research={latest} /> : <p className="text-text-muted text-xs">Not researched yet.</p>}
      </CardContent>
    </Card>
  );
}
