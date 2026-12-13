'use client';

import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useDraftEmail, useLeadEmails } from '@/hooks/useGrowth';
import type { GrowthLead } from '@/services/api/growth';

import { OutreachMessageItem } from './OutreachMessageItem';

const LIVE = new Set(['DRAFT', 'APPROVED', 'SENDING', 'SENT']);
const EMAILABLE = new Set(['QUALIFIED', 'DEMO_READY']);

/** The lead's outreach emails, and "Write email" for a qualified lead that has none yet. */
export function LeadEmailCard({ lead }: { lead: GrowthLead }) {
  const emails = useLeadEmails(lead.id);
  const draft = useDraftEmail(lead.id);
  const hasLive = emails.data?.messages.some(message => message.step === 1 && LIVE.has(message.status)) ?? false;
  const canDraft = EMAILABLE.has(lead.stage) && !hasLive;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Email</CardTitle>
        <CardDescription>
          The first email is written by AI from the research; you edit and approve it in the <Link href="/app/admin/growth/outbox" className="underline">outbox</Link>.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        {canDraft && (
          <div>
            <Button type="button" size="sm" onClick={() => draft.mutate(undefined)} disabled={draft.isPending}>
              {draft.isPending ? 'Writing…' : 'Write first email'}
            </Button>
          </div>
        )}
        {!EMAILABLE.has(lead.stage) && !hasLive && <p className="text-text-muted text-xs">Move the lead to Qualified to write an email.</p>}
        {emails.data?.messages.map(message => <OutreachMessageItem key={message.id} message={message} footer={emails.data.footer} />)}
      </CardContent>
    </Card>
  );
}
