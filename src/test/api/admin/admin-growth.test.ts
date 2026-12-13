/**
 * Route-handler tests for the admin growth pipeline. The service is mocked; these check the HTTP layer: only admins
 * get in, input is validated, and service failures become the right status codes.
 */
import { NextRequest } from 'next/server';

import { getAuthUser } from '@/lib/auth/jwt';
import { after } from 'next/server';

import { GrowthLeadService } from '@/services/internal/growth/leads';
import { enqueueResearch } from '@/services/internal/growth/research';
import { getUserById } from '@/services/repositories/user';

jest.mock('@/lib/auth/jwt', () => ({ getAuthUser: jest.fn(), JWT_KEY: 'auth-token' }));
jest.mock('@/services/repositories/user', () => ({ getUserById: jest.fn() }));
jest.mock('@/services/internal/growth/research', () => ({
  enqueueResearch: jest.fn(),
  drainResearchQueue: jest.fn(),
  researchQueueStatus: jest.fn(() => ({ queued: 0, current: null })),
}));
jest.mock('next/server', () => ({ ...jest.requireActual('next/server'), after: jest.fn() }));
jest.mock('@/services/internal/growth/leads', () => ({
  GrowthLeadService: {
    list: jest.fn(),
    importLeads: jest.fn(),
    detail: jest.fn(),
    update: jest.fn(),
    addNote: jest.fn(),
    addContact: jest.fn(),
    doNotContact: jest.fn(),
    listSuppressions: jest.fn(),
    addSuppression: jest.fn(),
  },
}));

const auth = getAuthUser as jest.MockedFunction<typeof getAuthUser>;
const userById = getUserById as jest.MockedFunction<typeof getUserById>;
const service = GrowthLeadService as jest.Mocked<typeof GrowthLeadService>;

const LEAD_ID = '8a1f0c52-1111-4222-8333-444455556666';
const BASE = 'http://localhost/api/admin/growth';
const ctx = (id = LEAD_ID) => ({ params: Promise.resolve({ id }) });

function signInAs(role: 'ADMIN' | 'USER' | null) {
  auth.mockResolvedValue((role ? { userId: 1 } : null) as never);
  userById.mockResolvedValue((role ? { id: 1, email: 'a@example.com', role } : null) as never);
}

const call = (url: string, method = 'GET', body?: unknown) =>
  new NextRequest(url, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });

const leadsRoute = () => import('@/app/api/admin/growth/leads/route');
const leadRoute = () => import('@/app/api/admin/growth/leads/[id]/route');
const notesRoute = () => import('@/app/api/admin/growth/leads/[id]/notes/route');
const contactsRoute = () => import('@/app/api/admin/growth/leads/[id]/contacts/route');
const stopRoute = () => import('@/app/api/admin/growth/leads/[id]/do-not-contact/route');
const suppressionsRoute = () => import('@/app/api/admin/growth/suppressions/route');
const researchRoute = () => import('@/app/api/admin/growth/research/route');
const enqueue = enqueueResearch as jest.MockedFunction<typeof enqueueResearch>;

const allServiceCalls = () => Object.values(service).reduce((sum, fn) => sum + (fn as jest.Mock).mock.calls.length, 0) + enqueue.mock.calls.length;

