import { prisma } from '@/lib/prisma';
import type { LeadContactKind, LeadEventType, LeadPlatform, LeadStage, Prisma, SuppressionKind } from '@/lib/prisma/generated/client';
import type { GrowthLeadsQuery, SuppressionsQuery } from '@/validations/growth';

/** Data access for the admin growth pipeline. Every change to a lead writes its timeline event in the same transaction. */

const TIMELINE_SIZE = 200;

type Tx = Prisma.TransactionClient;

export interface NewLead {
  domain: string;
  name: string | null;
  country: string | null;
  category: string | null;
  companyNumber: string | null;
  platform: LeadPlatform;
  contact: { email: string; kind: LeadContactKind } | null;
}

const event = (tx: Tx, leadId: string, adminId: number, type: LeadEventType, data: Prisma.InputJsonValue) =>
  tx.leadEvent.create({ data: { leadId, adminId, type, data } });

export async function listLeads(query: GrowthLeadsQuery) {
  const where: Prisma.LeadWhereInput = {
    ...(query.stage ? { stage: query.stage } : {}),
    ...(query.country ? { country: query.country } : {}),
    ...(query.search
      ? {
          OR: [
            { domain: { contains: query.search, mode: 'insensitive' } },
            { name: { contains: query.search, mode: 'insensitive' } },
            { contacts: { some: { email: { contains: query.search, mode: 'insensitive' } } } },
          ],
        }
      : {}),
  };
  // Counts per stage ignore the stage filter, so the stage tabs always show every stage's size
  const countWhere: Prisma.LeadWhereInput = { ...where, stage: undefined };

  const [total, leads, byStage] = await Promise.all([
    prisma.lead.count({ where }),
    prisma.lead.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      take: query.limit,
      skip: query.offset,
      select: {
        id: true,
        domain: true,
        name: true,
        country: true,
        category: true,
        platform: true,
        stage: true,
        source: true,
        score: true,
        updatedAt: true,
        _count: { select: { contacts: true } },
      },
    }),
    prisma.lead.groupBy({ by: ['stage'], where: countWhere, _count: { _all: true } }),
  ]);

  return {
    total,
    leads: leads.map(({ _count, ...lead }) => ({ ...lead, contactCount: _count.contacts })),
    stageCounts: Object.fromEntries(byStage.map(row => [row.stage, row._count._all])) as Partial<Record<LeadStage, number>>,
  };
}

export const findLead = (id: string) =>
  prisma.lead.findUnique({
    where: { id },
    include: {
      contacts: { orderBy: { createdAt: 'asc' } },
      events: {
        orderBy: { createdAt: 'desc' },
        take: TIMELINE_SIZE,
        select: { id: true, type: true, data: true, createdAt: true, admin: { select: { email: true } } },
      },
      research: { orderBy: { createdAt: 'desc' }, take: 1 },
    },
  });

/** Which of these values (emails or domains) are on the do-not-contact list. */
export async function findSuppressed(values: string[]): Promise<Set<string>> {
  if (values.length === 0) return new Set();
  const rows = await prisma.suppression.findMany({ where: { value: { in: values } }, select: { value: true } });
  return new Set(rows.map(row => row.value));
}

export async function findExistingDomains(domains: string[]): Promise<Set<string>> {
  if (domains.length === 0) return new Set();
  const rows = await prisma.lead.findMany({ where: { domain: { in: domains } }, select: { domain: true } });
  return new Set(rows.map(row => row.domain));
}

/**
 * Creates the leads, their first contacts and CREATED events together. A domain that another import added a moment
 * ago is skipped (skipDuplicates), so the returned list holds only the leads this call really created.
 */
export function createLeads(adminId: number, source: string, leads: NewLead[]) {
  return prisma.$transaction(async tx => {
    const created = await tx.lead.createManyAndReturn({
      data: leads.map(({ contact: _contact, ...lead }) => ({ ...lead, source })),
      skipDuplicates: true,
      select: { id: true, domain: true },
    });
    const byDomain = new Map(leads.map(lead => [lead.domain, lead]));
    const contacts = created.flatMap(({ id, domain }) => {
      const contact = byDomain.get(domain)?.contact;
      return contact ? [{ leadId: id, ...contact }] : [];
    });

    if (contacts.length > 0) await tx.leadContact.createMany({ data: contacts, skipDuplicates: true });
    await tx.leadEvent.createMany({ data: created.map(({ id }) => ({ leadId: id, adminId, type: 'CREATED' as const, data: { source } })) });
    return created;
  });
}

