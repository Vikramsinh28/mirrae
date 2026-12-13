import { contactKindOf, normalizeCountry, normalizeDomain, normalizeEmail, platformOfDomain } from './leads';

describe('normalizeDomain', () => {
  test.each([
    ['https://www.Daydress.co.uk/products/frill-dress?variant=1', 'daydress.co.uk'],
    ['daydress.co.uk', 'daydress.co.uk'],
    ['  WWW.SIRPLUS.CO.UK/  ', 'sirplus.co.uk'],
    ['http://shop.palava.co', 'shop.palava.co'],
    ['palava.co.', 'palava.co'],
    ['https://brand.myshopify.com', 'brand.myshopify.com'],
  ])('%s becomes %s', (input, expected) => {
    expect(normalizeDomain(input)).toBe(expected);
  });

  test.each([
    ['', 'empty'],
    ['not a website', 'spaces'],
    ['localhost', 'no dot'],
    ['http://127.0.0.1', 'an IP address'],
    ['ftp://example.com', 'another scheme'],
    ['https://user:pw@example.com', 'credentials in the address'],
    ['example', 'no top-level domain'],
  ])('refuses %s (%s)', input => {
    expect(normalizeDomain(input)).toBeNull();
  });
});

describe('normalizeEmail', () => {
  test('trims and lower-cases a valid address', () => {
    expect(normalizeEmail('  Info@DayDress.co.uk ')).toBe('info@daydress.co.uk');
  });

  test.each(['', 'info', 'info@', '@daydress.co.uk', 'a b@c.com', 'info@localhost'])('refuses %p', input => {
    expect(normalizeEmail(input)).toBeNull();
  });
});

describe('contactKindOf', () => {
  test.each(['info@x.com', 'hello@x.com', 'contact@x.com', 'sales@x.com', 'enquiries@x.co.uk', 'customer.service@x.com', 'team@x.com'])(
    '%s is a business role address',
    email => expect(contactKindOf(email)).toBe('BUSINESS')
  );

  test.each(['bryony@x.com', 'j.smith@x.com'])('%s is a person', email => expect(contactKindOf(email)).toBe('PERSONAL'));
});

describe('normalizeCountry', () => {
  test.each([
    ['gb', 'GB'],
    [' UK ', 'GB'],
    ['ae', 'AE'],
  ])('%p becomes %p', (input, expected) => expect(normalizeCountry(input)).toBe(expected));

  test.each(['United Kingdom', 'G', 'G1', ''])('refuses %p', input => expect(normalizeCountry(input)).toBeNull());
});

describe('platformOfDomain', () => {
  test('a myshopify address is Shopify, anything else unknown', () => {
    expect(platformOfDomain('brand.myshopify.com')).toBe('SHOPIFY');
    expect(platformOfDomain('daydress.co.uk')).toBe('UNKNOWN');
  });
});
