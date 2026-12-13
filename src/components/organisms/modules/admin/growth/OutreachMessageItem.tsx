'use client';

import Link from 'next/link';
import { useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useEmailAction } from '@/hooks/useGrowth';
import type { OutreachMessage, OutreachStatus } from '@/services/api/growth';

const STATUS: Record<OutreachStatus, { label: string; variant: 'default' | 'secondary' | 'success' | 'warning' | 'error' }> = {
  DRAFT: { label: 'Draft: check and approve', variant: 'warning' },
  APPROVED: { label: 'Approved: waiting to send', variant: 'default' },
  SENDING: { label: 'Sending', variant: 'default' },
  SENT: { label: 'Sent', variant: 'success' },
  FAILED: { label: 'Failed', variant: 'error' },
  SKIPPED: { label: 'Not sent', variant: 'secondary' },
  BOUNCED: { label: 'Refused by their mail server', variant: 'error' },
};

interface Props {
  message: OutreachMessage;
  footer: string;
  showLead?: boolean;
}

/** One outreach email: read it, edit a draft, approve, skip or retry. The fixed footer is shown but never editable. */
export function OutreachMessageItem({ message, footer, showLead = false }: Props) {
  const act = useEmailAction();
  const [editing, setEditing] = useState(false);
  const [subject, setSubject] = useState(message.subject);
  const [body, setBody] = useState(message.body);
  const status = STATUS[message.status];
  const busy = act.isPending;

  const run = (input: Parameters<typeof act.mutate>[0]['input']) => act.mutate({ id: message.id, input });
  const handleSave = async () => {
    await act.mutateAsync({ id: message.id, input: { action: 'edit', subject: subject.trim(), body: body.trim() } });
    setEditing(false);
  };
  const handleApprove = () => {
    if (window.confirm(`Approve this email to ${message.contact?.email ?? 'the store'}? It will be sent in UK office hours.`)) run({ action: 'approve' });
  };

  return (
    <article className="border-border grid gap-3 rounded-lg border p-3">
      <header className="flex flex-wrap items-center gap-2 text-xs">
        <Badge variant={status.variant}>{status.label}</Badge>
        {showLead && (
          <Link href={`/app/admin/growth/leads/${message.lead.id}`} className="font-medium underline-offset-2 hover:underline">
            {message.lead.name ?? message.lead.domain}
          </Link>
        )}
        <span className="text-text-muted">to {message.contact?.email ?? '–'}</span>
        {showLead && message.lead.score !== null && <span className="text-text-muted">score {message.lead.score}</span>}
        <span className="text-text-muted ml-auto">{new Date(message.sentAt ?? message.createdAt).toLocaleString()}</span>
      </header>

      {editing ? (
        <div className="grid gap-2">
          <Input value={subject} onChange={event => setSubject(event.target.value)} maxLength={150} aria-label="Subject" className="text-xs" />
          <Textarea value={body} onChange={event => setBody(event.target.value)} maxLength={3000} rows={10} aria-label="Email text" className="text-xs" />
        </div>
      ) : (
        <div className="grid gap-1">
          <p className="text-text text-sm font-medium">{message.subject}</p>
          <p className="text-text text-xs whitespace-pre-wrap">{message.body}</p>
        </div>
      )}
      <p className="text-text-muted border-border border-t pt-2 text-[11px] whitespace-pre-wrap">--{'\n'}{footer}</p>

      {message.error && <p className="text-destructive text-xs">{message.error}</p>}
      {showLead && message.lead.research[0]?.summary && <p className="text-text-muted bg-muted rounded p-2 text-[11px] whitespace-pre-wrap">Research: {message.lead.research[0].summary}</p>}

      <div className="flex flex-wrap gap-2">
        {message.status === 'DRAFT' && !editing && (
          <>
            <Button type="button" size="sm" onClick={handleApprove} disabled={busy}>
              Approve
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setEditing(true)} disabled={busy}>
              Edit
            </Button>
          </>
        )}
        {editing && (
          <>
            <Button type="button" size="sm" onClick={handleSave} disabled={busy || subject.trim().length < 3 || body.trim().length < 20}>
              Save
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setSubject(message.subject);
                setBody(message.body);
                setEditing(false);
              }}
            >
              Cancel
            </Button>
          </>
        )}
        {message.status === 'FAILED' && (
          <Button type="button" size="sm" variant="outline" onClick={() => run({ action: 'retry' })} disabled={busy}>
            Try again
          </Button>
        )}
        {['DRAFT', 'APPROVED', 'FAILED'].includes(message.status) && !editing && (
          <Button type="button" size="sm" variant="ghost" onClick={() => run({ action: 'skip' })} disabled={busy}>
            Don&apos;t send
          </Button>
        )}
      </div>
    </article>
  );
}
