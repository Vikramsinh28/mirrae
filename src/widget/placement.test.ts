import { findInlineAnchor, isProductPage, parsePlacement, type AnchorDocument } from './placement';

describe('parsePlacement', () => {
  test('accepts the two placements', () => {
    expect(parsePlacement('floating')).toBe('floating');
    expect(parsePlacement('inline')).toBe('inline');
  });

  test.each([undefined, '', 'Inline', ' inline ', 'under', 'inline; x'])('falls back to floating for %p', value => {
    expect(parsePlacement(value)).toBe('floating');
  });
});

describe('isProductPage', () => {
  const page = (pathname: string, ogType?: string): Parameters<typeof isProductPage>[0] => ({
    pathname,
    metaContent: name => (name === 'og:type' ? ogType : undefined),
  });

  test.each(['/products/blue-shirt', '/en/products/blue-shirt', '/collections/shirts/products/blue-shirt', '/products/blue-shirt/'])(
    '%s is a product page',
    pathname => {
      expect(isProductPage(page(pathname))).toBe(true);
    }
  );

  test.each(['/', '/collections/all', '/pages/products-info', '/products', '/products/', '/cart', '/blogs/news/products-we-love'])(
    '%s is not a product page',
    pathname => {
      expect(isProductPage(page(pathname))).toBe(false);
    }
  );

  test('a page that says it is a product (og:type) counts, whatever its address', () => {
    expect(isProductPage(page('/widget-demo.html', 'product'))).toBe(true);
    expect(isProductPage(page('/widget-demo.html', 'website'))).toBe(false);
  });
});

describe('findInlineAnchor', () => {
  interface Fake {
    name: string;
    visible?: boolean;
    submit?: boolean;
  }
  const doc = (present: Record<string, Fake[]>): AnchorDocument<Fake> => ({
    queryAll: selector => present[selector] ?? [],
    isVisible: element => element.visible !== false,
    hasSubmit: form => form.submit !== false,
  });
  const FORM = 'form[action*="/cart/add"]';

  test("prefers the product form, so the button lands under the store's Buy buttons", () => {
    const found = findInlineAnchor(doc({ [FORM]: [{ name: 'form' }], 'button[name="add"]': [{ name: 'button' }] }));
    expect(found?.name).toBe('form');
  });

  test('skips a hidden form, and a form that has no submit button (such as the installments form)', () => {
    const found = findInlineAnchor(
      doc({ [FORM]: [{ name: 'hidden', visible: false }, { name: 'installments', submit: false }, { name: 'main' }] })
    );
    expect(found?.name).toBe('main');
  });

  test('falls back to a visible add-to-cart button when there is no usable product form', () => {
    expect(findInlineAnchor(doc({ [FORM]: [{ name: 'hidden', visible: false }], 'button[name="add"]': [{ name: 'button' }] }))?.name).toBe('button');
    expect(findInlineAnchor(doc({ '[data-add-to-cart]': [{ name: 'marked' }] }))?.name).toBe('marked');
  });

  test('does not use a hidden button either', () => {
    expect(findInlineAnchor(doc({ 'button[name="add"]': [{ name: 'button', visible: false }] }))).toBeNull();
  });

  test('finds nothing on a page without an add-to-cart button', () => {
    expect(findInlineAnchor(doc({}))).toBeNull();
  });
});
