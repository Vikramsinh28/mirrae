import { prisma } from '@/lib/prisma';
import type { LeadEventType, OutreachStatus, Prisma } from '@/lib/prisma/generated/client';
import { DEFAULT_DAILY_CAP } from '@/lib/growth/outreach-rules';

/**
 * Data access for outreach email (G2a). Every change writes its lead timeline event in the same transaction, and every
 * status move is a guarded updateMany, so two ticks or two admins can never move one message twice.
 */

type Tx = Prisma.TransactionClient;

const SETTINGS_ID = 1;
const DAY_MS = 86_400_000;
const RECENT_SENDS = 50;
const OUTBOX_PAGE = 100;
// A lead has at most one first email that is live (being written, waiting, being sent or sent)
const LIVE_STATUSES: OutreachStatus[] = ['DRAFT', 'APPROVED', 'SENDING', 'SENT'];

const event = (tx: Tx, leadId: string, adminId: number | null, type: LeadEventType, data: Prisma.InputJsonValue) =>
  tx.leadEvent.create({ data: { leadId, adminId, type, data } });

export const findLeadForDraft = (id: string) =>
  prisma.lead.findUnique({
    where: { id },
    select: {
      id: true,
      domain: true,
      name: true,
      country: true,
      category: true,
      stage: true,
      companyStatus: true,
      contacts: { orderBy: { createdAt: 'asc' }, select: { id: true, email: true, kind: true, bouncedAt: true } },
      research: { orderBy: { createdAt: 'desc' }, take: 1, select: { status: true, facts: true, summary: true } },
    },
  });

export interface NewDraft {
  leadId: string;
  contactId: string;
  subject: string;
  body: string;
}

export const hasLiveFirstEmail = async (leadId: string) =>
  (await prisma.outreachMessage.count({ where: { leadId, direction: 'OUT', step: 1, status: { in: LIVE_STATUSES } } })) > 0;

/** Stores a first-email draft, or returns null when the lead already has a live one. */
export function createDraft(adminId: number, draft: NewDraft) {
  return prisma.$transaction(async tx => {
    // Lock the lead row so two "Write email" clicks cannot both pass the check below
    await tx.$queryRaw`SELECT id FROM "Lead" WHERE id = ${draft.leadId}::uuid FOR UPDATE`;
    const live = await tx.outreachMessage.count({ where: { leadId: draft.leadId, direction: 'OUT', step: 1, status: { in: LIVE_STATUSES } } });
    if (live > 0) return null;
    const message = await tx.outreachMessage.create({
      data: { ...draft, direction: 'OUT', step: 1, status: 'DRAFT', createdById: adminId },
      select: { id: true },
    });
    await event(tx, draft.leadId, adminId, 'EMAIL_DRAFTED', { messageId: message.id });
    return message;
  });
}

const outboxSelect = {
  id: true,
  step: true,
  subject: true,
  body: true,
  status: true,
  error: true,
  approvedAt: true,
  sentAt: true,
  createdAt: true,
  contact: { select: { email: true } },
  lead: { select: { id: true, domain: true, name: true, stage: true, score: true, research: { orderBy: { createdAt: 'desc' }, take: 1, select: { summary: true } } } },
} satisfies Prisma.OutreachMessageSelect;

export const listOutbox = (statuses: OutreachStatus[]) =>
  prisma.outreachMessage.findMany({
    where: { direction: 'OUT', status: { in: statuses } },
    orderBy: [{ createdAt: 'desc' }],
    take: OUTBOX_PAGE,
    select: outboxSelect,
  });

export const leadMessages = (leadId: string) =>
  prisma.outreachMessage.findMany({ where: { leadId }, orderBy: { createdAt: 'desc' }, select: outboxSelect });

export const findMessage = (id: string) => prisma.outreachMessage.findUnique({ where: { id }, select: { id: true, leadId: true, status: true } });

/** Moves a message from one of `from` to `to` and logs it; false when it was not in an allowed status any more. */
export function moveMessage(
  adminId: number,
  message: { id: string; leadId: string },
  from: OutreachStatus[],
  to: OutreachStatus,
  eventType: LeadEventType,
  extra: Prisma.OutreachMessageUpdateManyMutationInput = {}
) {
  return prisma.$transaction(async tx => {
    const moved = await tx.outreachMessage.updateMany({ where: { id: message.id, status: { in: from } }, data: { ...extra, status: to } });
    if (moved.count !== 1) return false;
    await event(tx, message.leadId, adminId, eventType, { messageId: message.id });
    return true;
  });
}

