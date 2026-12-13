import { contactKindOf, normalizeCountry, normalizeDomain, normalizeEmail, platformOfDomain } from '@/lib/growth/leads';
import { canMoveToStage } from '@/lib/growth/stages';
import * as growthRepo from '@/services/repositories/growth';
import type { NewLead } from '@/services/repositories/growth';
import type { GrowthLeadsQuery, LeadImportRow, LeadUpdate, SuppressionsQuery } from '@/validations/growth';

/** The admin growth pipeline (G0): leads, their contacts and notes, and the do-not-contact list. Callers are admins. */

interface RowIssue {
  line?: number;
  value: string;
  message: string;
}

export interface ImportResult {
  created: number;
  duplicates: string[];
  suppressed: string[];
  invalid: RowIssue[];
  warnings: RowIssue[];
}

type Fail<R extends string> = { ok: false; reason: R };
const fail = <R extends string>(reason: R): Fail<R> => ({ ok: false, reason });
const OK = { ok: true } as const;

const issue = (row: LeadImportRow, value: string, message: string): RowIssue => ({ ...(row.line ? { line: row.line } : {}), value, message });

/** Turns one import row into a lead (or the reason it was left out), given what the database already knows. */
function readRow(row: LeadImportRow, domain: string, suppressed: Set<string>): { lead: NewLead; warnings: RowIssue[] } {
  const email = row.email ? normalizeEmail(row.email) : null;
  const country = row.country ? normalizeCountry(row.country) : null;
  const warnings = [
    ...(row.email && !email ? [issue(row, row.email, 'Not an email address; lead added without it')] : []),
    ...(email && suppressed.has(email) ? [issue(row, email, 'Address is on the do-not-contact list; lead added without it')] : []),
    ...(row.country && !country ? [issue(row, row.country, 'Not a two-letter country code; left empty')] : []),
  ];
  const contact = email && !suppressed.has(email) ? { email, kind: contactKindOf(email) } : null;

  return {
    lead: {
      domain,
      name: row.name ?? null,
      country,
      category: row.category ?? null,
      companyNumber: row.companyNumber ?? null,
      platform: platformOfDomain(domain),
      contact,
    },
    warnings,
  };
}

export class GrowthLeadService {
  static list(query: GrowthLeadsQuery) {
    return growthRepo.listLeads(query);
  }

  /**
   * Adds leads from a form or a CSV file. A store already in the pipeline (or repeated in the file) is skipped, a
   * store on the do-not-contact list is never added, and a bad email or country only drops that field.
   */
  static async importLeads(adminId: number, source: string, rows: LeadImportRow[]): Promise<ImportResult> {
    const withDomain = rows.map(row => ({ row, domain: normalizeDomain(row.website) }));
    const invalid = withDomain.filter(({ domain }) => !domain).map(({ row }) => issue(row, row.website, 'Not a website address'));
    const valid = withDomain.flatMap(({ row, domain }) => (domain ? [{ row, domain }] : []));

    const emails = valid.flatMap(({ row }) => (row.email ? [normalizeEmail(row.email)].filter((email): email is string => !!email) : []));
    const [existing, suppressed] = await Promise.all([
      growthRepo.findExistingDomains(valid.map(({ domain }) => domain)),
      growthRepo.findSuppressed([...valid.map(({ domain }) => domain), ...emails]),
    ]);

    const initial = { seen: new Set<string>(), toCreate: [] as NewLead[], duplicates: [] as string[], suppressedDomains: [] as string[], warnings: [] as RowIssue[] };
    const sorted = valid.reduce((acc, { row, domain }) => {
      if (suppressed.has(domain)) return { ...acc, suppressedDomains: [...acc.suppressedDomains, domain] };
      if (existing.has(domain) || acc.seen.has(domain)) return { ...acc, duplicates: [...acc.duplicates, domain] };
      const { lead, warnings } = readRow(row, domain, suppressed);
      return { ...acc, seen: new Set([...acc.seen, domain]), toCreate: [...acc.toCreate, lead], warnings: [...acc.warnings, ...warnings] };
    }, initial);

    const created = sorted.toCreate.length > 0 ? await growthRepo.createLeads(adminId, source, sorted.toCreate) : [];
    const createdDomains = new Set(created.map(lead => lead.domain));
    // Added by another import between our check and the insert
    const raced = sorted.toCreate.map(lead => lead.domain).filter(domain => !createdDomains.has(domain));

    return {
      created: created.length,
      duplicates: [...sorted.duplicates, ...raced],
      suppressed: sorted.suppressedDomains,
      invalid,
      warnings: sorted.warnings,
    };
  }

