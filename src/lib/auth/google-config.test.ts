import { isGoogleSignInConfigured, readGoogleClientId } from './google-config';

describe('Google sign-in configuration', () => {
  test.each([undefined, '', '   '])('treats %p as not configured', value => {
    expect(readGoogleClientId(value)).toBe('');
    expect(isGoogleSignInConfigured(readGoogleClientId(value))).toBe(false);
  });

  test('a real client id is configured, and is trimmed', () => {
    expect(readGoogleClientId(' 123-abc.apps.googleusercontent.com ')).toBe('123-abc.apps.googleusercontent.com');
    expect(isGoogleSignInConfigured('123-abc.apps.googleusercontent.com')).toBe(true);
  });
});
