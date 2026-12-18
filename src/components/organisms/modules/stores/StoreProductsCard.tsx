'use client';

import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useReloadStore } from '@/hooks/useStores';
import { shrinkImage } from '@/lib/store/shrink-image';
import { itemSizesSchema, parseSizeList } from '@/lib/store/sizes';
import { storesApi, type StoreProduct } from '@/services/api/stores';

import { StoreProductRow } from './StoreProductRow';

/** "red-kurta_02.jpg" becomes "red kurta 02": a starting name the merchant can change. */
const nameFromFile = (file: File) => file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim().slice(0, 80) || 'New item';

export function StoreProductsCard({ shopId, products }: { shopId: string; products: StoreProduct[] }) {
  const reload = useReloadStore(shopId);
  const [category, setCategory] = useState('');
  const [sizes, setSizes] = useState('');
  // Checked before any photo is sent: a bad value here would fail every upload as if the photos were bad.
  const sizesValid = itemSizesSchema.safeParse(parseSizeList(sizes)).success;
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [failed, setFailed] = useState<string[]>([]);

  const upload = async (files: File[]) => {
    setFailed([]);
    setProgress({ done: 0, total: files.length });
    // Oldest first in the list of files ends up last on the page, so go backwards to keep the chosen order.
    for (const [index, file] of [...files].reverse().entries()) {
      try {
        await storesApi.addProduct(shopId, await shrinkImage(file), { name: nameFromFile(file), category: category.trim() || undefined, sizes: sizes.trim() || undefined });
      } catch {
        setFailed(current => [...current, file.name]);
      }
      setProgress({ done: index + 1, total: files.length });
    }
    setProgress(null);
    await reload();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Your clothes ({products.length})</CardTitle>
        <CardDescription>
          Pick many photos at once. Clear photos work best: one garment, plain background, no text or watermark.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <div className="grid gap-1.5">
            <Label htmlFor="upload-category">Category for this batch (optional)</Label>
            <Input id="upload-category" value={category} onChange={event => setCategory(event.target.value)} placeholder="Kurtas, Dresses, Shirts…" maxLength={30} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="upload-sizes">Sizes for this batch (optional)</Label>
            <Input id="upload-sizes" value={sizes} onChange={event => setSizes(event.target.value)} placeholder="S, M, L, XL" aria-invalid={!sizesValid} />
          </div>
          <Button type="button" asChild disabled={progress !== null || !sizesValid}>
            <label className="cursor-pointer">
              {progress ? `Uploading ${progress.done}/${progress.total}…` : 'Upload photos'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                className="sr-only"
                disabled={progress !== null || !sizesValid}
                onChange={event => {
                  const files = Array.from(event.target.files ?? []);
                  event.target.value = '';
                  if (files.length) void upload(files);
                }}
              />
            </label>
          </Button>
        </div>

        {!sizesValid && (
          <p role="alert" className="text-destructive text-xs">Up to 12 sizes, each at most 12 letters, separated by commas.</p>
        )}

        {failed.length > 0 && (
          <p role="alert" className="text-destructive text-xs">Could not upload: {failed.join(', ')}</p>
        )}

        {products.length === 0 ? (
          <p className="text-text-muted text-xs">Nothing here yet. Upload your first photos.</p>
        ) : (
          <ul className="grid gap-3">
            {products.map(product => (
              <StoreProductRow key={product.id} shopId={shopId} product={product} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
