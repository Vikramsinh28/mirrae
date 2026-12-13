import { canonicalHostFor, isApiPath, isWidgetDemoBlocked } from './edge-rules';

describe('isWidgetDemoBlocked', () => {
  test('is blocked in production unless explicitly enabled', () => {
    expect(isWidgetDemoBlocked('/widget-demo.html', { NODE_ENV: 'production' })).toBe(true);
    expect(isWidgetDemoBlocked('/widget-demo.html', { NODE_ENV: 'production', ENABLE_WIDGET_DEMO: 'true' })).toBe(false);
  });

  test('stays open in development and test, and only for that one page', () => {
    expect(isWidgetDemoBlocked('/widget-demo.html', { NODE_ENV: 'development' })).toBe(false);
    expect(isWidgetDemoBlocked('/widget.js', { NODE_ENV: 'production' })).toBe(false);
  });
});

describe('canonicalHostFor', () => {
  test('sends www to the bare host of the app url', () => {
    expect(canonicalHostFor('www.mirrae.org', 'https://mirrae.org')).toBe('mirrae.org');
    expect(canonicalHostFor('WWW.Mirrae.org', 'https://mirrae.org')).toBe('mirrae.org');
  });

  test.each([
    ['mirrae.org', 'https://mirrae.org'],
    ['www.other.com', 'https://mirrae.org'],
    ['www.localhost:3000', 'http://localhost:3000'],
    ['www.mirrae.org', undefined],
    ['www.mirrae.org', 'not a url'],
    ['www.127.0.0.1', 'http://127.0.0.1:3000'],
  ])('leaves %s alone for app url %p', (host, appUrl) => {
    expect(canonicalHostFor(host, appUrl)).toBeNull();
  });
});

describe('isApiPath', () => {
  test.each([['/api', true], ['/api/shops', true], ['/apiary', false], ['/app', false]])('%s -> %s', (path, expected) => {
    expect(isApiPath(path)).toBe(expected);
  });
});
