'use client';

import { Eye, EyeOff, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useDeleteProduct, useUpdateProduct } from '@/hooks/useStores';
import { itemSizesSchema, keepSoldOut, parseSizeList } from '@/lib/store/sizes';
import type { ProductChanges, StoreProduct } from '@/services/api/stores';

type TextField = 'name' | 'priceLabel' | 'category';

const FIELDS: { field: TextField; label: string; placeholder: string; maxLength: number }[] = [
  { field: 'name', label: 'Name', placeholder: 'Name', maxLength: 80 },
  { field: 'priceLabel', label: 'Price', placeholder: '₹999', maxLength: 20 },
  { field: 'category', label: 'Category', placeholder: 'Category', maxLength: 30 },
];

export function StoreProductRow({ shopId, product }: { shopId: string; product: StoreProduct }) {
  const update = useUpdateProduct(shopId);
  const remove = useDeleteProduct(shopId);

  // What was last sent per box: the list may not have reloaded yet when the merchant edits again.
  const sent = useRef<Partial<Record<TextField, string>>>({});

  const [sizeError, setSizeError] = useState<string | null>(null);
  // What the merchant has set, ahead of the list reloading: a second tap must not undo the first.
  const [{ sizes, soldOut }, setStock] = useState({ sizes: product.sizes, soldOut: product.soldOutSizes });

  const sendStock = (next: { sizes: string[]; soldOut: string[] }, changes: ProductChanges) => {
    const before = { sizes, soldOut };
    setStock(next);
    update.mutate({ productId: product.id, changes }, { onError: () => setStock(before) });
  };

  const saveSizes = (input: HTMLInputElement) => {
    const typed = parseSizeList(input.value);
    if (!itemSizesSchema.safeParse(typed).success) {
      setSizeError('Up to 12 sizes, each at most 12 letters, separated by commas.');
      return;
    }
    setSizeError(null);
    if (typed.join() === sizes.join()) return;
    sendStock({ sizes: typed, soldOut: keepSoldOut(typed, soldOut) }, { sizes: typed });
  };

  const toggleSoldOut = (size: string) => {
    const next = soldOut.includes(size) ? soldOut.filter(other => other !== size) : [...soldOut, size];
    sendStock({ sizes, soldOut: next }, { soldOutSizes: next });
  };

  // Saved when the merchant leaves the box, only if it changed; an empty name is put back.
  const save = (field: TextField, input: HTMLInputElement) => {
    const value = input.value.trim();
    if (value === (sent.current[field] ?? product[field] ?? '')) return;
    if (field === 'name' && !value) {
      input.value = product.name;
      return;
    }
    sent.current = { ...sent.current, [field]: value };
    update.mutate(
      { productId: product.id, changes: { [field]: value } },
      {
        onError: () => {
          sent.current = { ...sent.current, [field]: undefined };
          input.value = product[field] ?? '';
        },
      }
    );
  };

  return (
    <li className={`flex gap-3 rounded-lg border p-2 ${product.hidden ? 'opacity-60' : ''}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- signed storage links change on every load */}
      <img src={product.imageUrl} alt={product.name} className="h-24 w-18 shrink-0 rounded-md object-cover" loading="lazy" />
      <div className="grid flex-1 content-start gap-2 sm:grid-cols-3">
        {FIELDS.map(({ field, label, placeholder, maxLength }) => (
          <Input
            key={field}
            aria-label={`${label} of ${product.name}`}
            defaultValue={product[field] ?? ''}
            placeholder={placeholder}
            maxLength={maxLength}
            onBlur={event => save(field, event.target)}
          />
        ))}
        <div className="grid gap-1.5 sm:col-span-3">
          <Input
            aria-label={`Sizes of ${product.name}`}
            defaultValue={product.sizes.join(', ')}
            placeholder="Sizes: S, M, L (leave empty if not needed)"
            onBlur={event => saveSizes(event.target)}
          />
          {sizeError && <p role="alert" className="text-destructive text-xs">{sizeError}</p>}
          {sizes.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {sizes.map(size => {
                const isSoldOut = soldOut.includes(size);
                return (
                  <button
                    key={size}
                    type="button"
                    aria-pressed={isSoldOut}
                    aria-label={`Size ${size} of ${product.name} is ${isSoldOut ? 'sold out' : 'available'}`}
                    disabled={update.isPending}
                    onClick={() => toggleSoldOut(size)}
                    className={`rounded-full border px-2.5 py-1 text-xs font-medium ${isSoldOut ? 'text-text-muted line-through' : 'bg-foreground text-background'}`}
                  >
                    {size}
                  </button>
                );
              })}
              <span className="text-text-muted text-xs">Tap a size when it sells out.</span>
            </div>
          )}
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={product.hidden ? `Show ${product.name}` : `Hide ${product.name}`}
          onClick={() => update.mutate({ productId: product.id, changes: { hidden: !product.hidden } })}
        >
          {product.hidden ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={`Delete ${product.name}`}
          onClick={() => window.confirm(`Delete "${product.name}"? This cannot be undone.`) && remove.mutate(product.id)}
        >
          <Trash2 className="size-4" />
        </Button>
      </div>
    </li>
  );
}
