import { slotOf, slotsClash } from './slot';

describe('slotOf (which part of the body an item covers)', () => {
  test.each([
    ['Ivory Satin Cowl Top', 'top'],
    ['Black Merino Turtleneck', 'top'],
    ['Crisp White Shirt', 'top'],
    ['Printed T-Shirts', 'top'],
    ['Indigo Skinny Jeans', 'bottom'],
    ['Leather Pencil Skirt', 'bottom'],
    ['Classic Denim Jacket', 'outer'],
    ['Tan Suede Bomber', 'outer'],
    ['Black Tuxedo Blazer', 'outer'],
    ['Emerald Slit Gown', 'full'],
    ['Midnight Sequin Saree', 'full'],
    ['Wine Velvet Lehenga', 'full'],
    ['Ivory Gold Sherwani', 'full'],
    ['Festive Kurta Set', 'full'],
    ['Linen Co-ord', 'full'],
    ['Red Stiletto Pumps', 'shoes'],
    ['White Leather Sneakers', 'shoes'],
  ])('reads %p as %s', (name, slot) => {
    expect(slotOf({ name })).toBe(slot);
  });

  test.each([
    ['Cotton Dress Shirt', 'top'],
    ['Grey Dress Trousers', 'bottom'],
    ['Oxford Dress Shoes', 'shoes'],
    ['Floral Shirt Dress', 'full'],
    ['Black Suit Trousers', 'bottom'],
    ['Banarasi Saree with Blouse', 'full'],
    ['Bridal Lehenga Choli', 'full'],
  ])('goes by what the item is, not every word in it: %p is %s', (name, slot) => {
    expect(slotOf({ name })).toBe(slot);
  });

  test.each([
    ['Kurta with Palazzo', 'full'],
    ['Top & Skirt', 'full'],
    ['Shirt and Trousers Combo', 'full'],
    ['Kurta Pyjama', 'full'],
    ['Dhoti Kurta', 'full'],
    ['Salwar Kameez', 'full'],
  ])('a top and a bottom sold together is a whole outfit: %p is %s', (name, slot) => {
    expect(slotOf({ name })).toBe(slot);
  });

  test.each([
    ['Slim Fit Trouser', 'bottom'],
    ['Cargo Pant', 'bottom'],
    ['Blue Jean', 'bottom'],
    ['Cotton Churidar', 'bottom'],
    ['Silk Salwar', 'bottom'],
    ['Stretch Jeggings', 'bottom'],
    ['Linen Culottes', 'bottom'],
    ['Faded Denims', 'bottom'],
    ['Cotton Kameez', 'top'],
    ['Mirror Work Sharara', 'full'],
    ['Festive Gharara', 'full'],
    ['Navratri Ghagra', 'full'],
    ['Bridal Lehnga', 'full'],
    ['Fleece Tracksuit', 'full'],
    ['Denim Dungarees', 'full'],
    ['Denim Shirt', 'top'],
    ['Cargo Shirt', 'top'],
    ['High Top Sneakers', 'shoes'],
  ])('knows the names shops use: %p is %s', (name, slot) => {
    expect(slotOf({ name })).toBe(slot);
  });

  test('a category of sets means whole outfits', () => {
    expect(slotOf({ name: 'Anaya Yellow Floral', category: 'Kurta Sets' })).toBe('full');
  });

  test('falls back on the category when the name does not say', () => {
    expect(slotOf({ name: 'Champagne Sequin Mini', category: 'Dresses' })).toBe('full');
    expect(slotOf({ name: 'The Riviera', category: 'Bottoms' })).toBe('bottom');
  });

  test.each([
    ['Noor', 'Men'],
    ['Noor', 'Tops & Jackets'],
    ['Silk Scarf', null],
  ])('does not guess for %p in %p', (name, category) => {
    expect(slotOf({ name, category })).toBeNull();
  });
});

describe('slotsClash (would adding this replace something already on)', () => {
  test.each([
    ['top', 'full'],
    ['top', 'top'],
    ['bottom', 'full'],
    ['bottom', 'bottom'],
    ['full', 'top'],
    ['full', 'bottom'],
    ['full', 'outer'],
    ['outer', 'top'],
    ['outer', 'full'],
    ['shoes', 'shoes'],
  ] as const)('after %s, %s is not offered', (on, next) => {
    expect(slotsClash(on, next)).toBe(true);
  });

  test.each([
    ['top', 'bottom'],
    ['top', 'outer'],
    ['top', 'shoes'],
    ['bottom', 'top'],
    ['bottom', 'outer'],
    ['outer', 'bottom'],
    ['full', 'shoes'],
    ['shoes', 'full'],
  ] as const)('after %s, %s can be added', (on, next) => {
    expect(slotsClash(on, next)).toBe(false);
  });
});
