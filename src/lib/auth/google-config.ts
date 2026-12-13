/**
 * The Google OAuth client id is a NEXT_PUBLIC_ value, so it is written into the browser bundle when the app is
 * built. A build made without it ships an empty id. The Google login hook throws on an empty id, which used to
 * replace the whole page with "Application error" the moment someone opened the sign-in dialog.
 */
export function readGoogleClientId(value: string | undefined): string {
  return value?.trim() ?? '';
}

export const GOOGLE_CLIENT_ID = readGoogleClientId(process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID);

export const isGoogleSignInConfigured = (clientId: string = GOOGLE_CLIENT_ID): boolean => clientId.length > 0;
