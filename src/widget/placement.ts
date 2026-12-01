/**
 * Where the "Try it on" button goes. Floating is the default: a pill in a corner of the page. Inline puts a full-width
 * button right under the store's own Buy buttons, so it never covers anything. Inline only makes sense on a product
 * page (on a collection page there are many add-to-cart forms and we would pick the wrong one), and only when the
 * store's product form can be found; otherwise the widget falls back to floating.
 */

export type ButtonPlacement = 'floating' | 'inline';

export const DEFAULT_PLACEMENT: ButtonPlacement = 'floating';

const PLACEMENTS: readonly ButtonPlacement[] = ['floating', 'inline'];

export function parsePlacement(value: string | undefined): ButtonPlacement {
  return PLACEMENTS.find(placement => placement === value) ?? DEFAULT_PLACEMENT;
}

export interface PageLike {
  pathname: string;
  /** The content of <meta property="..."> or <meta name="...">, when there is one. */
  metaContent(name: string): string | undefined;
}

// /products/<handle> also under a language prefix or a collection (/en/products/x, /collections/a/products/x).
const PRODUCT_PATH = /(?:^|\/)products\/[^/]+/;

export function isProductPage(page: PageLike): boolean {
  return PRODUCT_PATH.test(page.pathname) || page.metaContent('og:type') === 'product';
}

export interface AnchorDocument<T> {
  queryAll(selector: string): T[];
  isVisible(element: T): boolean;
  /** Whether a form holds a button that submits it (a form with only hidden inputs is not the Buy form). */
  hasSubmit(form: T): boolean;
}

const PRODUCT_FORM = 'form[action*="/cart/add"]';
// Without a product form, the same buttons the cart helper looks for.
const BUTTON_FALLBACKS: readonly string[] = ['button[name="add"]', '[data-add-to-cart]'];

/**
 * The element the inline button is placed after, or null when the page has no usable add-to-cart button.
 * A theme can draw several forms that post to /cart/add (a hidden sticky copy, the installments form), so only a
 * visible form with a submit button counts, and the first such form wins.
 */
export function findInlineAnchor<T>(doc: AnchorDocument<T>): T | null {
  const form = doc.queryAll(PRODUCT_FORM).find(candidate => doc.isVisible(candidate) && doc.hasSubmit(candidate));
  if (form) return form;

  for (const selector of BUTTON_FALLBACKS) {
    const button = doc.queryAll(selector).find(candidate => doc.isVisible(candidate));
    if (button) return button;
  }
  return null;
}
