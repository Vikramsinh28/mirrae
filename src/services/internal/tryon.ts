import {
  deleteObject,
  generateDownloadUrl,
  objectExists,
  putObject,
} from '@/services/external/aws/s3';
import { runTryOn, type TryOnImage } from '@/services/external/tryon';
import { findPhotoProblem, type PhotoProblem } from '@/services/external/tryon-check';
import { generateExtraView, type ExtraView, type ExtraViewAttempt } from '@/services/external/tryon-views';
import {
  CREDITS_FULL_SET,
  CREDITS_SINGLE_VIEW,
  creditsForViewCount,
  EXTRA_VIEW_STAGGER_MS,
  VIEW_COUNT,
} from '@/lib/constants/tryon';
import { getBucketName } from '@/services/internal/files/file-upload/file-upload-config';
import * as repo from '@/services/repositories/tryon-job';
import { CreditService } from './credit';
import { prepareTryOnImage, type PreparedTryOnImage } from './tryon-image';

const EXTRA_VIEWS: readonly ExtraView[] = ['side', 'back'];

const JOB_TTL_MS = 24 * 60 * 60 * 1000;
const STALE_JOB_MS = 3 * 60 * 1000;
const MAX_RESULT_BYTES = 16 * 1024 * 1024;
const MAX_INPUT_BYTES = 20 * 1024 * 1024;
const INPUT_DOWNLOAD_TIMEOUT_MS = 15_000;
// A claimed charge that cannot be paid from the plan is a free try-on, so a passing database error gets one more try
const PLAN_CHARGE_ATTEMPTS = 2;
const GENERIC_FAILURE = 'Try-on failed. You have not been charged.';

// Stored in TryOnJob.error as the problem code; mapped to these messages when the status is read, so no
// internal error text can ever reach the shopper.
export const PHOTO_PROBLEM_MESSAGES: Record<PhotoProblem, string> = {
  NO_PERSON:
    "We couldn't find a person in your photo. Upload a clear photo of yourself, standing and facing the camera. You have not been charged.",
  MULTIPLE_PEOPLE:
    'Your photo has more than one person in it. Upload a photo with only you in it. You have not been charged.',
  PERSON_TOO_SMALL:
    'You are too small or cut off in your photo. Upload a photo that shows at least your shoulders and torso. You have not been charged.',
  NOT_CLOTHING:
    "The product image doesn't show a piece of clothing. Upload a clear photo of the garment. You have not been charged.",
  NO_SHOES_ON:
    'To try on footwear, upload a full-length photo where you are already wearing shoes and both feet are visible. You have not been charged.',
};

const isPhotoProblem = (value: string | null): value is PhotoProblem =>
  value !== null && Object.hasOwn(PHOTO_PROBLEM_MESSAGES, value);

// The code goes along with a photo problem so the widget can word it in the shopper's language.
const failedStatus = (storedError: string | null) =>
  isPhotoProblem(storedError)
    ? { status: 'failed' as const, error: PHOTO_PROBLEM_MESSAGES[storedError], problem: storedError }
    : { status: 'failed' as const, error: GENERIC_FAILURE };

class PhotoRejectedError extends Error {
  constructor(readonly problem: PhotoProblem) {
    super(`Photo rejected: ${problem}`);
    this.name = 'PhotoRejectedError';
  }
}

export type TryOnViews = keyof typeof VIEW_COUNT;

export type CreateJobResult =
  | { ok: true; jobId: string }
  | { ok: false; reason: 'CONSENT_REQUIRED' | 'INVALID_KEY' | 'INSUFFICIENT_CREDITS' | 'DAILY_CAP_REACHED' };

export type TryOnStatusResult =
  | { status: 'queued' | 'processing' }
  | {
      status: 'done';
      resultUrl: string;
      sideUrl?: string;
      backUrl?: string;
      viewCount: number;
      /** True while side/back views are still being generated. */
      extrasPending: boolean;
    }
  | { status: 'failed'; error: string; problem?: PhotoProblem };

interface FrontViewResult {
  image: TryOnImage;
  garment: PreparedTryOnImage;
}

