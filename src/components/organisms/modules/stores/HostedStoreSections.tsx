'use client';

import { useState } from 'react';

import { LoadingScreen } from '@/components/atom/LoadingScreen';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useUpdateShop } from '@/hooks/useShops';
import { useStore } from '@/hooks/useStores';
import type { Shop } from '@/services/api/shops';

import { SizeChartCard } from './SizeChartCard';
import { StoreDesignCard } from './StoreDesignCard';
import { StoreProductsCard } from './StoreProductsCard';
import { StoreShareCard } from './StoreShareCard';

function LimitsCard({ shop }: { shop: Shop }) {
  const update = useUpdateShop(shop.id);
  const [name, setName] = useState(shop.name);
  const [cap, setCap] = useState(String(shop.dailyTryOnCap));

  const handleSave = (event: React.FormEvent) => {
    event.preventDefault();
    update.mutate({ name, dailyTryOnCap: Number(cap) });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Settings</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSave} className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <div className="grid gap-1.5">
            <Label htmlFor="store-settings-name">Shop name</Label>
            <Input id="store-settings-name" value={name} onChange={event => setName(event.target.value)} maxLength={80} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="store-settings-cap">Most try-ons per day</Label>
            <Input id="store-settings-cap" type="number" min={1} max={2000} value={cap} onChange={event => setCap(event.target.value)} />
          </div>
          <Button type="submit" isLoading={update.isPending} loadingText="Saving…">Save</Button>
        </form>
      </CardContent>
    </Card>
  );
}

/** Everything a merchant does with their Mirrae-hosted store: share it, fill it, design it. */
export function HostedStoreSections({ shop }: { shop: Shop }) {
  const { data: store, isLoading } = useStore(shop.id);

  if (isLoading) return <LoadingScreen message="Loading your store..." />;
  if (!store) return <p role="alert" className="text-destructive text-sm">Could not load your store. Please refresh the page.</p>;

  return (
    <>
      <StoreShareCard slug={store.slug} name={store.name} />
      <StoreProductsCard shopId={shop.id} products={store.products} />
      <StoreDesignCard shopId={shop.id} store={store} />
      <SizeChartCard shopId={shop.id} chart={store.config.sizeChart} />
      <LimitsCard key={shop.id} shop={shop} />
    </>
  );
}
