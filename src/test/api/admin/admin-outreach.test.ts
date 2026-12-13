/**
 * Route-handler tests for outreach email (G2a). The service is mocked; these check that only admins get in, input is
 * validated, failures map to the right codes, and the scheduler endpoint only opens with the exact secret.
 */
import { NextRequest } from 'next/server';

import { getAuthUser } from '@/lib/auth/jwt';
import { actOnMessage, draftForLead, outboxView, sendNextApproved, updateOutreachSettings } from '@/services/internal/growth/outreach';
import { leadMessages } from '@/services/repositories/growth/outreach';
import { getUserById } from '@/services/repositories/user';

jest.mock('@/lib/auth/jwt', () => ({ getAuthUser: jest.fn(), JWT_KEY: 'auth-token' }));
jest.mock('@/services/repositories/user', () => ({ getUserById: jest.fn() }));
jest.mock('@/services/repositories/growth/outreach', () => ({ leadMessages: jest.fn() }));
jest.mock('@/services/internal/growth/outreach', () => ({
  outreachFooter: jest.fn(() => 'footer'),
  draftForLead: jest.fn(),
  actOnMessage: jest.fn(),
  outboxView: jest.fn(),
  updateOutreachSettings: jest.fn(),
  sendNextApproved: jest.fn(),
}));

const auth = getAuthUser as jest.MockedFunction<typeof getAuthUser>;
const userById = getUserById as jest.MockedFunction<typeof getUserById>;
const draft = draftForLead as jest.MockedFunction<typeof draftForLead>;
const act = actOnMessage as jest.MockedFunction<typeof actOnMessage>;
const outbox = outboxView as jest.MockedFunction<typeof outboxView>;
const settings = updateOutreachSettings as jest.MockedFunction<typeof updateOutreachSettings>;
const tick = sendNextApproved as jest.MockedFunction<typeof sendNextApproved>;
const messages = leadMessages as jest.MockedFunction<typeof leadMessages>;

const ID = '8a1f0c52-1111-4222-8333-444455556666';
const BASE = 'http://localhost/api/admin/growth';
const ctx = (id = ID) => ({ params: Promise.resolve({ id }) });
const SECRET = 's'.repeat(40);

function signInAs(role: 'ADMIN' | 'USER' | null) {
  auth.mockResolvedValue((role ? { userId: 1 } : null) as never);
  userById.mockResolvedValue((role ? { id: 1, email: 'a@example.com', role } : null) as never);
}

const call = (url: string, method = 'GET', body?: unknown, headers: Record<string, string> = {}) =>
  new NextRequest(url, { method, headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });

const emailRoute = () => import('@/app/api/admin/growth/leads/[id]/email/route');
const outboxRoute = () => import('@/app/api/admin/growth/outbox/route');
const messageRoute = () => import('@/app/api/admin/growth/outbox/[id]/route');
const settingsRoute = () => import('@/app/api/admin/growth/outreach-settings/route');
const tickRoute = () => import('@/app/api/internal/growth/tick/route');

const serviceCalls = () => [draft, act, outbox, settings, tick, messages].reduce((sum, fn) => sum + fn.mock.calls.length, 0);