type ProcessableJob = NonNullable<Awaited<ReturnType<typeof repo.findTryOnJob>>>;

export interface StorefrontOwner {
  shopId: string;
  sessionId: string;
}

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Account keys look like tryon/<kind>/<anything>/<userId>/<file>; storefront keys like
 * tryon/<kind>/<shopId>/<sessionId>/<file>. The two never match each other, so a shopper cannot use a
 * merchant's photo and one shopper cannot use another shopper's.
 */
const isOwnedKey = (key: string, kind: 'person' | 'product', userId: number, storefront?: StorefrontOwner) =>
  (storefront
    ? new RegExp(`^tryon/${kind}/${escapeRegExp(storefront.shopId)}/${escapeRegExp(storefront.sessionId)}/[^/]+$`)
    : new RegExp(`^tryon/${kind}/[^/]+/${userId}/[^/]+$`)
  ).test(key);

const privateBucket = () => getBucketName('private');

const signedUrl = async (key: string) => (await generateDownloadUrl(privateBucket(), key)).downloadUrl;

const signedUrlOrUndefined = async (key: string | null) => (key ? signedUrl(key) : undefined);


/** Downloads one stored photo and normalises it (orientation, bars, size, JPEG) for the provider. */
async function loadPreparedImage(key: string): Promise<PreparedTryOnImage> {
  const response = await fetch(await signedUrl(key), { signal: AbortSignal.timeout(INPUT_DOWNLOAD_TIMEOUT_MS) });
  if (!response.ok) throw new Error('Could not read input image');

  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength > MAX_INPUT_BYTES) throw new Error('Input image too large');
  return prepareTryOnImage(bytes);
}

function assertValidResultImage({ bytes, contentType }: TryOnImage) {
  if (!contentType.startsWith('image/') || bytes.byteLength === 0) throw new Error('Result is not an image');
  if (bytes.byteLength > MAX_RESULT_BYTES) throw new Error('Result image too large');
}

async function deleteShopperPhoto(key: string) {
  try {
    await deleteObject(privateBucket(), key);
  } catch (error) {
    // Lifecycle rule on tryon/ (24h) is the backstop
    console.error('Failed to delete shopper photo', { key, error });
  }
}

/**
 * Pays from the shop's plan, trying twice: the job's charge is already claimed, so giving up means a free try-on.
 * The plan transaction is all-or-nothing, so a retry after a failure can never spend the allowance twice.
 * Returns the part left for bought credits, or null when both attempts failed (logged for manual reconciling).
 */
async function payFromPlanWithRetry(jobId: string, shopId: string, amount: number): Promise<number | null> {
  for (let attempt = 1; attempt <= PLAN_CHARGE_ATTEMPTS; attempt += 1) {
    try {
      return await repo.payFromShopPlan(jobId, shopId, amount);
    } catch (error) {
      if (attempt === PLAN_CHARGE_ATTEMPTS) {
        console.error('Try-on plan charge failed after successful generation', { jobId, error });
      }
    }
  }
  return null;
}

async function chargeOnce(job: { id: string; userId: number; shopId: string | null }, amount: number) {
  if (!(await repo.claimJobCharge(job.id))) return;

  // A shop's monthly plan pays first; only what it does not cover comes from the owner's bought credits.
  const fromCredits = job.shopId ? await payFromPlanWithRetry(job.id, job.shopId, amount) : amount;
  if (fromCredits === null || fromCredits <= 0) return;

  const charge = await CreditService.deductCredits({
    userId: job.userId,
    amount: fromCredits,
    operation: 'TRYON',
    objectId: job.id,
    description: 'Virtual try-on',
  });
  if (!charge.success) {
    // Result is still delivered; reconcile manually via the logged job id
    console.warn('Try-on charge failed after successful generation', { jobId: job.id, error: charge.error });
  }
}

/**
 * Generates and stores the front view. Never throws: on any failure the job is marked failed (never charged)
 * and null is returned. The shopper photo is always deleted here, before any slow extra view starts.
 */
