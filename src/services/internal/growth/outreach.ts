import {
  autoPauseReason,
  buildFooter,
  eligibilityProblem,
  isSendingWindow,
  pickContact,
  withFooter,
  type EligibilityProblem,
} from '@/lib/growth/outreach-rules';
import { draftFirstEmail } from '@/services/external/growth/outreach-draft';
import { newMessageId, outreachMailConfig, sendOutreachMail } from '@/services/external/growth/outreach-mail';
import * as growthRepo from '@/services/repositories/growth';
import * as outreachRepo from '@/services/repositories/growth/outreach';

/**
 * G2a: write a first email for a lead, let an admin edit and approve it, and send approved emails one at a time from
 * a scheduled tick, inside UK office hours, under a daily cap, with automatic pause on bounces. Nothing is ever sent
 * that an admin did not approve, and every rule is checked again right before sending.
 */

type Fail<R extends string> = { ok: false; reason: R };

export const senderName = () => process.env.OUTREACH_SENDER_NAME || 'Vikram';
export const outreachFooter = () => buildFooter(senderName());

export type DraftOutcome = { ok: true; messageId: string } | Fail<'NOT_FOUND' | 'NOT_RESEARCHED' | 'ALREADY_DRAFTED' | 'DRAFT_FAILED' | EligibilityProblem>;

export async function draftForLead(adminId: number, leadId: string): Promise<DraftOutcome> {
  const lead = await outreachRepo.findLeadForDraft(leadId);
  if (!lead) return { ok: false, reason: 'NOT_FOUND' };

  const contact = pickContact(lead.contacts);
  const suppressed = contact ? (await growthRepo.findSuppressed([contact.email, lead.domain])).size > 0 : false;
  const problem = eligibilityProblem(lead, contact, suppressed);
  if (problem) return { ok: false, reason: problem };
  if (!contact) return { ok: false, reason: 'NO_CONTACT' };

  const research = lead.research[0];
  if (!research || research.status !== 'OK') return { ok: false, reason: 'NOT_RESEARCHED' };
  // Checked before the AI call so a second click costs nothing; createDraft checks again under a row lock
  if (await outreachRepo.hasLiveFirstEmail(lead.id)) return { ok: false, reason: 'ALREADY_DRAFTED' };

  const draft = await draftFirstEmail({ store: lead.name ?? lead.domain, website: lead.domain, country: lead.country, category: lead.category, research: research.facts, summary: research.summary });
  if (!draft) return { ok: false, reason: 'DRAFT_FAILED' };

  const created = await outreachRepo.createDraft(adminId, { leadId: lead.id, contactId: contact.id, subject: draft.subject, body: draft.body });
  return created ? { ok: true, messageId: created.id } : { ok: false, reason: 'ALREADY_DRAFTED' };
}

export type MessageAction = { action: 'edit'; subject: string; body: string } | { action: 'approve' } | { action: 'skip' } | { action: 'retry' };
export type MessageOutcome = { ok: true } | Fail<'NOT_FOUND' | 'WRONG_STATUS'>;

/** Edit / approve / skip / retry. Each only works from the statuses that make sense, checked in SQL. */
export async function actOnMessage(adminId: number, id: string, input: MessageAction, now = new Date()): Promise<MessageOutcome> {
  const message = await outreachRepo.findMessage(id);
  if (!message) return { ok: false, reason: 'NOT_FOUND' };

  let done: boolean;
  switch (input.action) {
    case 'edit':
      done = await outreachRepo.editDraft(id, { subject: input.subject, body: input.body });
      break;
    case 'approve':
      done = await outreachRepo.moveMessage(adminId, message, ['DRAFT'], 'APPROVED', 'EMAIL_APPROVED', { approvedAt: now, approvedById: adminId });
      break;
    case 'skip':
      done = await outreachRepo.moveMessage(adminId, message, ['DRAFT', 'APPROVED', 'FAILED'], 'SKIPPED', 'EMAIL_SKIPPED');
      break;
    case 'retry':
      done = await outreachRepo.moveMessage(adminId, message, ['FAILED'], 'APPROVED', 'EMAIL_APPROVED', { approvedAt: now, approvedById: adminId, error: null });
      break;
  }
  return done ? { ok: true } : { ok: false, reason: 'WRONG_STATUS' };
}

