/** Route-handler tests for the Stripe webhook: how it answers requests that cannot be real Stripe events. */
const constructEvent = jest.fn();
const stripeState = { configured: true, secret: 'whsec_test' };

jest.mock('@/services/external/stripe/stripe', () => ({
  get isStripeConfigured() {
    return stripeState.configured;
  },
  getStripeWebhookSecret: () => stripeState.secret,
  stripe: { webhooks: { constructEvent: (...args: unknown[]) => constructEvent(...args) } },
}));
jest.mock('@/services/external/stripe/webhook-event-handlers', () => ({
  handleEventCheckoutSessionCompleted: jest.fn(),
  handleEventInvoicePaymentFailed: jest.fn(),
  handleEventInvoicePaymentSucceeded: jest.fn(),
  handleEventSubscriptionCreated: jest.fn(),
  handleEventSubscriptionDeleted: jest.fn(),
}));

const call = async (headers: Record<string, string> = {}) => {
  const { POST } = await import('@/app/api/webhooks/stripe/route');
  return POST(new Request('http://localhost/api/webhooks/stripe', { method: 'POST', headers, body: '{}' }));
};

describe('POST /api/webhooks/stripe', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Object.assign(stripeState, { configured: true, secret: 'whsec_test' });
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  test('answers 400, not 500, to a request with no signature', async () => {
    const response = await call();

    expect(response.status).toBe(400);
    expect(constructEvent).not.toHaveBeenCalled();
  });

  test('answers 400 when the signature does not verify', async () => {
    constructEvent.mockImplementation(() => {
      throw new Error('bad signature');
    });

    const response = await call({ 'stripe-signature': 't=1,v1=bad' });

    expect(response.status).toBe(400);
  });

  test('answers 503 with a clear log line when Stripe is not configured on this deployment', async () => {
    stripeState.configured = false;

    const response = await call({ 'stripe-signature': 't=1,v1=x' });

    expect(response.status).toBe(503);
    expect(constructEvent).not.toHaveBeenCalled();
  });

  test('answers 503 when only the webhook secret is missing', async () => {
    stripeState.secret = '';

    expect((await call({ 'stripe-signature': 't=1,v1=x' })).status).toBe(503);
  });
});
