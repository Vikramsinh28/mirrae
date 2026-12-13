import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Page not found | Mirrae',
  robots: { index: false },
};

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-site-paper px-6 text-center text-site-ink">
      <p className="text-sm font-medium uppercase tracking-widest text-site-muted">Error 404</p>
      <h1 className="mt-4 text-4xl font-semibold sm:text-5xl">We can&apos;t find that page</h1>
      <p className="mt-4 max-w-md text-base text-site-ink-2">
        The address may be mistyped, or the page may have moved. Head back to the home page and try again.
      </p>
      <Link
        href="/"
        className="mt-8 inline-flex min-h-11 items-center rounded-full bg-site-forest px-6 text-sm font-semibold text-site-paper transition-colors hover:bg-site-forest-deep"
      >
        Back to Mirrae
      </Link>
    </main>
  );
}
