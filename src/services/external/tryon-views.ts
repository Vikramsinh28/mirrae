import { z } from 'zod';

import type { TryOnImage } from './tryon';
import { TryOnProviderError, vertexModelUrl, vertexPost } from './vertex-client';

/**
 * Extra camera angles (side, back) for a finished try-on, made with Gemini image editing on Vertex AI.
 * Gemini is NOT used for the try-on itself: in testing it redrew the photo or ignored the garment.
 * It is good at re-posing an existing result, but the back of a garment is invented from the front photo.
 *
 * Verified by experiment on 2026-11-14 with `gemini-2.5-flash-image` in the `global` location.
 */

const VIEWS_MODEL_ID = process.env.VERTEX_VIEWS_MODEL || 'gemini-2.5-flash-image';
// Where the model runs. Each location has its own image-generation quota (2 requests per minute per project, which
// cannot be raised on the global endpoint), so several locations give several quotas. Settable with
// VERTEX_VIEWS_LOCATIONS, e.g. "global,us-central1,us-east1". Unset means global only, as before. Keep regions in the
// United States: the privacy policy says photos are processed there; another region needs a policy change first.
const LOCATION_PATTERN = /^(global|[a-z]+-[a-z]+[0-9]+)$/;
const DEFAULT_LOCATIONS: readonly string[] = ['global'];

/** Reads the VERTEX_VIEWS_LOCATIONS setting; anything that is not a location name is dropped (it ends up in a URL). */
export function parseViewLocations(setting: string | undefined): string[] {
  const names = (setting ?? '')
    .split(',')
    .map(name => name.trim())
    .filter(name => LOCATION_PATTERN.test(name));
  const unique = [...new Set(names)];
  return unique.length > 0 ? unique : [...DEFAULT_LOCATIONS];
}

// Each view starts on the next location so calls spread out even when nothing is rate limited. One process serves
// all traffic (see CLAUDE.md), so a plain counter is enough.
let nextStartIndex = 0;

function inRotatedOrder(locations: readonly string[]): string[] {
  const start = nextStartIndex % locations.length;
  nextStartIndex = (nextStartIndex + 1) % locations.length;
  return [...locations.slice(start), ...locations.slice(0, start)];
}
// ~45s alone, up to ~90s under rate-limit pressure.
const DEFAULT_TIMEOUT_MS = 100_000;

export type ExtraView = 'side' | 'back';

const SCENE =
  'Image 1 is a photo of a person wearing an outfit. Image 2 is a product photo of the garment they are wearing. ' +
  'Create a realistic photo of the SAME person (same face, identity, skin tone, hair, body shape) wearing the SAME garment ' +
  '(exact color, fabric, pattern, fit and details from images 1 and 2), in the SAME place with the same lighting and background style, ';

const VIEW_PROMPTS: Record<ExtraView, string> = {
  side:
    SCENE +
    'but photographed from their left side, turned about 70 degrees away from the camera, full body visible. ' +
    'No text, no watermark.',
  back:
    SCENE +
    'but photographed from directly behind, back to the camera, full body visible. ' +
    'If the back of the garment is not visible in the inputs, invent a plain, plausible back consistent with the front design. ' +
    'No text, no watermark.',
};

const generateSchema = z.object({
  candidates: z
    .array(
      z.object({
        content: z.object({
          parts: z.array(z.object({ inlineData: z.object({ data: z.string(), mimeType: z.string() }).optional() })),
        }),
      })
    )
    .min(1),
});

export interface ExtraViewInput {
  view: ExtraView;
  /** The finished front try-on result. */
  frontImage: TryOnImage;
  /** The prepared garment photo, base64 JPEG/PNG without a data: prefix. */
  garmentBase64: string;
  garmentContentType: string;
}