export async function outboxView(statuses: Parameters<typeof outreachRepo.listOutbox>[0], now = new Date()) {
  const [messages, settings, sentToday] = await Promise.all([outreachRepo.listOutbox(statuses), outreachRepo.getSettings(), outreachRepo.sentInLastDay(now)]);
  return {
    messages,
    settings: { paused: settings.paused, pauseNote: settings.pauseNote, dailyCap: settings.dailyCap },
    sentToday,
    mailboxReady: outreachMailConfig() !== null,
    sendingHoursNow: isSendingWindow(now),
    footer: outreachFooter(),
  };
}

export const updateOutreachSettings = (changes: { paused?: boolean; dailyCap?: number }) =>
  outreachRepo.updateSettings({ ...changes, ...(changes.paused === false ? { pauseNote: null } : changes.paused ? { pauseNote: 'Paused by an admin' } : {}) });

export type TickOutcome =
  | { sent: true; messageId: string }
  | { sent: false; reason: 'NOT_CONFIGURED' | 'PAUSED' | 'AUTO_PAUSED' | 'OUTSIDE_HOURS' | 'DAILY_CAP' | 'NOTHING_APPROVED' | 'SKIPPED' | 'FAILED' | 'BOUNCED' };

/** One scheduled tick: sends at most one approved email. */
export async function sendNextApproved(now = new Date()): Promise<TickOutcome> {
  const config = outreachMailConfig();
  if (!config) return { sent: false, reason: 'NOT_CONFIGURED' };

  const settings = await outreachRepo.getSettings();
  if (settings.paused) return { sent: false, reason: 'PAUSED' };

  const pauseReason = autoPauseReason(await outreachRepo.bounceStats(now));
  if (pauseReason) {
    await outreachRepo.updateSettings({ paused: true, pauseNote: pauseReason });
    console.warn(`Outreach: ${pauseReason}`);
    return { sent: false, reason: 'AUTO_PAUSED' };
  }
  if (!isSendingWindow(now)) return { sent: false, reason: 'OUTSIDE_HOURS' };
  if ((await outreachRepo.sentInLastDay(now)) >= settings.dailyCap) return { sent: false, reason: 'DAILY_CAP' };

  const message = await outreachRepo.claimNextApproved();
  if (!message) return { sent: false, reason: 'NOTHING_APPROVED' };
  const ref = { id: message.id, leadId: message.leadId, approvedById: message.approvedById, contactId: message.contact?.id ?? null };

  // Everything may have changed since approval: a stop request, a bounce, a new suppression
  const contact = message.contact && !message.contact.bouncedAt ? message.contact : null;
  const suppressed = contact ? (await growthRepo.findSuppressed([contact.email, message.lead.domain])).size > 0 : false;
  const problem = eligibilityProblem(message.lead, contact, suppressed);
  if (problem || !contact) {
    await outreachRepo.markNotSent(ref, { status: 'SKIPPED', error: `Not sent: ${problem ?? 'NO_CONTACT'}` }, now);
    return { sent: false, reason: 'SKIPPED' };
  }

  const messageId = newMessageId(config.fromEmail);
  const result = await sendOutreachMail(config, { to: contact.email, subject: message.subject, text: withFooter(message.body, outreachFooter()), messageId });
  if (result.ok) {
    await outreachRepo.markSent(ref, messageId, now);
    return { sent: true, messageId: message.id };
  }
  const status = result.permanent ? 'BOUNCED' : 'FAILED';
  await outreachRepo.markNotSent(ref, { status, error: result.error }, now);
  console.error(`Outreach send ${status.toLowerCase()} for message ${message.id}: ${result.error}`);
  return { sent: false, reason: status };
}
