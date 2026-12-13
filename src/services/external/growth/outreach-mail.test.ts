import nodemailer from 'nodemailer';

import { newMessageId, outreachMailConfig, sendOutreachMail } from './outreach-mail';

jest.mock('nodemailer', () => ({ __esModule: true, default: { createTransport: jest.fn() } }));

const createTransport = nodemailer.createTransport as jest.Mock;
const CONFIG = { host: 'smtp.example.com', port: 465, user: 'hi@try.example', pass: 'x', fromEmail: 'hi@try.example', fromName: 'Vikram at Mirrae' };

function transportThat(sendMail: jest.Mock) {
  const close = jest.fn();
  createTransport.mockReturnValue({ sendMail, close });
  return { close };
}

describe('outreachMailConfig', () => {
  test('is off until host, user, password and from address are all set', () => {
    expect(outreachMailConfig({})).toBeNull();
    expect(outreachMailConfig({ OUTREACH_SMTP_HOST: 'h', OUTREACH_SMTP_USER: 'u', OUTREACH_SMTP_PASS: 'p' })).toBeNull();
    expect(outreachMailConfig({ OUTREACH_SMTP_HOST: 'h', OUTREACH_SMTP_USER: 'u', OUTREACH_SMTP_PASS: 'p', OUTREACH_FROM_EMAIL: 'a@b.com' })).toEqual({
      host: 'h', port: 465, user: 'u', pass: 'p', fromEmail: 'a@b.com', fromName: 'Mirrae',
    });
  });

  test('refuses a nonsense port', () => {
    expect(outreachMailConfig({ OUTREACH_SMTP_HOST: 'h', OUTREACH_SMTP_USER: 'u', OUTREACH_SMTP_PASS: 'p', OUTREACH_FROM_EMAIL: 'a@b.com', OUTREACH_SMTP_PORT: 'abc' })).toBeNull();
  });
});

describe('sendOutreachMail', () => {
  beforeEach(() => createTransport.mockReset());

  test('sends plain text with our Message-ID and an unsubscribe header, then closes the connection', async () => {
    const sendMail = jest.fn().mockResolvedValue({ rejected: [] });
    const { close } = transportThat(sendMail);
    const messageId = newMessageId(CONFIG.fromEmail);

    expect(await sendOutreachMail(CONFIG, { to: 'info@a.co.uk', subject: 'Hi', text: 'Body', messageId })).toEqual({ ok: true, messageId });
    expect(messageId).toMatch(/^<[0-9a-f-]{36}@try\.example>$/);
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ to: 'info@a.co.uk', text: 'Body', messageId, headers: { 'List-Unsubscribe': '<mailto:hi@try.example?subject=stop>' } }));
    expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({ secure: true, auth: { user: CONFIG.user, pass: CONFIG.pass } }));
    expect(close).toHaveBeenCalled();
  });

  test('a 5xx answer is a permanent failure (the address is bad), anything else may be retried', async () => {
    transportThat(jest.fn().mockRejectedValue(Object.assign(new Error('550 no such user'), { responseCode: 550 })));
    expect(await sendOutreachMail(CONFIG, { to: 'x@a.co.uk', subject: 'Hi', text: 'B', messageId: '<1@t>' })).toEqual({ ok: false, permanent: true, error: '550 no such user' });

    transportThat(jest.fn().mockRejectedValue(Object.assign(new Error('421 try later'), { responseCode: 421 })));
    expect(await sendOutreachMail(CONFIG, { to: 'x@a.co.uk', subject: 'Hi', text: 'B', messageId: '<2@t>' })).toMatchObject({ ok: false, permanent: false });

    transportThat(jest.fn().mockResolvedValue({ rejected: ['x@a.co.uk'] }));
    expect(await sendOutreachMail(CONFIG, { to: 'x@a.co.uk', subject: 'Hi', text: 'B', messageId: '<3@t>' })).toMatchObject({ ok: false, permanent: true });
  });
});
