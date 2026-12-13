import { notFound } from 'next/navigation';

/**
 * The proxy rewrites any unknown page address here. Calling notFound() renders app/not-found.tsx with status 404,
 * so a mistyped link shows a normal page instead of raw JSON.
 */
export default function PageNotFound(): never {
  notFound();
}
