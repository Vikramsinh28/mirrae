/** Try-on pricing and reservation rules shared by the service and the repository. */

export const VIEW_COUNT = { single: 1, multi: 3 } as const;

export const CREDITS_SINGLE_VIEW = 1;
// 3 views (front + side + back) cost 2 credits; if an extra view fails the shopper pays only 1.
export const CREDITS_FULL_SET = 2;

/** Credits a job costs when everything is delivered, from its stored view count. */
export const creditsForViewCount = (viewCount: number): number =>
  viewCount > VIEW_COUNT.single ? CREDITS_FULL_SET : CREDITS_SINGLE_VIEW;

/**
 * A job that is still running (or finished but not yet charged) holds its credits back from new jobs, so
 * several jobs started at once cannot all finish unpaid. A job silent for longer than this window stops
 * holding credits, so a crashed worker never locks a balance forever.
 */
export const RESERVATION_WINDOW_MS = 10 * 60 * 1000;

/** Why a try-on can be refused because of the photos; stored in TryOnJob.error and shown to merchants as a count. */
export const PHOTO_PROBLEM_CODES = ['NO_PERSON', 'MULTIPLE_PEOPLE', 'PERSON_TOO_SMALL', 'NOT_CLOTHING', 'NO_SHOES_ON'] as const;

/**
 * The side and back views are requested a little apart, not in the same instant: the image model's quota is
 * low, and two simultaneous calls were the ones that hit HTTP 429 together (measured 2026-11-24: 4 of 8 extra
 * views were rate limited, one failed outright). The wait is small compared with the ~10s a view takes.
 */
export const EXTRA_VIEW_STAGGER_MS = 3000;
