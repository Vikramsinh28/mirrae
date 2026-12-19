import type { SizeChart } from '@/lib/store/size';
import { z } from 'zod';

import { vertexModelUrl, vertexPost } from './vertex-client';

/**
 * Cheap pre-flight check that both photos are usable, run BEFORE the paid try-on call.
 * Without it Vertex happily "tries on" a photo that contains no person and the shopper is charged for garbage.
 *
 * Uses a small Gemini vision model with structured JSON output (~5s). Verified by experiment on 2026-11-14:
 * `gemini-3-flash-preview` is the only text/vision Gemini this project can call (2.x models returned 404).
 * It is a preview model, so the id is configurable via VERTEX_CHECK_MODEL.
 *
 * Fails OPEN: if the checker is down or answers oddly, the try-on proceeds (an outage must not block merchants).
 */

const CHECK_MODEL_ID = process.env.VERTEX_CHECK_MODEL || 'gemini-3-flash-preview';
const CHECK_LOCATION = 'global';
const CHECK_TIMEOUT_MS = 20_000;
// A size suggestion is a bonus: the upload does not wait long for it.
const SIZE_TIMEOUT_MS = 8_000;

export type PhotoProblem = 'NO_PERSON' | 'MULTIPLE_PEOPLE' | 'PERSON_TOO_SMALL' | 'NOT_CLOTHING' | 'NO_SHOES_ON';

export interface PhotoCheckInput {
  personBase64: string;
  personContentType: string;
  garmentBase64: string;
  garmentContentType: string;
}

const personSchema = z.object({
  personCount: z.number(),
  torsoVisible: z.boolean(),
  isPhotoOfRealPerson: z.boolean(),
  shoesOnVisible: z.boolean().optional(),
});
const garmentSchema = z.object({ showsClothingItem: z.boolean(), isFootwear: z.boolean().optional() });

const PERSON_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    personCount: { type: 'INTEGER', description: 'Number of real people clearly visible in the foreground' },
    torsoVisible: {
      type: 'BOOLEAN',
      description: "The main person's shoulders and torso are visible (not only a face or a tiny distant figure)",
    },
    isPhotoOfRealPerson: {
      type: 'BOOLEAN',
      description: 'A photograph of a real person, not a drawing, a product-only image or a mannequin',
    },
    shoesOnVisible: {
      type: 'BOOLEAN',
      description:
        'The feet are inside the picture AND the main person is wearing shoes or sandals. False for bare feet, socks only, or feet out of the frame',
    },
  },
  required: ['personCount', 'torsoVisible', 'isPhotoOfRealPerson', 'shoesOnVisible'],
};
const GARMENT_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    showsClothingItem: {
      type: 'BOOLEAN',
      description:
        'The main subject is a clothing item, outfit or pair of shoes (worn by a model, on a mannequin, or on its own)',
    },
    isFootwear: { type: 'BOOLEAN', description: 'The item being sold is footwear: shoes, sandals, heels or boots' },
  },
  required: ['showsClothingItem', 'isFootwear'],
};

const generateResponseSchema = z.object({
  candidates: z.array(z.object({ content: z.object({ parts: z.array(z.object({ text: z.string().optional() })) }) })).min(1),
});

async function askJson<T>(
  prompt: string,
  image: { base64: string; contentType: string },
  responseSchema: object,
  parser: z.ZodType<T>,
  timeoutMs = CHECK_TIMEOUT_MS
): Promise<T> {
  const body = await vertexPost(
    vertexModelUrl(CHECK_MODEL_ID, 'generateContent', CHECK_LOCATION),
    {
      contents: [
        { role: 'user', parts: [{ text: prompt }, { inlineData: { mimeType: image.contentType, data: image.base64 } }] },
      ],
      generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema },
    },
    timeoutMs
  );

  const text = generateResponseSchema.parse(body).candidates[0].content.parts.find(part => part.text)?.text;
  return parser.parse(JSON.parse(text ?? 'null'));
}

function personProblemOf(person: z.infer<typeof personSchema>): PhotoProblem | null {
  if (person.personCount === 0 || !person.isPhotoOfRealPerson) return 'NO_PERSON';
  if (person.personCount > 1) return 'MULTIPLE_PEOPLE';
  if (!person.torsoVisible) return 'PERSON_TOO_SMALL';
  return null;
}

/**
 * The try-on model only swaps footwear that is already worn: on bare or hidden feet it returns the photo
 * unchanged, which the shopper would be charged for (checked against the model on 2026-12-18).
 */
function garmentProblemOf(
  person: z.infer<typeof personSchema>,
  garment: z.infer<typeof garmentSchema>
): PhotoProblem | null {
  if (!garment.showsClothingItem) return 'NOT_CLOTHING';
  return garment.isFootwear && person.shoesOnVisible === false ? 'NO_SHOES_ON' : null;
}

const askAboutPerson = (image: { base64: string; contentType: string }) =>
  askJson(
    'You are validating a photo for a virtual clothing try-on. Describe only what is visible about the people in it.',
    image,
    PERSON_RESPONSE_SCHEMA,
    personSchema
  );

/** Checks only the shopper photo (used right after upload, so the shopper hears about a bad photo at once). */
export async function findPersonProblem(image: { base64: string; contentType: string }): Promise<PhotoProblem | null> {
  try {
    return personProblemOf(await askAboutPerson(image));
  } catch (error) {
    console.warn('Photo pre-check unavailable, continuing without it', error instanceof Error ? error.message : error);
    return null;
  }
}

/** The first problem found (person photo first), or null when both photos look usable. */
export async function findPhotoProblem(input: PhotoCheckInput): Promise<PhotoProblem | null> {
  try {
    const [person, garment] = await Promise.all([
      askAboutPerson({ base64: input.personBase64, contentType: input.personContentType }),
      askJson(
        'You are validating a product photo for a virtual clothing try-on. Describe only what the main subject is.',
        { base64: input.garmentBase64, contentType: input.garmentContentType },
        GARMENT_RESPONSE_SCHEMA,
        garmentSchema
      ),
    ]);

    return personProblemOf(person) ?? garmentProblemOf(person, garment);
  } catch (error) {
    console.warn('Photo pre-check unavailable, continuing without it', error instanceof Error ? error.message : error);
    return null;
  }
}

const UNSURE = 'UNSURE';

/**
 * A rough guess, from the shopper's build in the photo, of which of the shop's sizes would fit. Never a
 * measurement. Null when it cannot tell or the model is unavailable; it never blocks an upload.
 */
export async function guessSize(image: { base64: string; contentType: string }, chart: SizeChart): Promise<string | null> {
  const sizes = chart.rows.map(row => row.size);

  try {
    const answer = await askJson(
      'A shopper wants a rough clothing size suggestion. Looking only at the body build of the person in the photo, ' +
        `which size in this shop's chart would most likely fit them? Chart (chest and waist in ${chart.unit}, weight in kg, ` +
        `each the largest a size fits): ${JSON.stringify(chart.rows)}. Answer ${UNSURE} if the person looks like a child, ` +
        'if very loose clothing or the pose hides their build, or if you cannot tell.',
      image,
      { type: 'OBJECT', properties: { size: { type: 'STRING', enum: [...sizes, UNSURE] } }, required: ['size'] },
      z.object({ size: z.string() }),
      SIZE_TIMEOUT_MS
    );
    return sizes.includes(answer.size) ? answer.size : null;
  } catch (error) {
    console.warn('Size suggestion unavailable', error instanceof Error ? error.message : error);
    return null;
  }
}
