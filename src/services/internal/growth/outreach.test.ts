import { draftFirstEmail } from '@/services/external/growth/outreach-draft';
import { sendOutreachMail } from '@/services/external/growth/outreach-mail';
import * as growthRepo from '@/services/repositories/growth';
import * as outreachRepo from '@/services/repositories/growth/outreach';

import { actOnMessage, draftForLead, sendNextApproved } from './outreach';

jest.mock('@/services/repositories/growth');
jest.mock('@/services/repositories/growth/outreach');
jest.mock('@/services/external/growth/outreach-draft');
jest.mock('@/services/external/growth/outreach-mail', () => ({
  ...jest.requireActual('@/services/external/growth/outreach-mail'),
  sendOutreachMail: jest.fn(),
}));

const repo = growthRepo as jest.Mocked<typeof growthRepo>;
const outreach = outreachRepo as jest.Mocked<typeof outreachRepo>;
const draft = draftFirstEmail as jest.MockedFunction<typeof draftFirstEmail>;
const send = sendOutreachMail as jest.MockedFunction<typeof sendOutreachMail>;

const LEAD = '8a1f0c52-1111-4222-8333-444455556666';
const MSG = '9b2f0c52-1111-4222-8333-444455556666';
const MONDAY_NOON_UK = new Date('2026-12-14T12:00:00Z');
const SUNDAY = new Date('2026-12-13T12:00:00Z');
const MAIL_ENV = { OUTREACH_SMTP_HOST: 'smtp.example.com', OUTREACH_SMTP_USER: 'hi@try.example', OUTREACH_SMTP_PASS: 'x', OUTREACH_FROM_EMAIL: 'hi@try.example' };

const leadForDraft = (overrides = {}) =>
  ({
    id: LEAD,
    domain: 'daydress.co.uk',
    name: 'Daydress',
    country: 'GB',
    category: null,
    stage: 'QUALIFIED',
    companyStatus: 'active',
    contacts: [{ id: 'c1', email: 'info@daydress.co.uk', kind: 'BUSINESS', bouncedAt: null }],
    research: [{ status: 'OK', facts: { title: 'Daydress' }, summary: 'Sells dresses.' }],
    ...overrides,
  }) as never;

const claimed = (overrides = {}) =>
  ({
    id: MSG,
    leadId: LEAD,
    step: 1,
    subject: 'Try-on for Daydress',
    body: 'Hello Daydress team',
    approvedById: 7,
    contact: { id: 'c1', email: 'info@daydress.co.uk', kind: 'BUSINESS', bouncedAt: null },
    lead: { id: LEAD, domain: 'daydress.co.uk', stage: 'QUALIFIED', country: 'GB', companyStatus: 'active' },
    ...overrides,
  }) as never;

const savedEnv = process.env;
beforeEach(() => {
  jest.resetAllMocks();
  process.env = { ...savedEnv, ...MAIL_ENV };
  repo.findSuppressed.mockResolvedValue(new Set());
  outreach.findLeadForDraft.mockResolvedValue(leadForDraft());
  outreach.createDraft.mockResolvedValue({ id: MSG });
  draft.mockResolvedValue({ subject: 'Try-on for Daydress', body: 'Hello Daydress team, …' });
  outreach.getSettings.mockResolvedValue({ id: 1, paused: false, pauseNote: null, dailyCap: 10, updatedAt: new Date() });
  outreach.bounceStats.mockResolvedValue({ bouncesToday: 0, recentSent: 0, recentBounced: 0 });
  outreach.sentInLastDay.mockResolvedValue(0);
  outreach.claimNextApproved.mockResolvedValue(claimed());
  send.mockResolvedValue({ ok: true, messageId: '<x@try.example>' });
});
afterAll(() => {
  process.env = savedEnv;
});

