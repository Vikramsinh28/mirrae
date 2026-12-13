import { parseRobots, scanHomepage } from './page-scan';

const html = `<!doctype html><html><head><title>Daydress &amp; Co | Dresses</title>
<script src="https://cdn.shopify.com/s/files/theme.js"></script></head>
<body><a href="/pages/contact-us">Contact</a><a href="https://other.com/contact">x</a>
<a href="mailto:Info@Daydress.co.uk?subject=hi">Email us</a> hello@daydress.co.uk
<img src="logo@2x.png"> tracking@sentry.io owner.shop@gmail.com</body></html>`;

describe('scanHomepage', () => {
  test('finds Shopify, the title, a same-site contact page and only addresses the store would publish', () => {
    expect(scanHomepage(html, 'daydress.co.uk')).toEqual({
      isShopify: true,
      title: 'Daydress & Co | Dresses',
      emails: ['info@daydress.co.uk', 'hello@daydress.co.uk', 'owner.shop@gmail.com'],
      contactPath: '/pages/contact-us',
    });
  });

  test('a plain page is not Shopify and has nothing to offer', () => {
    expect(scanHomepage('<html><body>Hi</body></html>', 'a.co.uk')).toEqual({ isShopify: false, title: null, emails: [], contactPath: null });
  });

  test('accepts a contact link on www. or an absolute same-site address', () => {
    expect(scanHomepage('<a href="https://www.a.co.uk/contact?x=1">c</a>', 'a.co.uk').contactPath).toBe('/contact');
  });
});

describe('parseRobots', () => {
  const robots = `User-agent: *\nDisallow: /checkout\nDisallow: /*.json$\nAllow: /products.json\n\nUser-agent: BadBot\nDisallow: /`;

  test('follows the rules for every robot, longest match wins', () => {
    const allowed = parseRobots(robots);
    expect(allowed('/')).toBe(true);
    expect(allowed('/checkout/1')).toBe(false);
    expect(allowed('/cart.json')).toBe(false);
    expect(allowed('/products.json')).toBe(true);
  });

  test('a group naming us applies instead of the general one', () => {
    const allowed = parseRobots('User-agent: *\nDisallow:\n\nUser-agent: MirraeResearch\nDisallow: /');
    expect(allowed('/')).toBe(false);
  });

  test('no rules means everything is allowed', () => {
    expect(parseRobots('')('/anything')).toBe(true);
  });
});