export interface LeadDetails {
  name: string | null;
  country: string | null;
  category: string | null;
  companyNumber: string | null;
  platform: LeadPlatform;
}

export type LeadChanges = Partial<LeadDetails> & { stage?: LeadStage };

/**
 * Applies the changes unless the lead has become do-not-contact in the meantime (that stage is final), and records
 * them on the timeline. Returns false when nothing was changed for that reason.
 */
export function updateLead(adminId: number, lead: LeadDetails & { id: string; stage: LeadStage }, changes: LeadChanges) {
  return prisma.$transaction(async tx => {
    const { stage, ...details } = changes;
    const stageChanged = stage !== undefined && stage !== lead.stage;
    const updated = await tx.lead.updateMany({
      where: { id: lead.id, stage: { not: 'DO_NOT_CONTACT' } },
      data: { ...details, ...(stageChanged ? { stage, stageChangedAt: new Date() } : {}) },
    });
    if (updated.count === 0) return false;

    if (stageChanged) await event(tx, lead.id, adminId, 'STAGE_CHANGED', { from: lead.stage, to: stage });
    const changedFields = (Object.keys(details) as (keyof LeadDetails)[]).filter(field => details[field] !== lead[field]);
    if (changedFields.length > 0) {
      await event(tx, lead.id, adminId, 'DETAILS_CHANGED', {
        changes: Object.fromEntries(changedFields.map(field => [field, { from: lead[field], to: details[field] ?? null }])),
      });
    }
    return true;
  });
}

export function addNote(adminId: number, leadId: string, text: string) {
  return prisma.$transaction(async tx => {
    await tx.lead.update({ where: { id: leadId }, data: { updatedAt: new Date() } });
    return event(tx, leadId, adminId, 'NOTE', { text });
  });
}

/** Adds a contact; false if the lead already has that address. */
export function addContact(adminId: number, leadId: string, contact: { email: string; kind: LeadContactKind; sourceUrl: string | null }) {
  return prisma.$transaction(async tx => {
    const added = await tx.leadContact.createMany({ data: [{ leadId, ...contact }], skipDuplicates: true });
    if (added.count === 0) return false;
    await tx.lead.update({ where: { id: leadId }, data: { updatedAt: new Date() } });
    await event(tx, leadId, adminId, 'CONTACT_ADDED', { email: contact.email, kind: contact.kind });
    return true;
  });
}

/** Moves the leads to do-not-contact (final) and records why. Used by both the lead action and the suppression list. */
async function stopLeads(tx: Tx, adminId: number, where: Prisma.LeadWhereInput, data: Prisma.InputJsonValue) {
  const leads = await tx.lead.findMany({ where: { AND: [where, { stage: { not: 'DO_NOT_CONTACT' } }] }, select: { id: true, stage: true } });
  if (leads.length === 0) return 0;
  await tx.lead.updateMany({ where: { id: { in: leads.map(lead => lead.id) } }, data: { stage: 'DO_NOT_CONTACT', stageChangedAt: new Date() } });
  await tx.leadEvent.createMany({ data: leads.map(lead => ({ leadId: lead.id, adminId, type: 'DO_NOT_CONTACT' as const, data: { ...(data as object), from: lead.stage } })) });
  return leads.length;
}

/** Do-not-contact for one lead: its domain and every address it has go on the suppression list, in one transaction. */
export function markDoNotContact(adminId: number, lead: { id: string; domain: string; contacts: { email: string }[] }, reason: string) {
  return prisma.$transaction(async tx => {
    await tx.suppression.createMany({
      data: [
        { kind: 'DOMAIN' as const, value: lead.domain, reason, addedById: adminId },
        ...lead.contacts.map(contact => ({ kind: 'EMAIL' as const, value: contact.email, reason, addedById: adminId })),
      ],
      skipDuplicates: true,
    });
    return stopLeads(tx, adminId, { id: lead.id }, { reason });
  });
}

/**
 * Adds an email or domain to the do-not-contact list and stops every lead it matches (the lead with that domain, or
 * any lead that has that address). Returns null when the value was already on the list.
 */
export function addSuppression(adminId: number, entry: { kind: SuppressionKind; value: string; reason: string }) {
  return prisma.$transaction(async tx => {
    const added = await tx.suppression.createMany({ data: [{ ...entry, addedById: adminId }], skipDuplicates: true });
    if (added.count === 0) return null;
    const match: Prisma.LeadWhereInput = entry.kind === 'DOMAIN' ? { domain: entry.value } : { contacts: { some: { email: entry.value } } };
    return { stoppedLeads: await stopLeads(tx, adminId, match, { reason: entry.reason, suppressed: entry.value }) };
  });
}