/** Edits a draft's text; only a DRAFT can be edited (an approved email is changed by skipping it and writing again). */
export async function editDraft(id: string, text: { subject: string; body: string }) {
  const edited = await prisma.outreachMessage.updateMany({ where: { id, status: 'DRAFT' }, data: text });
  return edited.count === 1;
}

export async function getSettings() {
  return prisma.outreachSettings.upsert({ where: { id: SETTINGS_ID }, update: {}, create: { id: SETTINGS_ID, dailyCap: DEFAULT_DAILY_CAP } });
}

export const updateSettings = (changes: { paused?: boolean; pauseNote?: string | null; dailyCap?: number }) =>
  prisma.outreachSettings.upsert({ where: { id: SETTINGS_ID }, update: changes, create: { id: SETTINGS_ID, dailyCap: DEFAULT_DAILY_CAP, ...changes } });

/** Emails sent (or refused for good) in the last 24 hours: the daily cap is a rolling day, so it cannot be doubled at midnight. */
export const sentInLastDay = (now: Date) =>
  prisma.outreachMessage.count({ where: { direction: 'OUT', status: { in: ['SENT', 'BOUNCED', 'SENDING'] }, updatedAt: { gte: new Date(now.getTime() - DAY_MS) } } });

export async function bounceStats(now: Date) {
  const [bouncesToday, recent] = await Promise.all([
    prisma.outreachMessage.count({ where: { direction: 'OUT', status: 'BOUNCED', updatedAt: { gte: new Date(now.getTime() - DAY_MS) } } }),
    prisma.outreachMessage.findMany({
      where: { direction: 'OUT', status: { in: ['SENT', 'BOUNCED'] } },
      orderBy: { updatedAt: 'desc' },
      take: RECENT_SENDS,
      select: { status: true },
    }),
  ]);
  return { bouncesToday, recentSent: recent.length, recentBounced: recent.filter(row => row.status === 'BOUNCED').length };
}

/** Claims the oldest approved email for sending (APPROVED -> SENDING). Only one caller can win a given message. */
export async function claimNextApproved() {
  const next = await prisma.outreachMessage.findFirst({ where: { direction: 'OUT', status: 'APPROVED' }, orderBy: { approvedAt: 'asc' }, select: { id: true } });
  if (!next) return null;
  const claimed = await prisma.outreachMessage.updateMany({ where: { id: next.id, status: 'APPROVED' }, data: { status: 'SENDING' } });
  if (claimed.count !== 1) return null;
  return prisma.outreachMessage.findUniqueOrThrow({
    where: { id: next.id },
    select: {
      id: true,
      leadId: true,
      step: true,
      subject: true,
      body: true,
      approvedById: true,
      contact: { select: { id: true, email: true, kind: true, bouncedAt: true } },
      lead: { select: { id: true, domain: true, stage: true, country: true, companyStatus: true } },
    },
  });
}

export function markSent(message: { id: string; leadId: string; approvedById: number | null }, messageId: string, now: Date) {
  return prisma.$transaction(async tx => {
    await tx.outreachMessage.update({ where: { id: message.id }, data: { status: 'SENT', messageId, sentAt: now, error: null } });
    await event(tx, message.leadId, message.approvedById, 'EMAIL_SENT', { messageId: message.id });
    const before = await tx.lead.findUnique({ where: { id: message.leadId }, select: { stage: true } });
    const moved = await tx.lead.updateMany({ where: { id: message.leadId, stage: { in: ['QUALIFIED', 'DEMO_READY'] } }, data: { stage: 'CONTACTED', stageChangedAt: now } });
    if (moved.count === 1) await event(tx, message.leadId, message.approvedById, 'STAGE_CHANGED', { from: before?.stage ?? null, to: 'CONTACTED' });
  });
}

/**
 * A send that did not go out. `permanent` (the receiving server said no for good) marks the address bounced, so it is
 * never used again, and counts towards the automatic pause; otherwise the email waits as FAILED for a manual retry.
 */
export function markNotSent(message: { id: string; leadId: string; approvedById: number | null; contactId: string | null }, outcome: { status: 'FAILED' | 'BOUNCED' | 'SKIPPED'; error: string }, now: Date) {
  return prisma.$transaction(async tx => {
    await tx.outreachMessage.update({ where: { id: message.id }, data: { status: outcome.status, error: outcome.error.slice(0, 300) } });
    if (outcome.status === 'BOUNCED' && message.contactId) await tx.leadContact.update({ where: { id: message.contactId }, data: { bouncedAt: now } });
    const type: LeadEventType = outcome.status === 'SKIPPED' ? 'EMAIL_SKIPPED' : 'EMAIL_FAILED';
    await event(tx, message.leadId, message.approvedById, type, { messageId: message.id, status: outcome.status, error: outcome.error.slice(0, 300) });
  });
}
