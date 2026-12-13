import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { useApiMutation } from '@/hooks/useApiMutation';
import { growthApi, type GrowthLeadsQuery, type LeadImportInput, type LeadUpdateInput } from '@/services/api/growth';

const LEADS_KEY = ['growthLeads'];
const LEAD_KEY = ['growthLead'];
const SUPPRESSIONS_KEY = ['growthSuppressions'];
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
