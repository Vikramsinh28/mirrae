import { axios } from '@/lib/utils';
import type { LeadStage } from '@/lib/growth/stages';

/** Admin-only calls for the growth pipeline (the server refuses everyone else). */

export type LeadPlatform = 'SHOPIFY' | 'OTHER' | 'UNKNOWN';

export interface GrowthLeadRow {
  id: string;
  domain: string;
  name: string | null;
  country: string | null;
  category: string | null;
  platform: LeadPlatform;
  stage: LeadStage;
  source: string;
  score: number | null;
  updatedAt: string;
  contactCount: number;
}

export interface GrowthLeadsQuery {
  stage?: LeadStage;
  country?: string;
  search?: string;
  limit: number;
  offset: number;
}

export interface GrowthLeadsPage {
  total: number;
  leads: GrowthLeadRow[];
  stageCounts: Partial<Record<LeadStage, number>>;
}

export interface LeadImportInput {
  line?: number;
  website: string;
  name?: string;
  country?: string;
  category?: string;
  companyNumber?: string;
  email?: string;
}

export interface LeadImportIssue {
  line?: number;
  value: string;
  message: string;
}

export interface LeadImportResult {
  created: number;
  duplicates: string[];
  suppressed: string[];
  invalid: LeadImportIssue[];
  warnings: LeadImportIssue[];
}

export type LeadEventType = 'CREATED' | 'STAGE_CHANGED' | 'DETAILS_CHANGED' | 'NOTE' | 'CONTACT_ADDED' | 'DO_NOT_CONTACT' | 'RESEARCHED';

export interface LeadEvent {
  id: string;
  type: LeadEventType;
  data: Record<string, unknown>;
  createdAt: string;
  admin: { email: string } | null;
}

export interface LeadContact {
  id: string;
  email: string;
  kind: 'BUSINESS' | 'PERSONAL';
  sourceUrl: string | null;
  createdAt: string;
}

export interface LeadResearch {
  id: string;
  status: 'OK' | 'BLOCKED' | 'FAILED';
  facts: {
    title?: string | null;
    isShopify?: boolean | null;
    catalogue?: { productCount: number; withImages: number; clothingShare: number; categories: string[] } | null;
    emailsFound?: string[];
    company?: { number: string; name: string; status: string; type: string } | null;
    companyLookup?: string;
    stopReason?: string | null;
  };
  summary: string | null;
  score: number | null;
  breakdown: { reason: string; points: number }[];
  sourceUrls: string[];
  createdAt: string;
}

export interface GrowthLead {
  id: string;
  domain: string;
  name: string | null;
  platform: LeadPlatform;
  country: string | null;
  category: string | null;
  companyNumber: string | null;
  source: string;
  stage: LeadStage;
  stageChangedAt: string;
  createdAt: string;
  score: number | null;
  companyStatus: string | null;
  researchedAt: string | null;
  contacts: LeadContact[];
  events: LeadEvent[];
  research: LeadResearch[];
}

export interface LeadUpdateInput {
  stage?: LeadStage;
  name?: string | null;
  country?: string | null;
  category?: string | null;
  companyNumber?: string | null;
  platform?: LeadPlatform;
}

export interface Suppression {
  id: string;
  kind: 'EMAIL' | 'DOMAIN';
  value: string;
  reason: string;
  createdAt: string;
}

const unwrap = <T>(response: { data?: { data?: T } }): T => {
  if (!response.data?.data) throw new Error('No Data was sent in Response');
  return response.data.data;
};

export interface ResearchQueueStatus {
  queued: number;
  current: string | null;
}

export const growthApi = {
  researchStatus: async (): Promise<ResearchQueueStatus> => unwrap<ResearchQueueStatus>(await axios.get('/admin/growth/research')),

  startResearch: async (input: { leadIds: string[] } | { next: number }): Promise<{ accepted: number; skipped: number }> =>
    unwrap<{ accepted: number; skipped: number }>(await axios.post('/admin/growth/research', input)),

  leads: async (query: GrowthLeadsQuery): Promise<GrowthLeadsPage> => unwrap<GrowthLeadsPage>(await axios.get('/admin/growth/leads', { params: query })),

  importLeads: async (source: string, leads: LeadImportInput[]): Promise<LeadImportResult> =>
    unwrap<LeadImportResult>(await axios.post('/admin/growth/leads', { source, leads })),

  lead: async (id: string): Promise<GrowthLead> => unwrap<{ lead: GrowthLead }>(await axios.get(`/admin/growth/leads/${id}`)).lead,

  updateLead: async (id: string, changes: LeadUpdateInput) => unwrap(await axios.patch(`/admin/growth/leads/${id}`, changes)),

  addNote: async (id: string, text: string) => unwrap(await axios.post(`/admin/growth/leads/${id}/notes`, { text })),

  addContact: async (id: string, input: { email: string; sourceUrl?: string }) => unwrap(await axios.post(`/admin/growth/leads/${id}/contacts`, input)),

  doNotContact: async (id: string, reason: string) => unwrap(await axios.post(`/admin/growth/leads/${id}/do-not-contact`, { reason })),

  suppressions: async (query: { search?: string; limit: number; offset: number }): Promise<{ total: number; entries: Suppression[] }> =>
    unwrap<{ total: number; entries: Suppression[] }>(await axios.get('/admin/growth/suppressions', { params: query })),

  addSuppression: async (value: string, reason: string): Promise<{ kind: string; value: string; stoppedLeads: number }> =>
    unwrap<{ kind: string; value: string; stoppedLeads: number }>(await axios.post('/admin/growth/suppressions', { value, reason })),
};
