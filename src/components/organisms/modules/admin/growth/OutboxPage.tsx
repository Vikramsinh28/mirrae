'use client';

import { useState } from 'react';

import { PageHeaderWithAction } from '@/components/molecules/common/PageHeaderWithAction';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useOutbox, useUpdateOutreachSettings } from '@/hooks/useGrowth';
import type { Outbox, OutboxViewName } from '@/services/api/growth';

import { OutreachMessageItem } from './OutreachMessageItem';

const VIEWS: { value: OutboxViewName; label: string }[] = [
  { value: 'todo', label: 'To do' },
  { value: 'sent', label: 'Sent' },
  { value: 'skipped', label: 'Not sent' },
];

function SendingCard({ outbox }: { outbox: Outbox }) {
  const update = useUpdateOutreachSettings();
  const [cap, setCap] = useState(String(outbox.settings.dailyCap));
  const { settings } = outbox;
  const capValue = Number(cap);
  const capValid = Number.isInteger(capValue) && capValue >= 1 && capValue <= 50;

  const state = !outbox.mailboxReady
    ? 'The outreach mailbox is not set up on the server yet, so nothing is sent.'
    : settings.paused
      ? `Paused. ${settings.pauseNote ?? ''}`
      : outbox.sendingHoursNow
        ? 'Sending approved emails one at a time.'
        : 'Waiting for UK office hours (Monday to Friday, 09:00 to 17:00).';

  return (
    <Card>
      <CardHeader>
        <CardTitle>Sending</CardTitle>
        <CardDescription>
          Only approved emails are sent, at most one every few minutes. Sending pauses by itself if several emails bounce.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 text-xs">
        <p className={settings.paused || !outbox.mailboxReady ? 'text-destructive' : 'text-text'}>{state}</p>
        <p className="text-text-muted">
          Sent in the last 24 hours: {outbox.sentToday} of {settings.dailyCap}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant={settings.paused ? 'default' : 'outline'}
            disabled={update.isPending}
            onClick={() => update.mutate({ paused: !settings.paused })}
          >
            {settings.paused ? 'Resume sending' : 'Pause sending'}
          </Button>
          <label className="text-text-muted flex items-center gap-1">
            Daily limit
            <Input value={cap} onChange={event => setCap(event.target.value)} inputMode="numeric" className="h-8 w-16 text-xs" aria-label="Daily limit" />
          </label>
          <Button type="button" size="sm" variant="outline" disabled={!capValid || capValue === settings.dailyCap || update.isPending} onClick={() => update.mutate({ dailyCap: capValue })}>
            Save limit
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/** Outreach emails: check and approve drafts, watch what was sent, and pause or limit sending. */
export function OutboxPage() {
  const [view, setView] = useState<OutboxViewName>('todo');
  const { data, isLoading, isError } = useOutbox(view);

  return (
    <div className="min-h-screen">
      <PageHeaderWithAction title="Outbox" description="Emails to stores. Nothing is sent until you approve it, and every email carries a way to say stop." />
      <div className="grid gap-4 p-4 max-sm:p-3">
        {data && <SendingCard key={`${data.settings.dailyCap}`} outbox={data} />}

        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Outbox views">
          {VIEWS.map(item => (
            <Button key={item.value} type="button" role="tab" aria-selected={view === item.value} size="sm" variant={view === item.value ? 'default' : 'outline'} onClick={() => setView(item.value)}>
              {item.label}
            </Button>
          ))}
        </div>

        {isLoading && <Skeleton className="h-48 rounded-lg" />}
        {isError && <p role="alert" className="text-destructive text-xs">Could not load the outbox. Please try again.</p>}
        {data && data.messages.length === 0 && <p className="text-text-muted text-xs">Nothing here. Write emails from a qualified lead&apos;s page.</p>}
        {data && data.messages.map(message => <OutreachMessageItem key={message.id} message={message} footer={data.footer} showLead />)}
      </div>
    </div>
  );
}