async function generateFrontView(job: ProcessableJob): Promise<FrontViewResult | null> {
  try {
    const [person, garment] = await Promise.all([
      loadPreparedImage(job.personImageKey),
      loadPreparedImage(job.productImageKey),
    ]);

    const problem = await findPhotoProblem({
      personBase64: person.base64,
      personContentType: person.contentType,
      garmentBase64: garment.base64,
      garmentContentType: garment.contentType,
    });
    if (problem) throw new PhotoRejectedError(problem);

    const frontStartedAt = Date.now();
    const { image } = await runTryOn({ personImageBase64: person.base64, productImageBase64: garment.base64 });
    logTiming('tryon_front_view', { jobId: job.id, durationMs: Date.now() - frontStartedAt });
    assertValidResultImage(image);
    const { key } = await putObject('TryOnResult', 'u', job.userId, image.contentType, image.bytes);

    const isSingleView = job.viewCount === VIEW_COUNT.single;
    if (!(await repo.markJobDone(job.id, key, isSingleView))) {
      // Job was failed as stale while we worked: discard the result, never charge
      await deleteObject(privateBucket(), key).catch(() => undefined);
      return null;
    }
    return { image, garment };
  } catch (error) {
    if (error instanceof PhotoRejectedError) {
      await repo.markJobFailed(job.id, error.problem);
    } else {
      console.error('Try-on job failed', { jobId: job.id, error });
      await repo.markJobFailed(job.id, GENERIC_FAILURE);
    }
    return null;
  } finally {
    await deleteShopperPhoto(job.personImageKey);
  }
}

/** One JSON line per step in the server log (search for the event name), to tell a slow model from a rate limit. */
function logTiming(event: string, fields: Record<string, unknown>): void {
  console.info(JSON.stringify({ event, ...fields }));
}

function logExtraViewTiming(
  jobId: string,
  view: ExtraView,
  delivered: boolean,
  totalMs: number,
  attempts: readonly ExtraViewAttempt[]
): void {
  const last = attempts.at(-1);
  logTiming('tryon_extra_view', {
    jobId,
    view,
    delivered,
    attempts: attempts.length,
    rateLimited: attempts.filter(attempt => attempt.outcome === 'rate_limited').length,
    ...(last ? { lastAttemptMs: last.durationMs, lastLocation: last.location } : {}),
    ...(last?.status === undefined ? {} : { lastStatus: last.status }),
    totalMs,
  });
}

const sleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

/** Best effort: one extra view failing never fails the job. Returns whether the view was delivered. */
async function generateOneExtraView(job: ProcessableJob, view: ExtraView, front: FrontViewResult): Promise<boolean> {
  const startedAt = Date.now();
  const attempts: ExtraViewAttempt[] = [];
  let delivered = false;
  try {
    const extra = await generateExtraView(
      {
        view,
        frontImage: front.image,
        garmentBase64: front.garment.base64,
        garmentContentType: front.garment.contentType,
      },
      { onAttempt: attempt => void attempts.push(attempt) }
    );
    assertValidResultImage(extra);
    const { key } = await putObject('TryOnResult', 'u', job.userId, extra.contentType, extra.bytes);
    await repo.saveExtraView(job.id, view, key);
    delivered = true;
    return true;
  } catch (error) {
    console.error('Try-on extra view failed', { jobId: job.id, view, error });
    return false;
  } finally {
    logExtraViewTiming(job.id, view, delivered, Date.now() - startedAt, attempts);
  }
}

async function generateExtraViews(job: ProcessableJob, front: FrontViewResult): Promise<number> {
  const results = await Promise.all(
    EXTRA_VIEWS.map(async (view, index) => {
      if (index > 0) await sleep(index * EXTRA_VIEW_STAGGER_MS);
      return generateOneExtraView(job, view, front);
    })
  );
  try {
    await repo.settleExtras(job.id);
  } catch (error) {
    // Unsettled means the charge claim cannot succeed: the shopper keeps the views for free (accepted).
    console.error('Failed to settle try-on extra views', { jobId: job.id, error });
  }
  return results.filter(Boolean).length;
}

