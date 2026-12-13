'use client';

import { useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useAddLeadContact } from '@/hooks/useGrowth';
import type { GrowthLead } from '@/services/api/growth';

// sourceUrl is checked to be http(s) on the server; checked again here before it becomes a link
const safeLink = (url: string | null) => (url && /^https?:\/\//i.test(url) ? url : null);

/** The lead's email addresses. Role addresses (info@, hello@) are preferred over named people. */
export function LeadContactsCard({ lead }: { lead: GrowthLead }) {
  const [email, setEmail] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const add = useAddLeadContact(lead.id);
  const locked = lead.stage === 'DO_NOT_CONTACT';

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!email.trim()) return;
    try {
      await add.mutateAsync({ email: email.trim(), ...(sourceUrl.trim() ? { sourceUrl: sourceUrl.trim() } : {}) });
      setEmail('');
      setSourceUrl('');
    } catch {
      // Shown by the shared API error handling (for example "on the do-not-contact list")
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Contacts</CardTitle>
        <CardDescription>Prefer a business address the store publishes for enquiries. Note where it was found.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        {lead.contacts.length === 0 ? (
          <p className="text-text-muted text-xs">No address yet.</p>
        ) : (
          <ul className="grid gap-2">
            {lead.contacts.map(contact => {
              const link = safeLink(contact.sourceUrl);
              return (
                <li key={contact.id} className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-text font-medium break-all">{contact.email}</span>
                  <Badge variant={contact.kind === 'BUSINESS' ? 'success' : 'warning'}>{contact.kind === 'BUSINESS' ? 'Business' : 'Person'}</Badge>
                  {link && (
                    <a href={link} target="_blank" rel="noopener noreferrer" className="text-text-muted underline-offset-2 hover:underline">
                      found here
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {!locked && (
          <form onSubmit={handleSubmit} className="flex flex-wrap gap-2">
            <Input value={email} onChange={event => setEmail(event.target.value)} type="email" placeholder="info@store.co.uk" aria-label="Email address" className="h-9 max-w-[16rem] text-xs" />
            <Input value={sourceUrl} onChange={event => setSourceUrl(event.target.value)} placeholder="Found on (page address)" aria-label="Page the address was found on" className="h-9 max-w-[16rem] text-xs" />
            <Button type="submit" size="sm" disabled={!email.trim() || add.isPending}>
              Add
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