describe('draftForLead', () => {
  test('writes a draft to the business address from the research', async () => {
    expect(await draftForLead(7, LEAD)).toEqual({ ok: true, messageId: MSG });
    expect(outreach.createDraft).toHaveBeenCalledWith(7, { leadId: LEAD, contactId: 'c1', subject: 'Try-on for Daydress', body: 'Hello Daydress team, …' });
    expect(repo.findSuppressed).toHaveBeenCalledWith(['info@daydress.co.uk', 'daydress.co.uk']);
  });

  test.each([
    ['a lead that is not qualified', { stage: 'RESEARCHED' }, 'STAGE'],
    ['a UK lead without an active company', { companyStatus: null }, 'COMPANY'],
    ['a lead with only a personal address', { contacts: [{ id: 'p', email: 'jane@daydress.co.uk', kind: 'PERSONAL', bouncedAt: null }] }, 'NO_CONTACT'],
    ['a lead that was never researched', { research: [] }, 'NOT_RESEARCHED'],
    ['a lead whose research was blocked', { research: [{ status: 'BLOCKED', facts: {}, summary: null }] }, 'NOT_RESEARCHED'],
  ])('refuses %s without asking the AI', async (_name, overrides, reason) => {
    outreach.findLeadForDraft.mockResolvedValue(leadForDraft(overrides));
    expect(await draftForLead(7, LEAD)).toEqual({ ok: false, reason });
    expect(draft).not.toHaveBeenCalled();
  });

  test('refuses a suppressed store', async () => {
    repo.findSuppressed.mockResolvedValue(new Set(['daydress.co.uk']));
    expect(await draftForLead(7, LEAD)).toEqual({ ok: false, reason: 'SUPPRESSED' });
  });

  test('a lead that already has a live email is refused before the AI is asked', async () => {
    outreach.hasLiveFirstEmail.mockResolvedValue(true);
    expect(await draftForLead(7, LEAD)).toEqual({ ok: false, reason: 'ALREADY_DRAFTED' });
    expect(draft).not.toHaveBeenCalled();
  });

  test('reports an AI failure and a lead that got a live email meanwhile', async () => {
    draft.mockResolvedValueOnce(null);
    expect(await draftForLead(7, LEAD)).toEqual({ ok: false, reason: 'DRAFT_FAILED' });
    outreach.createDraft.mockResolvedValueOnce(null);
    expect(await draftForLead(7, LEAD)).toEqual({ ok: false, reason: 'ALREADY_DRAFTED' });
  });
});

describe('actOnMessage', () => {
  beforeEach(() => {
    outreach.findMessage.mockResolvedValue({ id: MSG, leadId: LEAD, status: 'DRAFT' });
    outreach.moveMessage.mockResolvedValue(true);
  });

  test('approving moves only a draft and records who approved it', async () => {
    const now = new Date();
    expect(await actOnMessage(7, MSG, { action: 'approve' }, now)).toEqual({ ok: true });
    expect(outreach.moveMessage).toHaveBeenCalledWith(7, expect.objectContaining({ id: MSG }), ['DRAFT'], 'APPROVED', 'EMAIL_APPROVED', { approvedAt: now, approvedById: 7 });
  });

  test('a message that moved on meanwhile answers WRONG_STATUS', async () => {
    outreach.moveMessage.mockResolvedValue(false);
    expect(await actOnMessage(7, MSG, { action: 'retry' })).toEqual({ ok: false, reason: 'WRONG_STATUS' });
  });

  test('an unknown message is NOT_FOUND', async () => {
    outreach.findMessage.mockResolvedValue(null);
    expect(await actOnMessage(7, MSG, { action: 'skip' })).toEqual({ ok: false, reason: 'NOT_FOUND' });
  });
});

