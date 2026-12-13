import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';

import { useApiMutation } from '@/hooks/useApiMutation';
import { growthApi, type GrowthLeadsQuery, type LeadImportInput, type LeadUpdateInput, type OutboxViewName, type OutreachAction, type OutreachSettings } from '@/services/api/growth';

const LEADS_KEY = ['growthLeads'];
const LEAD_KEY = ['growthLead'];
const SUPPRESSIONS_KEY = ['growthSuppressions'];
const RESEARCH_KEY = ['growthResearchQueue'];
const RESEARCH_POLL_MS = 5_000;
const OUTBOX_KEY = ['growthOutbox'];
const LEAD_EMAILS_KEY = ['growthLeadEmails'];
const ALL = [LEADS_KEY, LEAD_KEY, SUPPRESSIONS_KEY];

export function useGrowthLeads(query: GrowthLeadsQuery) {
  return useQuery({ queryKey: [...LEADS_KEY, query], queryFn: () => growthApi.leads(query), placeholderData: keepPreviousData });
}

export function useGrowthLead(id: string) {
  return useQuery({ queryKey: [...LEAD_KEY, id], queryFn: () => growthApi.lead(id) });
}

export function useImportLeads() {
  return useApiMutation({
    mutationFn: ({ source, leads }: { source: string; leads: LeadImportInput[] }) => growthApi.importLeads(source, leads),
    invalidateQueries: [LEADS_KEY],
    showSuccessToast: false,
  });
}

export function useUpdateLead(id: string) {
  return useApiMutation({ mutationFn: (changes: LeadUpdateInput) => growthApi.updateLead(id, changes), invalidateQueries: [LEADS_KEY, LEAD_KEY], successMessage: 'Lead updated' });
}

export function useAddLeadNote(id: string) {
  return useApiMutation({ mutationFn: (text: string) => growthApi.addNote(id, text), invalidateQueries: [LEAD_KEY, LEADS_KEY], showSuccessToast: false });
}

export function useAddLeadContact(id: string) {
  return useApiMutation({
    mutationFn: (input: { email: string; sourceUrl?: string }) => growthApi.addContact(id, input),
    invalidateQueries: [LEAD_KEY, LEADS_KEY],
    successMessage: 'Contact added',
  });
}

export function useDoNotContact(id: string) {
  return useApiMutation({ mutationFn: (reason: string) => growthApi.doNotContact(id, reason), invalidateQueries: ALL, successMessage: 'Lead stopped' });
}

export function useSuppressions(query: { search?: string; limit: number; offset: number }) {
  return useQuery({ queryKey: [...SUPPRESSIONS_KEY, query], queryFn: () => growthApi.suppressions(query), placeholderData: keepPreviousData });
}

export function useAddSuppression() {
  return useApiMutation({
    mutationFn: ({ value, reason }: { value: string; reason: string }) => growthApi.addSuppression(value, reason),
    invalidateQueries: ALL,
    showSuccessToast: false,
  });
}

/** The research queue; polled while anything is waiting or running, and the lead lists refresh as it finishes. */
export function useResearchQueue() {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: RESEARCH_KEY,
    queryFn: async () => {
      const before = queryClient.getQueryData<{ queued: number; current: string | null }>(RESEARCH_KEY);
      const status = await growthApi.researchStatus();
      const wasBusy = !!before && (before.queued > 0 || before.current !== null);
      // Refresh the leads whenever a lead finished (the one being researched changed) or the queue went idle
      if (wasBusy && before.current !== status.current) {
        queryClient.invalidateQueries({ queryKey: LEADS_KEY });
        queryClient.invalidateQueries({ queryKey: LEAD_KEY });
      }
      return status;
    },
    refetchInterval: query => (query.state.data && (query.state.data.queued > 0 || query.state.data.current) ? RESEARCH_POLL_MS : false),
  });
}

export function useStartResearch() {
  return useApiMutation({
    mutationFn: (input: { leadIds: string[] } | { next: number }) => growthApi.startResearch(input),
    invalidateQueries: [RESEARCH_KEY],
    showSuccessToast: false,
  });
}

export function useOutbox(view: OutboxViewName) {
  return useQuery({ queryKey: [...OUTBOX_KEY, view], queryFn: () => growthApi.outbox(view) });
}

export function useLeadEmails(leadId: string) {
  return useQuery({ queryKey: [...LEAD_EMAILS_KEY, leadId], queryFn: () => growthApi.leadEmails(leadId) });
}

export function useDraftEmail(leadId: string) {
  return useApiMutation({
    mutationFn: (_: void) => growthApi.draftEmail(leadId),
    invalidateQueries: [LEAD_EMAILS_KEY, LEAD_KEY, OUTBOX_KEY],
    successMessage: 'Email written. Check it, then approve it.',
  });
}

export function useEmailAction() {
  return useApiMutation({
    mutationFn: ({ id, input }: { id: string; input: OutreachAction }) => growthApi.actOnEmail(id, input),
    invalidateQueries: [OUTBOX_KEY, LEAD_EMAILS_KEY, LEAD_KEY],
    showSuccessToast: false,
  });
}

export function useUpdateOutreachSettings() {
  return useApiMutation({
    mutationFn: (changes: Partial<Pick<OutreachSettings, 'paused' | 'dailyCap'>>) => growthApi.updateOutreachSettings(changes),
    invalidateQueries: [OUTBOX_KEY],
    successMessage: 'Sending settings saved',
  });
}
