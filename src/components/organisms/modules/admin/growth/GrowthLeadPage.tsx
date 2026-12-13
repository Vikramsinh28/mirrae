'use client';

import Link from 'next/link';
import { useState } from 'react';

import { PageHeaderWithAction } from '@/components/molecules/common/PageHeaderWithAction';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useDoNotContact, useGrowthLead } from '@/hooks/useGrowth';
import type { GrowthLead } from '@/services/api/growth';

import { LeadContactsCard } from './LeadContactsCard';
import { LeadDetailsCard } from './LeadDetailsCard';
import { LeadEmailCard } from './LeadEmailCard';
import { LeadResearchCard } from './LeadResearchCard';
import { LeadStageBadge } from './LeadStageBadge';
import { LeadTimelineCard } from './LeadTimelineCard';

function DoNotContactCard({ lead }: { lead: GrowthLead }) {
  const [reason, setReason] = useState('');
  const stop = useDoNotContact(lead.id);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (reason.trim().length < 3) return;
    if (window.confirm(`Stop all contact with ${lead.domain} for good? Its website and addresses go on the do-not-contact list. This cannot be undone.`)) {
      stop.mutate(reason.trim());
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Do not contact</CardTitle>
        <CardDescription>Use this when a store asks us to stop, or must never be emailed (for example a sole trader under UK rules).</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="flex flex-wrap gap-2">
          <Input value={reason} onChange={event => setReason(event.target.value)} placeholder="Reason, e.g. Asked us not to write" aria-label="Reason" maxLength={200} className="h-9 max-w-sm text-xs" />
          <Button type="submit" size="sm" variant="destructive" disabled={reason.trim().length < 3 || stop.isPending}>
            Stop contact
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

/** One lead: details, contacts, timeline with notes, and the do-not-contact switch. */
export function GrowthLeadPage({ leadId }: { leadId: string }) {
  const { data: lead, isLoading, isError } = useGrowthLead(leadId);

  return (
    <div className="min-h-screen">
      <PageHeaderWithAction title={lead ? (lead.name ?? lead.domain) : 'Lead'} description={lead ? lead.domain : undefined} />
      <div className="grid gap-4 p-4 max-sm:p-3">
        <Link href="/app/admin/growth" className="text-text-muted w-fit text-xs underline-offset-2 hover:underline">
          ← Pipeline
        </Link>
        {isLoading && <Skeleton className="h-64 rounded-lg" />}
        {isError && <p role="alert" className="text-destructive text-xs">Could not load this lead. It may not exist.</p>}
        {lead && (
          <>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <LeadStageBadge stage={lead.stage} />
              <a href={`https://${lead.domain}`} target="_blank" rel="noopener noreferrer" className="text-text-muted underline-offset-2 hover:underline">
                Open website
              </a>
              <span className="text-text-muted">Added {new Date(lead.createdAt).toLocaleDateString()} from {lead.source}</span>
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="grid content-start gap-4">
                <LeadDetailsCard key={`${lead.stage}-${lead.events[0]?.id ?? ''}`} lead={lead} />
                <LeadContactsCard lead={lead} />
                {lead.stage !== 'DO_NOT_CONTACT' && <DoNotContactCard lead={lead} />}
              </div>
              <div className="grid content-start gap-4">
                {lead.stage !== 'DO_NOT_CONTACT' && <LeadEmailCard lead={lead} />}
                <LeadResearchCard lead={lead} />
                <LeadTimelineCard lead={lead} />
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