export async function listSuppressions(query: SuppressionsQuery) {
  const where: Prisma.SuppressionWhereInput = query.search ? { value: { contains: query.search.toLowerCase() } } : {};
  const [total, entries] = await Promise.all([
    prisma.suppression.count({ where }),
    prisma.suppression.findMany({ where, orderBy: { createdAt: 'desc' }, take: query.limit, skip: query.offset }),
  ]);
  return { total, entries };
}

// ---- G1: research ----

export const RESEARCH_COOLDOWN_DAYS = 7;

export const findLeadForResearch = (id: string) =>
  prisma.lead.findUnique({
    where: { id },
    select: { id: true, domain: true, name: true, country: true, companyNumber: true, platform: true, stage: true, researchedAt: true, contacts: { select: { email: true } } },
  });

/** Leads that may be researched now (exist, not do-not-contact, not researched within the cooldown), in the order given. */
export async function researchableLeadIds(ids: string[], now: Date): Promise<string[]> {
  if (ids.length === 0) return [];
  const since = new Date(now.getTime() - RESEARCH_COOLDOWN_DAYS * 86_400_000);
  const rows = await prisma.lead.findMany({
    where: { id: { in: ids }, stage: { not: 'DO_NOT_CONTACT' }, OR: [{ researchedAt: null }, { researchedAt: { lt: since } }] },
    select: { id: true },
  });
  const ok = new Set(rows.map(row => row.id));
  return ids.filter(id => ok.has(id));
}

/** The oldest NEW leads never researched. */
export const nextLeadsToResearch = async (limit: number) =>
  (await prisma.lead.findMany({ where: { stage: 'NEW', researchedAt: null }, orderBy: { createdAt: 'asc' }, take: limit, select: { id: true } })).map(row => row.id);

export interface ResearchRecord {
  status: 'OK' | 'BLOCKED' | 'FAILED';
  facts: object; // plain data from the research (no class instances, no undefined inside arrays)
  summary: string | null;
  score: number | null;
  breakdown: object[];
  sourceUrls: string[];
  companyStatus: string | null;
  detectedShopify: boolean;
  contacts: { email: string; kind: LeadContactKind; sourceUrl: string }[];
}

/**
 * Stores one research run and applies it to the lead in one transaction: score, company status, time, new contacts,
 * Shopify when detected, and NEW -> RESEARCHED after a good run. A lead stopped meanwhile keeps its stage.
 */
export function saveResearch(adminId: number | null, lead: { id: string; stage: LeadStage; platform: LeadPlatform }, record: ResearchRecord) {
  return prisma.$transaction(async tx => {
    const now = new Date();
    await tx.leadResearch.create({
      data: {
        leadId: lead.id,
        adminId,
        status: record.status,
        facts: record.facts as Prisma.InputJsonValue,
        summary: record.summary,
        score: record.score,
        breakdown: record.breakdown as Prisma.InputJsonValue,
        sourceUrls: record.sourceUrls,
      },
    });
    const promote = record.status === 'OK' && lead.stage === 'NEW';
    await tx.lead.update({
      where: { id: lead.id },
      data: {
        researchedAt: now,
        ...(record.score !== null ? { score: record.score } : {}),
        ...(record.companyStatus ? { companyStatus: record.companyStatus } : {}),
        ...(record.detectedShopify && lead.platform === 'UNKNOWN' ? { platform: 'SHOPIFY' } : {}),
      },
    });
    const promoted = promote
      ? (await tx.lead.updateMany({ where: { id: lead.id, stage: 'NEW' }, data: { stage: 'RESEARCHED', stageChangedAt: now } })).count === 1
      : false;
    if (record.contacts.length > 0) {
      await tx.leadContact.createMany({ data: record.contacts.map(contact => ({ leadId: lead.id, ...contact })), skipDuplicates: true });
    }
    await tx.leadEvent.create({ data: { leadId: lead.id, adminId, type: 'RESEARCHED', data: { status: record.status, score: record.score, contactsFound: record.contacts.length } } });
    if (promoted) await tx.leadEvent.create({ data: { leadId: lead.id, adminId, type: 'STAGE_CHANGED', data: { from: 'NEW', to: 'RESEARCHED' } } });
  });
}