describe('Outreach API', () => {
  const savedSecret = process.env.OUTREACH_TICK_SECRET;
  beforeEach(() => {
    jest.clearAllMocks();
    signInAs('ADMIN');
    process.env.OUTREACH_TICK_SECRET = SECRET;
  });
  afterAll(() => {
    process.env.OUTREACH_TICK_SECRET = savedSecret;
  });

  describe.each([
    ['GET lead emails', async () => (await emailRoute()).GET(call(`${BASE}/leads/${ID}/email`), ctx())],
    ['POST draft', async () => (await emailRoute()).POST(call(`${BASE}/leads/${ID}/email`, 'POST'), ctx())],
    ['GET outbox', async () => (await outboxRoute()).GET(call(`${BASE}/outbox`))],
    ['PATCH email', async () => (await messageRoute()).PATCH(call(`${BASE}/outbox/${ID}`, 'PATCH', { action: 'approve' }), ctx())],
    ['PATCH settings', async () => (await settingsRoute()).PATCH(call(`${BASE}/outreach-settings`, 'PATCH', { paused: true }))],
  ])('%s', (_name, run) => {
    test('refuses someone who is not signed in', async () => {
      signInAs(null);
      expect((await run()).status).toBe(401);
      expect(serviceCalls()).toBe(0);
    });

    test('refuses a merchant who is not an admin', async () => {
      signInAs('USER');
      expect((await run()).status).toBe(403);
      expect(serviceCalls()).toBe(0);
    });
  });

  test('drafting answers 201, and a refusal says why', async () => {
    draft.mockResolvedValueOnce({ ok: true, messageId: ID });
    expect((await (await emailRoute()).POST(call(`${BASE}/leads/${ID}/email`, 'POST'), ctx())).status).toBe(201);
    expect(draft).toHaveBeenCalledWith(1, ID);

    draft.mockResolvedValueOnce({ ok: false, reason: 'COMPANY' });
    const refused = await (await emailRoute()).POST(call(`${BASE}/leads/${ID}/email`, 'POST'), ctx());
    expect(refused.status).toBe(409);
    expect((await refused.json()).code).toBe('COMPANY');
  });

  test('an AI failure while drafting is a 502, not a server error', async () => {
    draft.mockResolvedValueOnce({ ok: false, reason: 'DRAFT_FAILED' });
    expect((await (await emailRoute()).POST(call(`${BASE}/leads/${ID}/email`, 'POST'), ctx())).status).toBe(502);
  });

  test.each([
    ['an unknown action', { action: 'send' }],
    ['an edit with a body that is too short', { action: 'edit', subject: 'Hello', body: 'short' }],
    ['extra fields on approve', { action: 'approve', approvedById: 9 }],
  ])('refuses %s', async (_name, body) => {
    expect((await (await messageRoute()).PATCH(call(`${BASE}/outbox/${ID}`, 'PATCH', body), ctx())).status).toBe(400);
    expect(act).not.toHaveBeenCalled();
  });

  test('approving passes the admin, and a message that moved on is a 409', async () => {
    act.mockResolvedValueOnce({ ok: true });
    expect((await (await messageRoute()).PATCH(call(`${BASE}/outbox/${ID}`, 'PATCH', { action: 'approve' }), ctx())).status).toBe(200);
    expect(act).toHaveBeenCalledWith(1, ID, { action: 'approve' });

    act.mockResolvedValueOnce({ ok: false, reason: 'WRONG_STATUS' });
    expect((await (await messageRoute()).PATCH(call(`${BASE}/outbox/${ID}`, 'PATCH', { action: 'skip' }), ctx())).status).toBe(409);

    act.mockResolvedValueOnce({ ok: false, reason: 'NOT_FOUND' });
    expect((await (await messageRoute()).PATCH(call(`${BASE}/outbox/${ID}`, 'PATCH', { action: 'skip' }), ctx())).status).toBe(404);
  });

  test('the outbox view defaults to the to-do list', async () => {
    outbox.mockResolvedValue({} as never);
    await (await outboxRoute()).GET(call(`${BASE}/outbox`));
    expect(outbox).toHaveBeenCalledWith(['DRAFT', 'APPROVED', 'SENDING', 'FAILED']);
  });

  test.each([
    ['a daily cap above the limit', { dailyCap: 51 }],
    ['nothing to change', {}],
  ])('settings refuse %s', async (_name, body) => {
    expect((await (await settingsRoute()).PATCH(call(`${BASE}/outreach-settings`, 'PATCH', body))).status).toBe(400);
    expect(settings).not.toHaveBeenCalled();
  });

  describe('scheduler tick', () => {
    test('runs with the exact secret', async () => {
      tick.mockResolvedValue({ sent: false, reason: 'OUTSIDE_HOURS' });
      const response = await (await tickRoute()).POST(call('http://localhost/api/internal/growth/tick', 'POST', undefined, { authorization: `Bearer ${SECRET}` }));
      expect(response.status).toBe(200);
      expect(tick).toHaveBeenCalledTimes(1);
    });

    test.each([
      ['no header', {}],
      ['a wrong secret', { authorization: 'Bearer nope' }],
      ['an admin cookie instead of the secret', { cookie: 'auth-token=x' }],
    ])('refuses %s', async (_name, headers) => {
      expect((await (await tickRoute()).POST(call('http://localhost/api/internal/growth/tick', 'POST', undefined, headers))).status).toBe(401);
      expect(tick).not.toHaveBeenCalled();
    });

    test('refuses everything when the secret is not set on the server', async () => {
      delete process.env.OUTREACH_TICK_SECRET;
      expect((await (await tickRoute()).POST(call('http://localhost/api/internal/growth/tick', 'POST', undefined, { authorization: 'Bearer ' }))).status).toBe(401);
    });
  });
});
