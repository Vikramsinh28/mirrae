import { z } from 'zod';

import { MAX_BODY, MAX_SUBJECT } from '@/lib/growth/outreach-rules';

import { vertexModelUrl, vertexPost } from '../vertex-client';

/** Gemini drafts a short first email from what research found. The footer is added later and is never the AI's. */

const MODEL_ID = process.env.VERTEX_CHECK_MODEL || 'gemini-3-flash-preview';
const LOCATION = 'global';
// Minimal thinking: with more, this prompt took 20-80 s on gemini-3-flash-preview; minimal answers in 2-3 s
const TIMEOUT_MS = 30_000;
const THINKING = { thinkingLevel: 'MINIMAL' };

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    subject: { type: 'STRING', description: 'Plain, specific subject line, under 70 characters, no clickbait, no emoji' },
    body: { type: 'STRING', description: 'The middle of the email only: no greeting, no sign-off, no footer; plain text; under 110 words' },
  },
  required: ['subject', 'body'],
};
const answerSchema = z.object({ subject: z.string().min(3).max(MAX_SUBJECT), body: z.string().min(20).max(MAX_BODY) });
const responseSchema = z.object({
  candidates: z.array(z.object({ content: z.object({ parts: z.array(z.object({ text: z.string().optional() })) }) })).min(1),
});

const PROMPT = `Write a short first email from Vikram, founder of Mirrae, to a UK online fashion store.
Mirrae is a Shopify app: a "Try it on" button on product pages lets a shopper see a clothing item on their own photo.
It is new; there are no customer results to quote.

Write only the middle of the email: the greeting ("Hello <store> team,") and the sign-off ("Vikram") are added
separately, so do not write them. Outline: one sentence on what you noticed about their store (only from the facts);
one sentence on how a try-on could help their shoppers; offer to make a free preview of one of their products on a
model; end with one simple question.

Rules: British English. Plain text, no links, no lists, no bold. Under 120 words. Use ONLY the facts given; never
invent numbers, results, customers or compliments you cannot back up. The product counts are a small sample, so never
describe the size of their range (no "large", "wide", "extensive"). No pressure, no "quick call" demands, no
"I hope this finds you well". Do not add an unsubscribe line or footer (it is added separately).`;

/** The fixed opening and closing around the AI's middle part. */
export const frameBody = (storeName: string, middle: string) => `Hello ${storeName} team,\n\n${middle.trim()}\n\nVikram`;

export async function draftFirstEmail(facts: Record<string, unknown> & { store: string }): Promise<{ subject: string; body: string } | null> {
  try {
    const body = await vertexPost(
      vertexModelUrl(MODEL_ID, 'generateContent', LOCATION),
      {
        contents: [{ role: 'user', parts: [{ text: `${PROMPT}\n\nFacts (JSON):\n${JSON.stringify(facts)}` }] }],
        generationConfig: { temperature: 0.4, responseMimeType: 'application/json', responseSchema: RESPONSE_SCHEMA, thinkingConfig: THINKING },
      },
      TIMEOUT_MS
    );
    const text = responseSchema.parse(body).candidates[0].content.parts.find(part => part.text)?.text;
    const answer = answerSchema.parse(JSON.parse(text ?? 'null'));
    return { subject: answer.subject.trim(), body: frameBody(facts.store, answer.body) };
  } catch (error) {
    console.error('Outreach draft failed:', error instanceof Error ? error.message : error);
    return null;
  }
}
