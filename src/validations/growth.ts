import { z } from 'zod';

import { MAX_IMPORT_ROWS } from '@/lib/growth/csv';
import { normalizeCountry } from '@/lib/growth/leads';
import { MAX_BODY, MAX_DAILY_CAP, MAX_SUBJECT } from '@/lib/growth/outreach-rules';
import { LEAD_STAGES } from '@/lib/growth/stages';

/** Input rules for the admin growth pipeline (leads, notes, do-not-contact). */

const MAX_PAGE_SIZE = 100;
const DEFAULT_PAGE_SIZE = 50;
const MAX_SEARCH_LENGTH = 100;
const MAX_TEXT = 200;
const MAX_NOTE = 2000;
const MAX_WEBSITE = 500;
const MIN_REASON = 3;

const emptyToUndefined = (value: unknown) => (value === null || value === '' ? undefined : value);
const wholeNumber = (fallback: number) => (value: unknown) =>
  value === undefined || value === null || value === '' ? fallback : /^\d+$/.test(String(value)) ? Number(value) : Number.NaN;
const optionalText = (max: number) => z.preprocess(emptyToUndefined, z.string().trim().max(max).optional());

// ISO 3166-1 alpha-2; "UK" is what people type for the United Kingdom
const country = z
  .string()
  .transform(value => normalizeCountry(value) ?? '')
  .refine(value => value !== '', 'Use a two-letter country code such as GB');

export const leadStageSchema = z.enum(LEAD_STAGES);

export const growthLeadsQuerySchema = z.object({
  stage: z.preprocess(emptyToUndefined, leadStageSchema.optional()),
  country: z.preprocess(emptyToUndefined, country.optional()),
  search: optionalText(MAX_SEARCH_LENGTH),
  limit: z.preprocess(wholeNumber(DEFAULT_PAGE_SIZE), z.number().int().min(1).max(MAX_PAGE_SIZE)),
  offset: z.preprocess(wholeNumber(0), z.number().int().min(0)),
});

export const leadImportRowSchema = z.object({
  line: z.number().int().min(1).optional(),
  website: z.string().trim().min(1).max(MAX_WEBSITE),
  name: optionalText(MAX_TEXT),
  // A bad country or email in one row is reported for that row by the service, not a reason to refuse the file
  country: optionalText(MAX_TEXT),
  category: optionalText(MAX_TEXT),
  companyNumber: optionalText(MAX_TEXT),
  email: optionalText(MAX_TEXT),
});

export const leadImportSchema = z.object({
  source: z.string().trim().min(1).max(80),
  leads: z.array(leadImportRowSchema).min(1).max(MAX_IMPORT_ROWS),
});

export const leadUpdateSchema = z
  .object({
    stage: leadStageSchema.optional(),
    name: z.string().trim().max(MAX_TEXT).nullable().optional(),
    country: country.nullable().optional(),
    category: z.string().trim().max(MAX_TEXT).nullable().optional(),
    companyNumber: z.string().trim().max(MAX_TEXT).nullable().optional(),
    platform: z.enum(['SHOPIFY', 'OTHER', 'UNKNOWN']).optional(),
  })
  .strict()
  .refine(body => Object.keys(body).length > 0, 'Nothing to change');

export const leadNoteSchema = z.object({ text: z.string().trim().min(1).max(MAX_NOTE) });

export const leadContactSchema = z.object({
  email: z.string().trim().min(3).max(MAX_TEXT),
  sourceUrl: z.preprocess(emptyToUndefined, z.string().trim().url().max(MAX_WEBSITE).refine(url => /^https?:\/\//i.test(url), 'Use a web address').optional()),
});

export const reasonSchema = z.object({ reason: z.string().trim().min(MIN_REASON, 'Say why').max(MAX_TEXT) });

export const suppressionCreateSchema = reasonSchema.extend({ value: z.string().trim().min(3).max(MAX_TEXT) });

export const suppressionsQuerySchema = z.object({
  search: optionalText(MAX_SEARCH_LENGTH),
  limit: z.preprocess(wholeNumber(DEFAULT_PAGE_SIZE), z.number().int().min(1).max(MAX_PAGE_SIZE)),
  offset: z.preprocess(wholeNumber(0), z.number().int().min(0)),
});

export type GrowthLeadsQuery = z.infer<typeof growthLeadsQuerySchema>;
export type LeadImportRow = z.infer<typeof leadImportRowSchema>;
export type LeadUpdate = z.infer<typeof leadUpdateSchema>;
export type SuppressionsQuery = z.infer<typeof suppressionsQuerySchema>;

const MAX_RESEARCH_BATCH = 20;

/** Research some leads by id, or the next N never-researched NEW leads. */
export const researchRequestSchema = z.union([
  z.object({ leadIds: z.array(z.string().uuid()).min(1).max(MAX_RESEARCH_BATCH) }).strict(),
  z.object({ next: z.number().int().min(1).max(MAX_RESEARCH_BATCH) }).strict(),
]);

const OUTREACH_STATUSES = ['DRAFT', 'APPROVED', 'SENDING', 'SENT', 'FAILED', 'SKIPPED', 'BOUNCED'] as const;
const OUTBOX_VIEWS = { todo: ['DRAFT', 'APPROVED', 'SENDING', 'FAILED'], sent: ['SENT', 'BOUNCED'], skipped: ['SKIPPED'] } as const;
export type OutboxView = keyof typeof OUTBOX_VIEWS;
export type OutreachMessageStatus = (typeof OUTREACH_STATUSES)[number];

export const outboxQuerySchema = z.object({ view: z.enum(['todo', 'sent', 'skipped']).default('todo') });
export const outboxStatuses = (view: OutboxView): OutreachMessageStatus[] => [...OUTBOX_VIEWS[view]];

export const outreachMessageActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('edit'), subject: z.string().trim().min(3).max(MAX_SUBJECT), body: z.string().trim().min(20).max(MAX_BODY) }).strict(),
  z.object({ action: z.literal('approve') }).strict(),
  z.object({ action: z.literal('skip') }).strict(),
  z.object({ action: z.literal('retry') }).strict(),
]);

export const outreachSettingsSchema = z
  .object({ paused: z.boolean().optional(), dailyCap: z.number().int().min(1).max(MAX_DAILY_CAP).optional() })
  .strict()
  .refine(value => value.paused !== undefined || value.dailyCap !== undefined, 'Nothing to change');