  static async detail(id: string) {
    const lead = await growthRepo.findLead(id);
    return lead ? { ok: true as const, lead } : fail('NOT_FOUND');
  }

  static async update(adminId: number, id: string, changes: LeadUpdate): Promise<typeof OK | Fail<'NOT_FOUND' | 'LOCKED' | 'INVALID_STAGE'>> {
    const lead = await growthRepo.findLead(id);
    if (!lead) return fail('NOT_FOUND');
    if (lead.stage === 'DO_NOT_CONTACT') return fail('LOCKED');
    if (changes.stage && changes.stage !== lead.stage && !canMoveToStage(lead.stage, changes.stage)) return fail('INVALID_STAGE');

    return (await growthRepo.updateLead(adminId, lead, changes)) ? OK : fail('LOCKED');
  }

  static async addNote(adminId: number, id: string, text: string): Promise<typeof OK | Fail<'NOT_FOUND'>> {
    const lead = await growthRepo.findLead(id);
    if (!lead) return fail('NOT_FOUND');
    await growthRepo.addNote(adminId, id, text);
    return OK;
  }

  static async addContact(
    adminId: number,
    id: string,
    input: { email: string; sourceUrl?: string }
  ): Promise<typeof OK | Fail<'NOT_FOUND' | 'LOCKED' | 'INVALID_EMAIL' | 'SUPPRESSED' | 'DUPLICATE'>> {
    const lead = await growthRepo.findLead(id);
    if (!lead) return fail('NOT_FOUND');
    if (lead.stage === 'DO_NOT_CONTACT') return fail('LOCKED');

    const email = normalizeEmail(input.email);
    if (!email) return fail('INVALID_EMAIL');
    if ((await growthRepo.findSuppressed([email])).has(email)) return fail('SUPPRESSED');

    const added = await growthRepo.addContact(adminId, id, { email, kind: contactKindOf(email), sourceUrl: input.sourceUrl ?? null });
    return added ? OK : fail('DUPLICATE');
  }

  /** Stops all contact with a lead for good: its domain and addresses go on the do-not-contact list. */
  static async doNotContact(adminId: number, id: string, reason: string): Promise<typeof OK | Fail<'NOT_FOUND' | 'ALREADY'>> {
    const lead = await growthRepo.findLead(id);
    if (!lead) return fail('NOT_FOUND');
    if (lead.stage === 'DO_NOT_CONTACT') return fail('ALREADY');

    await growthRepo.markDoNotContact(adminId, lead, reason);
    return OK;
  }

  static listSuppressions(query: SuppressionsQuery) {
    return growthRepo.listSuppressions(query);
  }

  /** Adds an email address or a website to the do-not-contact list; any lead it matches is stopped. */
  static async addSuppression(adminId: number, value: string, reason: string) {
    const email = value.includes('@') ? normalizeEmail(value) : null;
    const domain = value.includes('@') ? null : normalizeDomain(value);
    const entry = email ? { kind: 'EMAIL' as const, value: email } : domain ? { kind: 'DOMAIN' as const, value: domain } : null;
    if (!entry) return fail('INVALID');

    const added = await growthRepo.addSuppression(adminId, { ...entry, reason });
    return added ? { ok: true as const, ...entry, stoppedLeads: added.stoppedLeads } : fail('EXISTS');
  }
}
