/** The web addresses hosted store pages are served from: ours. Worked out when asked, so a domain change needs no data change. */
export function hostedOrigins(): string[] {
  const local = process.env.NODE_ENV === 'production' ? [] : ['http://localhost:3000'];
  try {
    return [new URL(process.env.NEXT_PUBLIC_APP_URL ?? '').origin, ...local];
  } catch {
    return local;
  }
}
