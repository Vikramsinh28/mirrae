import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';

import { StoreClient } from '@/components/store/StoreClient';
import { isValidSlug } from '@/lib/store/slug';
import { StoreService } from '@/services/internal/store';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ slug: string }> };

// The title and the page both need the store: read it once per request.
const loadStore = cache(async (slug: string) => (isValidSlug(slug) ? StoreService.getPublic(slug) : null));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const store = await loadStore((await params).slug);
  if (!store) return { title: 'Store not found' };

  // What WhatsApp shows under the link
  const title = `${store.name} · try it on`;
  const description = store.config.tagline;
  const image = store.coverUrl ?? store.products[0]?.imageUrl ?? store.logoUrl;
  return {
    title,
    description,
    openGraph: { title, description, type: 'website', siteName: store.name, ...(image ? { images: [image] } : {}) },
  };
}

export default async function HostedStorePage({ params }: Props) {
  const store = await loadStore((await params).slug);
  if (!store) notFound();

  const { publicKey, ...page } = store;
  return <StoreClient store={page} publicKey={publicKey} />;
}
