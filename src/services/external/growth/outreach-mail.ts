import { randomUUID } from 'node:crypto';

import nodemailer from 'nodemailer';

/**
 * Sends one outreach email over the outreach mailbox's own SMTP. Never through Resend or SES: their rules forbid
 * cold email, and the outreach domain is kept apart from mirrae.org on purpose. Secrets come only from env.
 */

const DEFAULT_PORT = 465;
const TIMEOUT_MS = 30_000;

export interface OutreachMailConfig {
  host: string;
  port: number;
  user: string;
  pass: string;
  fromEmail: string;
  fromName: string;
}

export type SendResult = { ok: true; messageId: string } | { ok: false; permanent: boolean; error: string };

/** The mailbox settings, or null while the outreach mailbox is not set up (nothing is sent then). */
export function outreachMailConfig(env: Record<string, string | undefined> = process.env): OutreachMailConfig | null {
  const { OUTREACH_SMTP_HOST: host, OUTREACH_SMTP_USER: user, OUTREACH_SMTP_PASS: pass, OUTREACH_FROM_EMAIL: fromEmail } = env;
  if (!host || !user || !pass || !fromEmail) return null;
  const port = Number(env.OUTREACH_SMTP_PORT || DEFAULT_PORT);
  if (!Number.isInteger(port) || port <= 0) return null;
  return { host, port, user, pass, fromEmail, fromName: env.OUTREACH_FROM_NAME || 'Mirrae' };
}

/** A Message-ID on the sending domain, so replies can be matched to this exact email later. */
export const newMessageId = (fromEmail: string) => `<${randomUUID()}@${fromEmail.split('@')[1]}>`;

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 300);

export async function sendOutreachMail(config: OutreachMailConfig, mail: { to: string; subject: string; text: string; messageId: string }): Promise<SendResult> {
  const transport = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.port === DEFAULT_PORT,
    auth: { user: config.user, pass: config.pass },
    connectionTimeout: TIMEOUT_MS,
    greetingTimeout: TIMEOUT_MS,
    socketTimeout: TIMEOUT_MS,
  });
  try {
    const info = await transport.sendMail({
      from: { name: config.fromName, address: config.fromEmail },
      to: mail.to,
      subject: mail.subject,
      text: mail.text,
      messageId: mail.messageId,
      headers: { 'List-Unsubscribe': `<mailto:${config.fromEmail}?subject=stop>` },
    });
    if (info.rejected.length > 0) return { ok: false, permanent: true, error: 'Recipient refused by the mail server' };
    return { ok: true, messageId: mail.messageId };
  } catch (error) {
    const code = (error as { responseCode?: number }).responseCode;
    // 5xx is the receiving side saying no for good (unknown address, refused); anything else may pass on a retry
    return { ok: false, permanent: typeof code === 'number' && code >= 500 && code < 600, error: errorText(error) };
  } finally {
    transport.close();
  }
}