describe('sendNextApproved', () => {
  test('sends one approved email with the fixed footer and marks it sent', async () => {
    const result = await sendNextApproved(MONDAY_NOON_UK);

    expect(result).toEqual({ sent: true, messageId: MSG });
    const [, mail] = send.mock.calls[0];
    expect(mail.to).toBe('info@daydress.co.uk');
    expect(mail.text).toMatch(/^Hello Daydress team\n\n--\n.*mirrae\.org[\s\S]*reply "stop"/i);
    expect(outreach.markSent).toHaveBeenCalledWith(expect.objectContaining({ id: MSG, approvedById: 7 }), mail.messageId, MONDAY_NOON_UK);
  });

  test.each([
    ['no mailbox is set up', () => (process.env = { ...savedEnv }), MONDAY_NOON_UK, 'NOT_CONFIGURED'],
    ['an admin paused sending', () => outreach.getSettings.mockResolvedValue({ id: 1, paused: true, pauseNote: 'x', dailyCap: 10, updatedAt: new Date() }), MONDAY_NOON_UK, 'PAUSED'],
    ['it is outside UK office hours', () => undefined, SUNDAY, 'OUTSIDE_HOURS'],
    ['the daily cap is reached', () => outreach.sentInLastDay.mockResolvedValue(10), MONDAY_NOON_UK, 'DAILY_CAP'],
    ['nothing is approved', () => outreach.claimNextApproved.mockResolvedValue(null), MONDAY_NOON_UK, 'NOTHING_APPROVED'],
  ])('sends nothing when %s', async (_name, arrange, now, reason) => {
    arrange();
    expect(await sendNextApproved(now)).toEqual({ sent: false, reason });
    expect(send).not.toHaveBeenCalled();
  });

  test('pauses itself on too many bounces and says why', async () => {
    outreach.bounceStats.mockResolvedValue({ bouncesToday: 3, recentSent: 10, recentBounced: 3 });
    expect(await sendNextApproved(MONDAY_NOON_UK)).toEqual({ sent: false, reason: 'AUTO_PAUSED' });
    expect(outreach.updateSettings).toHaveBeenCalledWith({ paused: true, pauseNote: expect.stringMatching(/3 bounces today/) });
    expect(outreach.claimNextApproved).not.toHaveBeenCalled();
  });

  test.each([
    ['the store asked to stop after approval', () => repo.findSuppressed.mockResolvedValue(new Set(['daydress.co.uk'])), 'SUPPRESSED'],
    ['the address bounced meanwhile', () => outreach.claimNextApproved.mockResolvedValue(claimed({ contact: { id: 'c1', email: 'info@daydress.co.uk', kind: 'BUSINESS', bouncedAt: new Date() } })), 'NO_CONTACT'],
    ['the lead was moved on', () => outreach.claimNextApproved.mockResolvedValue(claimed({ lead: { id: LEAD, domain: 'daydress.co.uk', stage: 'DO_NOT_CONTACT', country: 'GB', companyStatus: 'active' } })), 'STAGE'],
  ])('skips a claimed email when %s', async (_name, arrange, problem) => {
    arrange();
    expect(await sendNextApproved(MONDAY_NOON_UK)).toEqual({ sent: false, reason: 'SKIPPED' });
    expect(send).not.toHaveBeenCalled();
    expect(outreach.markNotSent).toHaveBeenCalledWith(expect.objectContaining({ id: MSG }), { status: 'SKIPPED', error: `Not sent: ${problem}` }, MONDAY_NOON_UK);
  });

  test('a permanent refusal bounces the address, a temporary one waits for a retry', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    send.mockResolvedValueOnce({ ok: false, permanent: true, error: '550 no such user' });
    expect(await sendNextApproved(MONDAY_NOON_UK)).toEqual({ sent: false, reason: 'BOUNCED' });
    expect(outreach.markNotSent).toHaveBeenLastCalledWith(expect.objectContaining({ contactId: 'c1' }), { status: 'BOUNCED', error: '550 no such user' }, MONDAY_NOON_UK);

    send.mockResolvedValueOnce({ ok: false, permanent: false, error: 'timeout' });
    expect(await sendNextApproved(MONDAY_NOON_UK)).toEqual({ sent: false, reason: 'FAILED' });
    expect(outreach.markSent).not.toHaveBeenCalled();
  });
});
