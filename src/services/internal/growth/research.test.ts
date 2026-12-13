import { lookUpCompany } from '@/services/external/growth/companies-house';
import { summariseResearch } from '@/services/external/growth/research-summary';
import { scanStore, type StoreScan } from '@/services/external/growth/store-scan';
import * as growthRepo from '@/services/repositories/growth';

import { drainResearchQueue, enqueueResearch, researchLead, researchQueueStatus, resetResearchQueue } from './research';

jest.mock('@/services/repositories/growth');
jest.mock('@/services/external/growth/store-scan');
jest.mock('@/services/external/growth/companies-house');
jest.mock('@/services/external/growth/research-summary');

const repo = growthRepo as jest.Mocked<typeof growthRepo>;
const scan = scanStore as jest.MockedFunction<typeof scanStore>;
const company = lookUpCompany as jest.MockedFunction<typeof lookUpCompany>;
const summary = summariseResearch as jest.MockedFunction<typeof summariseResearch>;

const ID = '8a1f0c52-1111-4222-8333-444455556666';
const lead = (overrides = {}) =>
  ({ id: ID, domain: 'daydress.co.uk', name: 'Daydress', country: 'GB', companyNumber: null, platform: 'UNKNOWN', stage: 'NEW', researchedAt: null, contacts: [], ...overrides }) as never;

const goodScan: StoreScan = {
  status: 'OK',
  stopReason: null,
  isShopify: true,
  title: 'Daydress',
  emails: [
    { email: 'info@daydress.co.uk', sourceUrl: 'https://daydress.co.uk/' },
    { email: 'old@daydress.co.uk', sourceUrl: 'https://daydress.co.uk/' },
    { email: 'stop@daydress.co.uk', sourceUrl: 'https://daydress.co.uk/contact' },
  ],
  catalogue: { productCount: 10, withImages: 10, clothingShare: 1, categories: ['dresses'] },
  sourceUrls: ['https://daydress.co.uk/'],
};

beforeEach(() => {
  jest.resetAllMocks();
  resetResearchQueue();
  repo.findLeadForResearch.mockResolvedValue(lead({ contacts: [{ email: 'old@daydress.co.uk' }] }));
  repo.researchableLeadIds.mockImplementation(async ids => ids);
  repo.findSuppressed.mockResolvedValue(new Set(['stop@daydress.co.uk']));
  scan.mockResolvedValue(goodScan);
  company.mockResolvedValue({ found: true, company: { number: '11200030', name: 'DAYDRESS LIMITED', status: 'active', type: 'ltd' } });
  summary.mockResolvedValue({ summary: 'Sells dresses.', fitNotes: 'Good fit.' });
});

describe('researchLead', () => {
  test('scores the store, adds only new unsuppressed addresses, and stores everything in one save', async () => {
    const result = await researchLead(7, ID);

    expect(result).toEqual({ ok: true, status: 'OK', score: 100 });
    expect(company).toHaveBeenCalledWith({ number: null, name: 'Daydress' });
    const [adminId, savedLead, record] = repo.saveResearch.mock.calls[0];
    expect(adminId).toBe(7);
    expect(savedLead).toMatchObject({ id: ID });
    expect(record).toMatchObject({
      status: 'OK',
      score: 100,
      companyStatus: 'active',
      detectedShopify: true,
      summary: 'Sells dresses.\n\nFit: Good fit.',
      contacts: [{ email: 'info@daydress.co.uk', kind: 'BUSINESS', sourceUrl: 'https://daydress.co.uk/' }],
    });
  });

  test('a store outside the UK without a company number is not looked up', async () => {
    repo.findLeadForResearch.mockResolvedValue(lead({ country: 'IE' }));

    await researchLead(7, ID);

    expect(company).not.toHaveBeenCalled();
    expect(repo.saveResearch.mock.calls[0][2].facts).toMatchObject({ companyLookup: 'SKIPPED' });
  });

  test('a site that could not be reached gets no score and no summary, but the attempt is recorded', async () => {
    scan.mockResolvedValue({ ...goodScan, status: 'FAILED', stopReason: 'TIMEOUT', title: null, isShopify: null, emails: [], catalogue: null, sourceUrls: [] });

    expect(await researchLead(7, ID)).toEqual({ ok: true, status: 'FAILED', score: null });
    expect(summary).not.toHaveBeenCalled();
    expect(repo.saveResearch.mock.calls[0][2]).toMatchObject({ status: 'FAILED', score: null, summary: null });
  });

  test('a summary outage still saves the research', async () => {
    summary.mockResolvedValue(null);

    await researchLead(7, ID);

    expect(repo.saveResearch.mock.calls[0][2].summary).toBeNull();
  });

  test.each([
    ['a missing lead', null, 'NOT_FOUND'],
    ['a do-not-contact lead', lead({ stage: 'DO_NOT_CONTACT' }), 'LOCKED'],
  ])('refuses %s without touching the store', async (_name, found, reason) => {
    repo.findLeadForResearch.mockResolvedValue(found as never);

    expect(await researchLead(7, ID)).toEqual({ ok: false, reason });
    expect(scan).not.toHaveBeenCalled();
  });

  test('refuses a lead researched within the cooldown', async () => {
    repo.researchableLeadIds.mockResolvedValue([]);

    expect(await researchLead(7, ID)).toEqual({ ok: false, reason: 'TOO_SOON' });
    expect(scan).not.toHaveBeenCalled();
  });
});

describe('research queue', () => {
  test('accepts only researchable leads not already queued, and caps a batch', async () => {
    repo.researchableLeadIds.mockImplementation(async ids => ids.filter(id => id !== 'b'));

    expect(await enqueueResearch(7, { leadIds: ['a', 'b', 'c'] })).toEqual({ accepted: 2, skipped: 1 });
    expect(await enqueueResearch(7, { leadIds: ['a'] })).toEqual({ accepted: 0, skipped: 1 });
    expect(researchQueueStatus()).toEqual({ queued: 2, current: null });
  });

  test('"next" takes the oldest never-researched leads, at most 20', async () => {
    repo.nextLeadsToResearch.mockResolvedValue(['x', 'y']);

    expect(await enqueueResearch(7, { next: 50 })).toEqual({ accepted: 2, skipped: 0 });
    expect(repo.nextLeadsToResearch).toHaveBeenCalledWith(20);
  });

  test('drains one lead at a time and keeps going after a failure', async () => {
    await enqueueResearch(7, { leadIds: ['a', 'b'] });
    repo.findLeadForResearch.mockRejectedValueOnce(new Error('db blip'));
    jest.spyOn(console, 'error').mockImplementation(() => undefined);

    await drainResearchQueue();

    expect(repo.findLeadForResearch.mock.calls.map(call => call[0])).toEqual(['a', 'b']);
    expect(repo.saveResearch).toHaveBeenCalledTimes(1);
    expect(researchQueueStatus()).toEqual({ queued: 0, current: null });
  });
});
