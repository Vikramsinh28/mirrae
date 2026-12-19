import { whatsappOrderLink } from './whatsapp';

const messageOf = (link: string) => decodeURIComponent(new URL(link).search.slice('?text='.length));
const STORE = 'https://mirrae.org/s/riya';

describe('whatsappOrderLink', () => {
  test('writes one item on one line, with its size under it', () => {
    const link = whatsappOrderLink('+919876543210', { name: 'Satin Dress', priceLabel: '₹3,499', size: 'M' }, STORE);

    expect(link.startsWith('https://wa.me/919876543210?text=')).toBe(true);
    expect(messageOf(link)).toBe(`Hi! I want to order: Satin Dress (₹3,499)\nSize: M\n${STORE}`);
  });

  test('lists every item of a combined look with its own price and size', () => {
    const link = whatsappOrderLink('+919876543210', { name: 'Cowl Top', priceLabel: '₹1,799', size: 'S' }, STORE, [
      { name: 'Pencil Skirt', priceLabel: '₹2,699', size: '28' },
      { name: 'Scarf' },
    ]);

    expect(messageOf(link)).toBe(
      `Hi! I want to order:\n1. Cowl Top (₹1,799) - Size: S\n2. Pencil Skirt (₹2,699) - Size: 28\n3. Scarf\n${STORE}`
    );
  });
});
