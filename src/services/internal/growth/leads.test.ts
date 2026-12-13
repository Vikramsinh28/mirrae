import * as growthRepo from '@/services/repositories/growth';

import { GrowthLeadService } from './leads';

jest.mock('@/services/repositories/growth');

const repo = growthRepo as jest.Mocked<typeof growthRepo>;
const ADMIN = 7;
const LEAD_ID = '8a1f0c52-1111-4222-8333-444455556666';

const lead = (overrides: Record<string, unknown> = {}) =>
  ({
    id: LEAD_ID,
    domain: 'daydress.co.uk',
    name: 'Daydress',
    country: 'GB',
    category: null,
    companyNumber: null,
    platform: 'UNKNOWN',
    stage: 'NEW',
    contacts: [{ email: 'info@daydress.co.uk' }],
    events: [],
    ...overrides,
  }) as never;

beforeEach(() => {
  jest.resetAllMocks();
  repo.findExistingDomains.mockResolvedValue(new Set());
  repo.findSuppressed.mockResolvedValue(new Set());
  repo.createLeads.mockImplementation(async (_admin, _source, leads) => leads.map((item, i) => ({ id: `id-${i}`, domain: item.domain })));
});

describe('GrowthLeadService.importLeads', () => {
  test('normalises each row and creates the leads with their contact', async () => {
    const result = await GrowthLeadService.importLeads(ADMIN, 'csv:uk.csv', [
      { line: 2, website: 'https://www.Daydress.co.uk/collections/all', name: 'Daydress', country: 'uk', email: 'Info@Daydress.co.uk' },
    ]);

    expect(repo.createLeads).toHaveBeenCalledWith(ADMIN, 'csv:uk.csv', [
      {
        domain: 'daydress.co.uk',
        name: 'Daydress',
        country: 'GB',
        category: null,
        companyNumber: null,
        platform: 'UNKNOWN',
        contact: { email: 'info@daydress.co.uk', kind: 'BUSINESS' },
      },
    ]);
    expect(result).toEqual({ created: 1, duplicates: [], suppressed: [], invalid: [], warnings: [] });
  });

  test('skips leads already in the pipeline, repeated in the file, or added by someone else at the same moment', async () => {
    repo.findExistingDomains.mockResolvedValue(new Set(['old.co.uk']));
    repo.createLeads.mockResolvedValue([{ id: 'id-1', domain: 'new.co.uk' }]);

    const result = await GrowthLeadService.importLeads(ADMIN, 'manual', [{ website: 'old.co.uk' }, { website: 'new.co.uk' }, { website: 'www.new.co.uk' }, { website: 'race.co.uk' }]);

    expect(result.created).toBe(1);
    expect(result.duplicates).toEqual(['old.co.uk', 'new.co.uk', 'race.co.uk']);
  });

  test('never adds a store whose domain is on the do-not-contact list', async () => {
    repo.findSuppressed.mockResolvedValue(new Set(['nope.co.uk']));

    const result = await GrowthLeadService.importLeads(ADMIN, 'manual', [{ website: 'nope.co.uk', email: 'info@nope.co.uk' }]);

    expect(result.suppressed).toEqual(['nope.co.uk']);
    expect(repo.createLeads).not.toHaveBeenCalled();
  });

  test('adds the store but not a suppressed address', async () => {
    repo.findSuppressed.mockResolvedValue(new Set(['bryony@palava.co']));

    const result = await GrowthLeadService.importLeads(ADMIN, 'manual', [{ line: 3, website: 'palava.co', email: 'bryony@palava.co' }]);

    expect(repo.createLeads.mock.calls[0][2][0].contact).toBeNull();
    expect(result.warnings).toEqual([{ line: 3, value: 'bryony@palava.co', message: 'Address is on the do-not-contact list; lead added without it' }]);
  });

  test('reports a bad website, and adds the lead without a bad email or country', async () => {
    const result = await GrowthLeadService.importLeads(ADMIN, 'manual', [
      { line: 2, website: 'not a site' },
      { line: 3, website: 'ok.co.uk', email: 'nope', country: 'United Kingdom' },
    ]);

    expect(result.invalid).toEqual([{ line: 2, value: 'not a site', message: 'Not a website address' }]);
    expect(result.warnings).toEqual([
      { line: 3, value: 'nope', message: 'Not an email address; lead added without it' },
      { line: 3, value: 'United Kingdom', message: 'Not a two-letter country code; left empty' },
    ]);
    expect(repo.createLeads.mock.calls[0][2]).toEqual([expect.objectContaining({ domain: 'ok.co.uk', country: null, contact: null })]);
  });

  test('does not touch the database when nothing is left to create', async () => {
    const result = await GrowthLeadService.importLeads(ADMIN, 'manual', [{ website: 'x' }]);

    expect(result.created).toBe(0);
    expect(repo.createLeads).not.toHaveBeenCalled();
  });
});