async function buildStatus(job: ProcessableJob): Promise<TryOnStatusResult> {
  const staleBefore = new Date(Date.now() - STALE_JOB_MS);

  if (job.status === 'DONE' && job.resultImageKey) {
    const [resultUrl, sideUrl, backUrl] = await Promise.all([
      signedUrl(job.resultImageKey),
      signedUrlOrUndefined(job.sideImageKey),
      signedUrlOrUndefined(job.backImageKey),
    ]);
    // A crashed worker leaves extras unsettled forever: stop reporting them as pending once the job is stale.
    const extrasPending = job.viewCount > VIEW_COUNT.single && !job.extrasSettledAt && job.updatedAt >= staleBefore;
    return {
      status: 'done',
      resultUrl,
      ...(sideUrl ? { sideUrl } : {}),
      ...(backUrl ? { backUrl } : {}),
      viewCount: job.viewCount,
      extrasPending,
    };
  }
  if (job.status === 'FAILED') return failedStatus(job.error);

  if (job.updatedAt < staleBefore && (await repo.failStaleJob(job.id, staleBefore, GENERIC_FAILURE))) {
    return { status: 'failed', error: GENERIC_FAILURE };
  }
  return { status: job.status === 'QUEUED' ? 'queued' : 'processing' };
}

export class TryOnService {
  static async createJob(input: {
    userId: number;
    personImageKey: string;
    productImageKey: string;
    consent: boolean;
    views?: TryOnViews;
    /** Set for a storefront try-on: userId is the shop owner who pays, the keys belong to this shopper session. */
    storefront?: StorefrontOwner;
  }): Promise<CreateJobResult> {
    if (!input.consent) return { ok: false, reason: 'CONSENT_REQUIRED' };

    if (
      !isOwnedKey(input.personImageKey, 'person', input.userId, input.storefront) ||
      !isOwnedKey(input.productImageKey, 'product', input.userId, input.storefront)
    ) {
      return { ok: false, reason: 'INVALID_KEY' };
    }

    const bucket = privateBucket();
    const [personExists, productExists] = await Promise.all([
      objectExists(bucket, input.personImageKey),
      objectExists(bucket, input.productImageKey),
    ]);
    if (!personExists || !productExists) {
      return { ok: false, reason: 'INVALID_KEY' };
    }

    const viewCount = VIEW_COUNT[input.views ?? 'single'];
    const now = new Date();
    // Checks the balance, the credits held by this user's other running jobs and a store's daily cap, under a per-user lock.
    const created = await repo.createTryOnJobIfAffordable(
      {
        userId: input.userId,
        personImageKey: input.personImageKey,
        productImageKey: input.productImageKey,
        viewCount,
        consentAt: now,
        expiresAt: new Date(now.getTime() + JOB_TTL_MS),
        ...input.storefront,
      },
      creditsForViewCount(viewCount)
    );
    if (!created.ok) return { ok: false, reason: created.reason };
    return { ok: true, jobId: created.job.id };
  }

  /** Runs generation for a queued job. Never throws; failures mark the job failed without charging. */
  static async processJob(jobId: string): Promise<void> {
    if (!(await repo.claimQueuedJob(jobId))) return;

    const job = await repo.findTryOnJob(jobId);
    if (!job) return;

    const front = await generateFrontView(job);
    if (!front) return;

    // Known/accepted: a hard process crash between DONE and the charge below loses the charge.
    const extrasDelivered = job.viewCount > VIEW_COUNT.single ? await generateExtraViews(job, front) : 0;
    const fullSetDelivered = extrasDelivered === EXTRA_VIEWS.length;
    await chargeOnce(job, fullSetDelivered ? CREDITS_FULL_SET : CREDITS_SINGLE_VIEW);
  }

  static async getStatus(jobId: string, userId: number): Promise<TryOnStatusResult | null> {
    const job = await repo.findTryOnJobForUser(jobId, userId);
    return job ? buildStatus(job) : null;
  }

  /** Storefront shoppers can only read jobs their own session started on that shop. */
  static async getStatusForSession(
    jobId: string,
    shopId: string,
    sessionId: string
  ): Promise<TryOnStatusResult | null> {
    const job = await repo.findTryOnJobForSession(jobId, shopId, sessionId);
    return job ? buildStatus(job) : null;
  }
}
