'use client';

import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { useAddLeadNote } from '@/hooks/useGrowth';
import { LEAD_STAGE_LABELS, type LeadStage } from '@/lib/growth/stages';
import type { GrowthLead, LeadEvent } from '@/services/api/growth';

const MAX_NOTE = 2000;

const stageLabel = (value: unknown) => LEAD_STAGE_LABELS[value as LeadStage] ?? String(value);

function describe(event: LeadEvent): string {
  const data = event.data;
  switch (event.type) {
    case 'CREATED':
      return `Added (${String(data.source ?? 'unknown source')})`;
    case 'STAGE_CHANGED':
      return `Stage: ${stageLabel(data.from)} → ${stageLabel(data.to)}`;
    case 'DETAILS_CHANGED':
      return `Changed ${Object.keys((data.changes as object) ?? {}).join(', ')}`;
    case 'CONTACT_ADDED':
      return `Contact added: ${String(data.email)}`;
    case 'DO_NOT_CONTACT':
      return `Do not contact: ${String(data.reason ?? '')}`;
    case 'RESEARCHED':
      return `Researched (${String(data.status)}${data.score === null || data.score === undefined ? '' : `, score ${String(data.score)}`}${data.contactsFound ? `, ${String(data.contactsFound)} new address(es)` : ''})`;
    case 'EMAIL_DRAFTED':
      return 'Email written (draft)';
    case 'EMAIL_APPROVED':
      return 'Email approved for sending';
    case 'EMAIL_SKIPPED':
      return `Email not sent${data.error ? ` (${String(data.error)})` : ''}`;
    case 'EMAIL_SENT':
      return 'Email sent';
    case 'EMAIL_FAILED':
      return `Email ${data.status === 'BOUNCED' ? 'refused by their mail server' : 'failed'}${data.error ? `: ${String(data.error)}` : ''}`;
    case 'NOTE':
      return String(data.text ?? '');
  }
}

/** Notes and every change to the lead, newest first. */
export function LeadTimelineCard({ lead }: { lead: GrowthLead }) {
  const [note, setNote] = useState('');
  const addNote = useAddLeadNote(lead.id);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!note.trim()) return;
    try {
      await addNote.mutateAsync(note.trim());
      setNote('');
    } catch {
      // Shown by the shared API error handling
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Timeline</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        <form onSubmit={handleSubmit} className="grid gap-2">
          <Textarea value={note} onChange={event => setNote(event.target.value)} placeholder="Add a note (what you saw, who you spoke to, what to do next)" maxLength={MAX_NOTE} aria-label="Note" className="text-xs" />
          <Button type="submit" size="sm" className="w-fit" disabled={!note.trim() || addNote.isPending}>
            Add note
          </Button>
        </form>
        <ol className="grid gap-3">
          {lead.events.map(event => (
            <li key={event.id} className="border-border grid gap-0.5 border-l-2 pl-3">
              <p className={`text-xs break-words whitespace-pre-wrap ${event.type === 'NOTE' ? 'text-text' : 'text-text-muted'}`}>{describe(event)}</p>
              <p className="text-text-muted text-[11px]">
                {new Date(event.createdAt).toLocaleString()} · {event.admin?.email ?? 'system'}
              </p>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}
