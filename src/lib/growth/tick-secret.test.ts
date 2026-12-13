import { isTickAuthorised } from './tick-secret';

const SECRET = 'a'.repeat(40);

describe('isTickAuthorised', () => {
  test('accepts only the exact secret as a bearer token', () => {
    expect(isTickAuthorised(`Bearer ${SECRET}`, SECRET)).toBe(true);
    expect(isTickAuthorised(`Bearer ${SECRET}x`, SECRET)).toBe(false);
    expect(isTickAuthorised(SECRET, SECRET)).toBe(false);
    expect(isTickAuthorised(null, SECRET)).toBe(false);
  });

  test('refuses everything when no secret, or a short one, is set', () => {
    expect(isTickAuthorised('Bearer ', undefined)).toBe(false);
    expect(isTickAuthorised('Bearer short', 'short')).toBe(false);
  });
});