describe('Admin growth API', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    signInAs('ADMIN');
  });

  describe.each([
    ['GET leads', async () => (await leadsRoute()).GET(call(`${BASE}/leads`))],
    ['POST leads', async () => (await leadsRoute()).POST(call(`${BASE}/leads`, 'POST', { source: 'manual', leads: [{ website: 'a.co.uk' }] }))],
    ['GET lead', async () => (await leadRoute()).GET(call(`${BASE}/leads/${LEAD_ID}`), ctx())],
    ['PATCH lead', async () => (await leadRoute()).PATCH(call(`${BASE}/leads/${LEAD_ID}`, 'PATCH', { stage: 'QUALIFIED' }), ctx())],
    ['POST note', async () => (await notesRoute()).POST(call(`${BASE}/leads/${LEAD_ID}/notes`, 'POST', { text: 'hi' }), ctx())],
    ['POST contact', async () => (await contactsRoute()).POST(call(`${BASE}/leads/${LEAD_ID}/contacts`, 'POST', { email: 'a@b.com' }), ctx())],
    ['POST do-not-contact', async () => (await stopRoute()).POST(call(`${BASE}/leads/${LEAD_ID}/do-not-contact`, 'POST', { reason: 'Asked' }), ctx())],
    ['GET suppressions', async () => (await suppressionsRoute()).GET(call(`${BASE}/suppressions`))],
    ['POST suppression', async () => (await suppressionsRoute()).POST(call(`${BASE}/suppressions`, 'POST', { value: 'a.co.uk', reason: 'Asked' }))],
    ['GET research', async () => (await researchRoute()).GET(call(`${BASE}/research`))],
    ['POST research', async () => (await researchRoute()).POST(call(`${BASE}/research`, 'POST', { next: 5 }))],
  ])('%s', (_name, run) => {
    test('refuses someone who is not signed in', async () => {
      signInAs(null);
      expect((await run()).status).toBe(401);
      expect(allServiceCalls()).toBe(0);
    });

    test('refuses a merchant who is not an admin', async () => {
      signInAs('USER');
      expect((await run()).status).toBe(403);
      expect(allServiceCalls()).toBe(0);
    });
  });

  test('lists leads with the parsed filters', async () => {
    service.list.mockResolvedValue({ total: 0, leads: [], stageCounts: {} } as never);

    const response = await (await leadsRoute()).GET(call(`${BASE}/leads?stage=NEW&country=uk&limit=10`));

    expect(response.status).toBe(200);
    expect(service.list).toHaveBeenCalledWith({ stage: 'NEW', country: 'GB', search: undefined, limit: 10, offset: 0 });
  });

  test('refuses an unknown stage filter', async () => {
    expect((await (await leadsRoute()).GET(call(`${BASE}/leads?stage=WON`))).status).toBe(400);
    expect(service.list).not.toHaveBeenCalled();
  });

  test('imports leads and answers 201 with the summary', async () => {
    const summary = { created: 1, duplicates: [], suppressed: [], invalid: [], warnings: [] };
    service.importLeads.mockResolvedValue(summary);

    const response = await (await leadsRoute()).POST(call(`${BASE}/leads`, 'POST', { source: 'csv:uk.csv', leads: [{ line: 2, website: 'a.co.uk', email: '' }] }));

    expect(response.status).toBe(201);
    expect((await response.json()).data).toEqual(summary);
    expect(service.importLeads).toHaveBeenCalledWith(1, 'csv:uk.csv', [{ line: 2, website: 'a.co.uk', email: undefined }]);
  });

  test.each([
    ['no leads', { source: 'manual', leads: [] }],
    ['no source', { leads: [{ website: 'a.co.uk' }] }],
    ['too many leads', { source: 'manual', leads: Array.from({ length: 501 }, (_, i) => ({ website: `s${i}.com` })) }],
    ['a body that is not JSON', undefined],
  ])('refuses an import with %s', async (_name, body) => {
    expect((await (await leadsRoute()).POST(call(`${BASE}/leads`, 'POST', body))).status).toBe(400);
    expect(service.importLeads).not.toHaveBeenCalled();
  });

  test('a lead id that is not a uuid is simply not found', async () => {
    expect((await (await leadRoute()).GET(call(`${BASE}/leads/abc`), ctx('abc'))).status).toBe(404);
    expect(service.detail).not.toHaveBeenCalled();
  });

  test.each([
    ['an empty change', {}],
    ['an unknown field', { domain: 'other.co.uk' }],
    ['a bad country', { country: 'Britain' }],
  ])('refuses a lead update with %s', async (_name, body) => {
    expect((await (await leadRoute()).PATCH(call(`${BASE}/leads/${LEAD_ID}`, 'PATCH', body), ctx())).status).toBe(400);
    expect(service.update).not.toHaveBeenCalled();
  });

  test.each([
    ['NOT_FOUND', 404],
    ['LOCKED', 409],
    ['INVALID_STAGE', 400],
  ] as const)('an update that fails with %s answers %i', async (reason, status) => {
    service.update.mockResolvedValue({ ok: false, reason });
    expect((await (await leadRoute()).PATCH(call(`${BASE}/leads/${LEAD_ID}`, 'PATCH', { stage: 'LOST' }), ctx())).status).toBe(status);
  });

  test.each([
    ['SUPPRESSED', 409],
    ['DUPLICATE', 409],
    ['INVALID_EMAIL', 400],
  ] as const)('adding a contact that fails with %s answers %i', async (reason, status) => {
    service.addContact.mockResolvedValue({ ok: false, reason });
    expect((await (await contactsRoute()).POST(call(`${BASE}/leads/${LEAD_ID}/contacts`, 'POST', { email: 'a@b.com' }), ctx())).status).toBe(status);
  });

  test('do-not-contact needs a reason', async () => {
    expect((await (await stopRoute()).POST(call(`${BASE}/leads/${LEAD_ID}/do-not-contact`, 'POST', { reason: ' ' }), ctx())).status).toBe(400);
    expect(service.doNotContact).not.toHaveBeenCalled();
  });

  test('do-not-contact on a stopped lead is a conflict', async () => {
    service.doNotContact.mockResolvedValue({ ok: false, reason: 'ALREADY' });
    expect((await (await stopRoute()).POST(call(`${BASE}/leads/${LEAD_ID}/do-not-contact`, 'POST', { reason: 'Asked' }), ctx())).status).toBe(409);
  });

  test('adds a suppression and reports an existing one', async () => {
    service.addSuppression.mockResolvedValueOnce({ ok: true, kind: 'DOMAIN', value: 'a.co.uk', stoppedLeads: 1 });
    expect((await (await suppressionsRoute()).POST(call(`${BASE}/suppressions`, 'POST', { value: 'a.co.uk', reason: 'Asked' }))).status).toBe(201);

    service.addSuppression.mockResolvedValueOnce({ ok: false, reason: 'EXISTS' });
    expect((await (await suppressionsRoute()).POST(call(`${BASE}/suppressions`, 'POST', { value: 'a.co.uk', reason: 'Asked' }))).status).toBe(409);
  });

  test('queues research and starts the work after the response', async () => {
    enqueue.mockResolvedValue({ accepted: 2, skipped: 0 });

    const response = await (await researchRoute()).POST(call(`${BASE}/research`, 'POST', { leadIds: [LEAD_ID] }));

    expect(response.status).toBe(202);
    expect(enqueue).toHaveBeenCalledWith(1, { leadIds: [LEAD_ID] });
    expect(after).toHaveBeenCalledTimes(1);
  });

  test('starts nothing when no lead was accepted', async () => {
    enqueue.mockResolvedValue({ accepted: 0, skipped: 1 });

    await (await researchRoute()).POST(call(`${BASE}/research`, 'POST', { next: 3 }));

    expect(after).not.toHaveBeenCalled();
  });

  test.each([
    ['both kinds at once', { leadIds: [LEAD_ID], next: 2 }],
    ['too many leads', { next: 21 }],
    ['an id that is not a uuid', { leadIds: ['abc'] }],
    ['nothing', {}],
  ])('refuses a research request with %s', async (_name, body) => {
    expect((await (await researchRoute()).POST(call(`${BASE}/research`, 'POST', body))).status).toBe(400);
    expect(enqueue).not.toHaveBeenCalled();
  });
});
