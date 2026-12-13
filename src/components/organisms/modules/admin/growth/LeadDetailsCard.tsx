'use client';

import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useUpdateLead } from '@/hooks/useGrowth';
import { LEAD_STAGE_LABELS, LEAD_STAGES, canMoveToStage, type LeadStage } from '@/lib/growth/stages';
import type { GrowthLead, LeadPlatform, LeadUpdateInput } from '@/services/api/growth';

const FIELD = 'border-input bg-background h-9 rounded-md border px-3 text-xs';
type TextField = 'name' | 'country' | 'category' | 'companyNumber';
const TEXT_FIELDS: { key: TextField; label: string }[] = [
  { key: 'name', label: 'Store name' },
  { key: 'country', label: 'Country (two letters)' },
  { key: 'category', label: 'Category' },
  { key: 'companyNumber', label: 'Company number' },
];

const formOf = (lead: GrowthLead) => ({
  stage: lead.stage,
  platform: lead.platform,
  name: lead.name ?? '',
  country: lead.country ?? '',
  category: lead.category ?? '',
  companyNumber: lead.companyNumber ?? '',
});

/** Only what changed is sent; an emptied field is cleared. */
function changesOf(lead: GrowthLead, form: ReturnType<typeof formOf>): LeadUpdateInput {
  const text = TEXT_FIELDS.flatMap(({ key }) => {
    const value = form[key].trim() === '' ? null : form[key].trim();
    return value === lead[key] ? [] : [[key, value] as const];
  });
  return {
    ...Object.fromEntries(text),
    ...(form.stage !== lead.stage ? { stage: form.stage } : {}),
    ...(form.platform !== lead.platform ? { platform: form.platform } : {}),
  };
}

/** Stage and details of a lead. A do-not-contact lead is read-only. */
export function LeadDetailsCard({ lead }: { lead: GrowthLead }) {
  // Keyed by the parent on the lead's last change, so the form restarts from the saved values
  const [form, setForm] = useState(() => formOf(lead));
  const update = useUpdateLead(lead.id);
  const locked = lead.stage === 'DO_NOT_CONTACT';
  const changes = changesOf(lead, form);
  const hasChanges = Object.keys(changes).length > 0;
  const stageOptions = LEAD_STAGES.filter(stage => stage === lead.stage || canMoveToStage(lead.stage, stage));

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (hasChanges && !locked) update.mutate(changes);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Details</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="lead-stage">Stage</Label>
              <select id="lead-stage" className={FIELD} value={form.stage} disabled={locked} onChange={event => setForm({ ...form, stage: event.target.value as LeadStage })}>
                {stageOptions.map(stage => (
                  <option key={stage} value={stage}>{LEAD_STAGE_LABELS[stage]}</option>
                ))}
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="lead-platform">Platform</Label>
              <select id="lead-platform" className={FIELD} value={form.platform} disabled={locked} onChange={event => setForm({ ...form, platform: event.target.value as LeadPlatform })}>
                <option value="UNKNOWN">Not known yet</option>
                <option value="SHOPIFY">Shopify</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
            {TEXT_FIELDS.map(({ key, label }) => (
              <div key={key} className="grid gap-1.5">
                <Label htmlFor={`lead-${key}`}>{label}</Label>
                <Input id={`lead-${key}`} value={form[key]} disabled={locked} maxLength={key === 'country' ? 2 : 200} onChange={event => setForm({ ...form, [key]: event.target.value })} className="h-9 text-xs" />
              </div>
            ))}
          </div>
          {!locked && (
            <Button type="submit" size="sm" className="w-fit" disabled={!hasChanges || update.isPending} isLoading={update.isPending} loadingText="Saving…">
              Save
            </Button>
          )}
        </form>
      </CardContent>
    </Card>
  );
}
