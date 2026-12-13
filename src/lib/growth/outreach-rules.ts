import type { LeadStage } from './stages';

/** Who may be emailed and when. Pure, so the legal and safety rules are readable in one place. */

export const EMAILABLE_STAGES: readonly LeadStage[] = ['QUALIFIED', 'DEMO_READY'];
// UK first: PECR allows business email to companies and LLPs (never sole traders). Other countries need their own check.
export const EMAILABLE_COUNTRIES = new Set(['GB']);
export const DEFAULT_DAILY_CAP = 10;
export const MAX_DAILY_CAP = 50;
export const MAX_SUBJECT = 150;
export const MAX_BODY = 3000;

const SEND_DAYS = new Set(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']);
const SEND_FROM_HOUR = 9;
const SEND_UNTIL_HOUR = 17;
const BOUNCES_PER_DAY_LIMIT = 3;
const BOUNCE_RATE_LIMIT = 0.02;
const MIN_SENDS_FOR_RATE = 20;

export type EligibilityProblem = 'STAGE' | 'COUNTRY' | 'COMPANY' | 'NO_CONTACT' | 'SUPPRESSED';

export interface ContactChoice {
  id: string;
  email: string;
  kind: 'BUSINESS' | 'PERSONAL';
  bouncedAt: Date | string | null;
}

/** A business role address (info@, hello@) that never bounced. A named person is never cold-emailed. */
export const pickContact = <T extends ContactChoice>(contacts: T[]): T | null => contacts.find(contact => contact.kind === 'BUSINESS' && !contact.bouncedAt) ?? null;

export function eligibilityProblem(
  lead: { stage: LeadStage; country: string | null; companyStatus: string | null },
  contact: ContactChoice | null,
  suppressed: boolean
): EligibilityProblem | null {
  if (!EMAILABLE_STAGES.includes(lead.stage)) return 'STAGE';
  if (!lead.country || !EMAILABLE_COUNTRIES.has(lead.country)) return 'COUNTRY';
  if (lead.country === 'GB' && lead.companyStatus !== 'active') return 'COMPANY';
  if (!contact) return 'NO_CONTACT';
  if (suppressed) return 'SUPPRESSED';
  return null;
}

const LONDON = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'short', hour: '2-digit', hour12: false });

/** Monday to Friday, 09:00 to 17:00 UK time (summer time included). */
export function isSendingWindow(now: Date): boolean {
  const parts = Object.fromEntries(LONDON.formatToParts(now).map(part => [part.type, part.value]));
  const hour = Number(parts.hour) % 24;
  return SEND_DAYS.has(parts.weekday) && hour >= SEND_FROM_HOUR && hour < SEND_UNTIL_HOUR;
}

/** Why sending must stop on its own, or null. Bounces are the first sign a list or the mailbox is in trouble. */
export function autoPauseReason(stats: { bouncesToday: number; recentSent: number; recentBounced: number }): string | null {
  if (stats.bouncesToday >= BOUNCES_PER_DAY_LIMIT) return `Paused automatically: ${stats.bouncesToday} bounces today`;
  if (stats.recentSent >= MIN_SENDS_FOR_RATE && stats.recentBounced / stats.recentSent > BOUNCE_RATE_LIMIT) {
    return `Paused automatically: ${Math.round((stats.recentBounced / stats.recentSent) * 100)}% of the last ${stats.recentSent} emails bounced`;
  }
  return null;
}

/** The fixed footer. It is never written by the AI and cannot be edited away in a draft. */
export const buildFooter = (senderName: string) =>
  `${senderName}, Mirrae (virtual try-on for fashion stores) · https://mirrae.org\nNot interested? Reply "stop" and we will not write again.`;

export const withFooter = (body: string, footer: string) => `${body.trimEnd()}\n\n--\n${footer}`;
