import { contactKindOf } from '@/lib/growth/leads';
import { scoreLead } from '@/lib/growth/score';
import { lookUpCompany, type CompanyLookup } from '@/services/external/growth/companies-house';
import { summariseResearch } from '@/services/external/growth/research-summary';
import { scanStore } from '@/services/external/growth/store-scan';
import * as growthRepo from '@/services/repositories/growth';

/**
 * G1: researches leads one at a time in the background (one Cloud Run instance, so one in-process queue), from their
 * public website, Companies House (UK) and a Gemini summary of those facts.
 */

export const MAX_RESEARCH_BATCH = 20;

type Fail<R extends string> = { ok: false; reason: R };

export type ResearchOutcome = { ok: true; status: 'OK' | 'BLOCKED' | 'FAILED'; score: number | null } | Fail<'NOT_FOUND' | 'LOCKED' | 'TOO_SOON'>;

const companyCheckFor = (lead: { country: string | null; companyNumber: string | null }) => lead.country === 'GB' || !!lead.companyNumber;

/** Researches one lead now and stores the result. */
export async function researchLead(adminId: number | null, leadId: string, now = new Date()): Promise<ResearchOutcome> {
  const lead = await growthRepo.findLeadForResearch(leadId);
  if (!lead) return { ok: false, reason: 'NOT_FOUND' };
  if (lead.stage === 'DO_NOT_CONTACT') return { ok: false, reason: 'LOCKED' };
  if ((await growthRepo.researchableLeadIds([lead.id], now)).length === 0) return { ok: false, reason: 'TOO_SOON' };

  const [scan, company] = await Promise.all([
    scanStore(lead.domain),
    companyCheckFor(lead) ? lookUpCompany({ number: lead.companyNumber, name: lead.name }) : Promise.resolve<CompanyLookup | null>(null),
  ]);

  const known = new Set(lead.contacts.map(contact => contact.email));
  const found = scan.emails.filter(item => !known.has(item.email));
  const suppressed = await growthRepo.findSuppressed(found.map(item => item.email));
  const contacts = found.filter(item => !suppressed.has(item.email)).map(item => ({ ...item, kind: contactKindOf(item.email) }));
  const allEmails = [...known, ...contacts.map(contact => contact.email)];

  const companyFacts = company?.found ? company.company : null;
  const learnedNothing = scan.status === 'FAILED' && scan.title === null;
  const scored = learnedNothing
    ? null
    : scoreLead({
        isShopify: scan.isShopify,
        hasAnyEmail: allEmails.length > 0,
        hasBusinessEmail: allEmails.some(email => contactKindOf(email) === 'BUSINESS'),
        catalogue: scan.catalogue,
        company: companyFacts ? { status: companyFacts.status, type: companyFacts.type } : null,
        country: lead.country,
      });

  const facts = {
    title: scan.title,
    isShopify: scan.isShopify,
    catalogue: scan.catalogue,
    emailsFound: scan.emails.map(item => item.email),
    company: companyFacts,
    companyLookup: company ? (company.found ? 'FOUND' : company.reason) : 'SKIPPED',
    stopReason: scan.stopReason,
  };
  const summary = learnedNothing
    ? null
    : await summariseResearch({
        domain: lead.domain,
        name: lead.name,
        country: lead.country,
        ...facts,
        // Without this the model reports the page size as the size of the whole catalogue
        catalogueNote: scan.catalogue ? `Counts cover only the first ${scan.catalogue.productCount} products the store lists, not the whole catalogue.` : null,
        score: scored?.score ?? null,
      });

  await growthRepo.saveResearch(adminId, lead, {
    status: scan.status,
    facts,
    summary: summary ? `${summary.summary}\n\nFit: ${summary.fitNotes}` : null,
    score: scored?.score ?? null,
    breakdown: scored?.breakdown ?? [],
    sourceUrls: scan.sourceUrls,
    companyStatus: companyFacts?.status ?? null,
    detectedShopify: scan.isShopify === true,
    contacts,
  });
  return { ok: true, status: scan.status, score: scored?.score ?? null };
}

// ---- The queue (module state: one per server process) ----

const pending: { adminId: number; leadId: string }[] = [];
let current: string | null = null;
let draining = false;

/** Adds leads to the queue; returns the ones accepted (researchable and not already queued). */
export async function enqueueResearch(adminId: number, input: { leadIds: string[] } | { next: number }, now = new Date()) {
  const candidates = 'next' in input ? await growthRepo.nextLeadsToResearch(Math.min(input.next, MAX_RESEARCH_BATCH)) : input.leadIds.slice(0, MAX_RESEARCH_BATCH);
  const queued = new Set([...pending.map(item => item.leadId), ...(current ? [current] : [])]);
  const fresh = candidates.filter(id => !queued.has(id));
  const accepted = await growthRepo.researchableLeadIds(fresh, now);
  pending.push(...accepted.map(leadId => ({ adminId, leadId })));
  return { accepted: accepted.length, skipped: candidates.length - accepted.length };
}

/** Works through the queue one lead at a time. Safe to call often: a second call while draining returns at once. */
export async function drainResearchQueue(): Promise<void> {
  if (draining) return;
  draining = true;
  try {
    for (let item = pending.shift(); item; item = pending.shift()) {
      current = item.leadId;
      try {
        await researchLead(item.adminId, item.leadId);
      } catch (error) {
        console.error('Lead research failed:', item.leadId, error instanceof Error ? error.message : error);
      }
    }
  } finally {
    current = null;
    draining = false;
  }
}

export const researchQueueStatus = () => ({ queued: pending.length, current });

/** Test helper: empties the queue. */
export function resetResearchQueue() {
  pending.length = 0;
  current = null;
  draining = false;
}