describe('GrowthLeadService.update', () => {
  test('changes the stage and details', async () => {
    repo.findLead.mockResolvedValue(lead());
    repo.updateLead.mockResolvedValue(true);

    expect(await GrowthLeadService.update(ADMIN, LEAD_ID, { stage: 'QUALIFIED', category: 'Dresses' })).toEqual({ ok: true });
    expect(repo.updateLead).toHaveBeenCalledWith(ADMIN, expect.objectContaining({ id: LEAD_ID, stage: 'NEW' }), { stage: 'QUALIFIED', category: 'Dresses' });
  });

  test('refuses do-not-contact as a plain stage change', async () => {
    repo.findLead.mockResolvedValue(lead());

    expect(await GrowthLeadService.update(ADMIN, LEAD_ID, { stage: 'DO_NOT_CONTACT' })).toEqual({ ok: false, reason: 'INVALID_STAGE' });
    expect(repo.updateLead).not.toHaveBeenCalled();
  });

  test('a do-not-contact lead cannot be changed at all', async () => {
    repo.findLead.mockResolvedValue(lead({ stage: 'DO_NOT_CONTACT' }));

    expect(await GrowthLeadService.update(ADMIN, LEAD_ID, { name: 'New name' })).toEqual({ ok: false, reason: 'LOCKED' });
  });

  test('reports a lead that became do-not-contact while the change was on its way', async () => {
    repo.findLead.mockResolvedValue(lead());
    repo.updateLead.mockResolvedValue(false);

    expect(await GrowthLeadService.update(ADMIN, LEAD_ID, { name: 'X' })).toEqual({ ok: false, reason: 'LOCKED' });
  });

  test('a missing lead is not found', async () => {
    repo.findLead.mockResolvedValue(null);

    expect(await GrowthLeadService.update(ADMIN, LEAD_ID, { name: 'X' })).toEqual({ ok: false, reason: 'NOT_FOUND' });
  });
});

describe('GrowthLeadService.addContact', () => {
  test('adds a normalised address with its kind', async () => {
    repo.findLead.mockResolvedValue(lead());
    repo.addContact.mockResolvedValue(true);

    expect(await GrowthLeadService.addContact(ADMIN, LEAD_ID, { email: ' Hello@Daydress.co.uk', sourceUrl: 'https://daydress.co.uk/contact' })).toEqual({ ok: true });
    expect(repo.addContact).toHaveBeenCalledWith(ADMIN, LEAD_ID, { email: 'hello@daydress.co.uk', kind: 'BUSINESS', sourceUrl: 'https://daydress.co.uk/contact' });
  });

  test.each([
    ['a bad address', { email: 'nope' }, 'INVALID_EMAIL', null],
    ['a suppressed address', { email: 'x@y.com' }, 'SUPPRESSED', new Set(['x@y.com'])],
  ])('refuses %s', async (_name, input, reason, suppressed) => {
    repo.findLead.mockResolvedValue(lead());
    repo.findSuppressed.mockResolvedValue(suppressed ?? new Set());

    expect(await GrowthLeadService.addContact(ADMIN, LEAD_ID, input)).toEqual({ ok: false, reason });
    expect(repo.addContact).not.toHaveBeenCalled();
  });

  test('refuses a do-not-contact lead and reports a repeated address', async () => {
    repo.findLead.mockResolvedValueOnce(lead({ stage: 'DO_NOT_CONTACT' }));
    expect(await GrowthLeadService.addContact(ADMIN, LEAD_ID, { email: 'a@b.com' })).toEqual({ ok: false, reason: 'LOCKED' });

    repo.findLead.mockResolvedValueOnce(lead());
    repo.addContact.mockResolvedValue(false);
    expect(await GrowthLeadService.addContact(ADMIN, LEAD_ID, { email: 'a@b.com' })).toEqual({ ok: false, reason: 'DUPLICATE' });
  });
});

describe('GrowthLeadService.doNotContact', () => {
  test('suppresses the lead with its reason', async () => {
    repo.findLead.mockResolvedValue(lead());
    repo.markDoNotContact.mockResolvedValue(1);

    expect(await GrowthLeadService.doNotContact(ADMIN, LEAD_ID, 'Asked us not to write')).toEqual({ ok: true });
    expect(repo.markDoNotContact).toHaveBeenCalledWith(ADMIN, expect.objectContaining({ id: LEAD_ID }), 'Asked us not to write');
  });

  test('a lead already on do-not-contact is reported as such', async () => {
    repo.findLead.mockResolvedValue(lead({ stage: 'DO_NOT_CONTACT' }));

    expect(await GrowthLeadService.doNotContact(ADMIN, LEAD_ID, 'Again')).toEqual({ ok: false, reason: 'ALREADY' });
  });
});

describe('GrowthLeadService.addSuppression', () => {
  test.each([
    ['Info@Nope.co.uk', 'EMAIL', 'info@nope.co.uk'],
    ['https://www.nope.co.uk/', 'DOMAIN', 'nope.co.uk'],
  ])('reads %p as %s %p', async (value, kind, normalised) => {
    repo.addSuppression.mockResolvedValue({ stoppedLeads: 1 });

    expect(await GrowthLeadService.addSuppression(ADMIN, value, 'Asked')).toEqual({ ok: true, kind, value: normalised, stoppedLeads: 1 });
    expect(repo.addSuppression).toHaveBeenCalledWith(ADMIN, { kind, value: normalised, reason: 'Asked' });
  });

  test('refuses something that is neither, and reports one already listed', async () => {
    expect(await GrowthLeadService.addSuppression(ADMIN, 'not valid', 'Asked')).toEqual({ ok: false, reason: 'INVALID' });

    repo.addSuppression.mockResolvedValue(null);
    expect(await GrowthLeadService.addSuppression(ADMIN, 'a.co.uk', 'Asked')).toEqual({ ok: false, reason: 'EXISTS' });
  });
});