const RATE_LIMITED_STATUS = 429;
// A new project's Gemini quota is low and extra views run in parallel, so a 429 is common: wait and retry.
// Waits between rounds: a round is one try in every location. With one location this is the old retry.
const DEFAULT_RETRY_DELAYS_MS = [4_000, 8_000];
const defaultSleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/** One request to the model, reported after it finishes so slow or rate-limited views can be diagnosed. */
export interface ExtraViewAttempt {
  /** 1 for the first request, 2 for the next one, and so on. */
  attempt: number;
  outcome: 'ok' | 'rate_limited' | 'error';
  /** The Vertex location this request went to. */
  location: string;
  /** HTTP status of the provider answer, when there was one. */
  status?: number;
  durationMs: number;
}

export interface ExtraViewOptions {
  timeoutMs?: number;
  /** Waits before each new round after every location said 429; empty means never start another round. */
  retryDelaysMs?: readonly number[];
  /** Locations to use; defaults to the VERTEX_VIEWS_LOCATIONS setting. */
  locations?: readonly string[];
  sleep?: (ms: number) => Promise<void>;
  /** Called after every attempt. An observer that throws never affects the view. */
  onAttempt?: (attempt: ExtraViewAttempt) => void;
}

async function requestExtraView(
  { view, frontImage, garmentBase64, garmentContentType }: ExtraViewInput,
  timeoutMs: number,
  location: string
): Promise<TryOnImage> {
  const body = await vertexPost(
    vertexModelUrl(VIEWS_MODEL_ID, 'generateContent', location),
    {
      contents: [
        {
          role: 'user',
          parts: [
            { text: VIEW_PROMPTS[view] },
            { inlineData: { mimeType: frontImage.contentType, data: Buffer.from(frontImage.bytes).toString('base64') } },
            { inlineData: { mimeType: garmentContentType, data: garmentBase64 } },
          ],
        },
      ],
      generationConfig: { responseModalities: ['IMAGE'] },
    },
    timeoutMs
  );

  const parsed = generateSchema.safeParse(body);
  const image = parsed.success
    ? parsed.data.candidates[0].content.parts.find(part => part.inlineData?.data)?.inlineData
    : undefined;
  if (!image) throw new TryOnProviderError('Try-on provider returned no image for this view');

  return { bytes: new Uint8Array(Buffer.from(image.data, 'base64')), contentType: image.mimeType };
}

function report(onAttempt: ExtraViewOptions['onAttempt'], attempt: ExtraViewAttempt): void {
  try {
    onAttempt?.(attempt);
  } catch {
    // Diagnostics must never break a view.
  }
}

export async function generateExtraView(
  input: ExtraViewInput,
  {
    timeoutMs = DEFAULT_TIMEOUT_MS,
    retryDelaysMs = DEFAULT_RETRY_DELAYS_MS,
    sleep = defaultSleep,
    onAttempt,
    locations = parseViewLocations(process.env.VERTEX_VIEWS_LOCATIONS),
  }: ExtraViewOptions = {}
): Promise<TryOnImage> {
  const order = inRotatedOrder(locations);
  let attempt = 0;
  for (let round = 0; ; round++) {
    let lastRateLimit: unknown;
    for (const location of order) {
      attempt += 1;
      const startedAt = Date.now();
      try {
        const image = await requestExtraView(input, timeoutMs, location);
        report(onAttempt, { attempt, outcome: 'ok', location, durationMs: Date.now() - startedAt });
        return image;
      } catch (error) {
        const status = error instanceof TryOnProviderError ? error.status : undefined;
        const rateLimited = status === RATE_LIMITED_STATUS;
        report(onAttempt, {
          attempt,
          outcome: rateLimited ? 'rate_limited' : 'error',
          ...(status === undefined ? {} : { status }),
          location,
          durationMs: Date.now() - startedAt,
        });
        // Only a rate limit is worth another location: it is that location's quota, not the request, that is full.
        if (!rateLimited) throw error;
        lastRateLimit = error;
      }
    }
    const delay = retryDelaysMs.at(round);
    if (delay === undefined) throw lastRateLimit;
    await sleep(delay);
  }
}
