import { autoPauseReason, buildFooter, eligibilityProblem, isSendingWindow, pickContact, withFooter } from './outreach-rules';

const lead = { stage: 'QUALIFIED' as const, country: 'GB', companyStatus: 'active' };
const business = { id: 'c1', email: 'info@a.co.uk', kind: 'BUSINESS' as const, bouncedAt: null };

describe('pickContact', () => {
  test('takes the first business address that never bounced', () => {
    const contacts = [
      { id: 'p', email: 'jane@a.co.uk', kind: 'PERSONAL' as const, bouncedAt: null },
      { id: 'b1', email: 'old@a.co.uk', kind: 'BUSINESS' as const, bouncedAt: new Date() },
      business,
    ];
    expect(pickContact(contacts)?.id).toBe('c1');
  });

  test('a named person is never chosen for cold email', () => {
    expect(pickContact([{ id: 'p', email: 'jane@a.co.uk', kind: 'PERSONAL', bouncedAt: null }])).toBeNull();
  });
});

describe('eligibilityProblem', () => {
  test('a qualified UK company with a business address may be emailed', () => {
    expect(eligibilityProblem(lead, business, false)).toBeNull();
    expect(eligibilityProblem({ ...lead, stage: 'DEMO_READY' }, business, false)).toBeNull();
  });

  test.each([
    ['a lead that is not qualified yet', { ...lead, stage: 'RESEARCHED' as const }, business, false, 'STAGE'],
    ['a stopped lead', { ...lead, stage: 'DO_NOT_CONTACT' as const }, business, false, 'STAGE'],
    ['a country we have not cleared', { ...lead, country: 'US' }, business, false, 'COUNTRY'],
    ['no country at all', { ...lead, country: null }, business, false, 'COUNTRY'],
    ['a UK lead not confirmed as an active company', { ...lead, companyStatus: null }, business, false, 'COMPANY'],
    ['a dissolved company', { ...lead, companyStatus: 'dissolved' }, business, false, 'COMPANY'],
    ['no usable address', lead, null, false, 'NO_CONTACT'],
    ['a suppressed address or domain', lead, business, true, 'SUPPRESSED'],
  ])('refuses %s', (_name, input, contact, suppressed, problem) => {
    expect(eligibilityProblem(input, contact, suppressed)).toBe(problem);
  });
});

describe('isSendingWindow', () => {
  test.each([
    ['2026-12-14T09:00:00Z', true, 'Monday 09:00 in London (GMT)'],
    ['2026-12-14T16:59:00Z', true, 'Monday 16:59'],
    ['2026-12-14T17:00:00Z', false, 'Monday 17:00'],
    ['2026-12-14T08:59:00Z', false, 'Monday 08:59'],
    ['2026-12-13T12:00:00Z', false, 'a Sunday'],
    ['2026-12-19T12:00:00Z', false, 'a Saturday'],
    ['2026-07-06T08:30:00Z', true, 'Monday 09:30 in summer time (BST)'],
    ['2026-07-06T16:30:00Z', false, 'Monday 17:30 in summer time'],
  ])('%s -> %s (%s)', (iso, expected) => {
    expect(isSendingWindow(new Date(iso))).toBe(expected);
  });
});

describe('autoPauseReason', () => {
  test('pauses after three bounces in a day', () => {
    expect(autoPauseReason({ bouncesToday: 3, recentSent: 5, recentBounced: 3 })).toMatch(/3 bounces today/);
  });

  test('pauses when more than 2% of the last sends bounced, once there are enough to judge', () => {
    expect(autoPauseReason({ bouncesToday: 1, recentSent: 50, recentBounced: 2 })).toMatch(/4% of the last 50/);
    expect(autoPauseReason({ bouncesToday: 1, recentSent: 10, recentBounced: 1 })).toBeNull();
  });

  test('carries on when things look healthy', () => {
    expect(autoPauseReason({ bouncesToday: 0, recentSent: 50, recentBounced: 1 })).toBeNull();
  });
});

describe('footer', () => {
  test('names the sender, the site and how to stop, and is added after the body', () => {
    const footer = buildFooter('Vikram');
    expect(footer).toContain('Vikram');
    expect(footer).toContain('mirrae.org');
    expect(footer).toMatch(/reply "stop"/i);
    expect(withFooter('Hello there', footer)).toBe(`Hello there\n\n--\n${footer}`);
  });
});
