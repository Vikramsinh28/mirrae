'use client';

import { useState } from 'react';

import { StoreFront } from '@/components/store/StoreFront';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useSaveDesign } from '@/hooks/useStores';
import { storeConfigPatchSchema, type StoreConfigPatch, type StoreSettings } from '@/lib/store/config';
import type { OwnStore } from '@/services/api/stores';

import { StoreDesignForm } from './StoreDesignForm';

/** What would actually change if saved: checked and tidied the same way the server does it. */
function pendingChanges(saved: StoreSettings, edits: Partial<StoreSettings>): { patch: StoreConfigPatch | null; error: string | null } {
  if (Object.keys(edits).length === 0) return { patch: null, error: null };

  const parsed = storeConfigPatchSchema.safeParse(edits);
  if (!parsed.success) return { patch: null, error: parsed.error.issues[0].message };

  const changed = Object.entries(parsed.data).filter(([field, value]) => saved[field as keyof StoreSettings] !== value);
  return { patch: changed.length ? (Object.fromEntries(changed) as StoreConfigPatch) : null, error: null };
}

export function StoreDesignCard({ shopId, store }: { shopId: string; store: OwnStore }) {
  const save = useSaveDesign(shopId);
  const [edits, setEdits] = useState<Partial<StoreSettings>>({});
  const draft = { ...store.config, ...edits };
  const { patch, error } = pendingChanges(store.config, edits);
  const preview = { ...store, config: draft, open: true, products: store.products.filter(product => !product.hidden) };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Design your store</CardTitle>
        <CardDescription>Changes show in the preview right away. Customers see them after you save.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6 lg:grid-cols-[1fr_375px]">
        <div className="grid content-start gap-5">
          <StoreDesignForm shopId={shopId} store={store} draft={draft} onChange={change => setEdits(current => ({ ...current, ...change }))} />
          {error && <p role="alert" className="text-destructive text-xs">{error}</p>}
          <div className="bg-card sticky bottom-0 flex gap-2 py-3">
            <Button type="button" disabled={!patch} isLoading={save.isPending} loadingText="Saving…" onClick={() => patch && save.mutate(patch)}>
              Save design
            </Button>
            {patch && (
              <Button type="button" variant="ghost" onClick={() => setEdits({})}>
                Undo changes
              </Button>
            )}
          </div>
        </div>

        <div className="lg:sticky lg:top-20 lg:self-start">
          <p className="text-text-muted mb-2 text-xs">Phone preview</p>
          <div className="mx-auto h-[680px] w-full max-w-[375px] overflow-y-auto rounded-[32px] border-8 border-neutral-900" aria-label="Store preview">
            <StoreFront store={preview} preview />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
