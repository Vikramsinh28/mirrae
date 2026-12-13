import { z } from 'zod';

import { vertexModelUrl, vertexPost } from '../vertex-client';

/** Gemini writes a short, plain summary of a lead from the facts we collected. Text only; the facts are public. */

const MODEL_ID = process.env.VERTEX_CHECK_MODEL || 'gemini-3-flash-preview';
const LOCATION = 'global';
const TIMEOUT_MS = 20_000;
const MAX_LENGTH = 600;

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    summary: { type: 'STRING', description: 'At most three short sentences: what the store sells, to whom, and anything notable' },
    fitNotes: { type: 'STRING', description: 'One or two sentences on how well a virtual clothing try-on fits this store, and why' },
  },
  required: ['summary', 'fitNotes'],
};
const answerSchema = z.object({ summary: z.string().max(MAX_LENGTH * 2), fitNotes: z.string().max(MAX_LENGTH * 2) });
const responseSchema = z.object({
  candidates: z.array(z.object({ content: z.object({ parts: z.array(z.object({ text: z.string().optional() })) }) })).min(1),
});

const PROMPT = `You research online fashion stores for Mirrae, a virtual try-on app (a shopper sees a clothing item on their own photo).
Use ONLY the facts below. Do not invent sales figures, catalogue sizes, people or anything else. If the facts are thin, say so.`;

/** Returns null when Gemini is unavailable or answers oddly; research still completes without a summary. */
export async function summariseResearch(facts: Record<string, unknown>): Promise<{ summary: string; fitNotes: string } | null> {
  try {
    const body = await vertexPost(
      vertexModelUrl(MODEL_ID, 'generateContent', LOCATION),
      {
        contents: [{ role: 'user', parts: [{ text: `${PROMPT}\n\nFacts (JSON):\n${JSON.stringify(facts)}` }] }],
        generationConfig: { temperature: 0.2, responseMimeType: 'application/json', responseSchema: RESPONSE_SCHEMA },
      },
      TIMEOUT_MS
    );
    const text = responseSchema.parse(body).candidates[0].content.parts.find(part => part.text)?.text;
    const answer = answerSchema.parse(JSON.parse(text ?? 'null'));
    return { summary: answer.summary.trim().slice(0, MAX_LENGTH), fitNotes: answer.fitNotes.trim().slice(0, MAX_LENGTH) };
  } catch (error) {
    console.error('Lead summary failed:', error instanceof Error ? error.message : error);
    return null;
  }
}
