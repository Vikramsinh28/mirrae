/** The outreach pipeline's stages, in the order a lead normally moves through them. */

export const LEAD_STAGES = [
  'NEW',
  'RESEARCHED',
  'QUALIFIED',
  'DEMO_READY',
  'CONTACTED',
  'REPLIED',
  'INTERESTED',
  'INSTALLED',
  'PAYING',
  'LOST',
  'DO_NOT_CONTACT',
] as const;

export type LeadStage = (typeof LEAD_STAGES)[number];

export const LEAD_STAGE_LABELS: Record<LeadStage, string> = {
  NEW: 'New',
  RESEARCHED: 'Researched',
  QUALIFIED: 'Qualified',
  DEMO_READY: 'Demo ready',
  CONTACTED: 'Contacted',
  REPLIED: 'Replied',
  INTERESTED: 'Interested',
  INSTALLED: 'Installed',
  PAYING: 'Paying',
  LOST: 'Lost',
  DO_NOT_CONTACT: 'Do not contact',
};

/**
 * Stages are moved by hand in G0, so any ordinary move is allowed. Do-not-contact is different: it is only set by its
 * own action (which records a reason and adds the lead to the suppression list) and it is final.
 */
export function canMoveToStage(from: LeadStage, to: LeadStage): boolean {
  if (from === to) return false;
  return from !== 'DO_NOT_CONTACT' && to !== 'DO_NOT_CONTACT';
}
