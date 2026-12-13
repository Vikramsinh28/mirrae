/** Small pure rules used by src/proxy.ts, kept here so they can be unit tested. */

export const SIGN_IN_QUERY_PARAM = 'signin';
/** Where a signed-out visitor to a protected page is sent: the home page with the sign-in dialog open. */
export const SIGN_IN_REDIRECT_PATH = `/?${SIGN_IN_QUERY_PARAM}=1`;
/** A page that renders the branded 404 (the proxy rewrites unknown pages to it, with status 404). */
export const NOT_FOUND_PAGE_PATH = '/page-not-found';

const DEMO_PAGE_PATH = '/widget-demo.html';

/** The internal widget demo page is for developers: production serves it only when ENABLE_WIDGET_DEMO=true. */
export function isWidgetDemoBlocked(path: string, env: { NODE_ENV?: string; ENABLE_WIDGET_DEMO?: string }): boolean {
  return path === DEMO_PAGE_PATH && env.NODE_ENV === 'production' && env.ENABLE_WIDGET_DEMO !== 'true';
}

/**
 * www.<site> is a duplicate copy of <site>; send it to the bare address. Returns the host to redirect to,
 * or null when the request is not on the www host of the configured site.
 */
export function canonicalHostFor(requestHost: string, appUrl: string | undefined): string | null {
  if (!appUrl) return null;
  let appHost: string;
  try {
    appHost = new URL(appUrl).host;
  } catch {
    return null;
  }
  if (appHost.startsWith('localhost') || /^[\d.:]+$/.test(appHost)) return null;
  return requestHost.toLowerCase() === `www.${appHost}` ? appHost : null;
}

/** An API caller wants JSON; a browser asking for a page wants a page. */
export const isApiPath = (path: string): boolean => path === '/api' || path.startsWith('/api/');
