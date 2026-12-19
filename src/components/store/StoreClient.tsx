'use client';

import { useRef, useState } from 'react';

import { contrastRatio, resolveTheme } from '@/lib/store/themes';
import { whatsappOrderLink } from '@/lib/store/whatsapp';
import type { LookChoice, MatchItem } from '@/widget/look';
import type { SizeChoice } from '@/widget/size-choice';
import { mountWidget } from '@/widget/ui';

import { SizeFinder } from './SizeFinder';
import { StoreFront } from './StoreFront';
import type { StoreFrontData, StoreFrontProduct } from './types';

/** The try-on dialog writes white on its main colour, so a pale accent is swapped for near-black. */
function dialogColor(store: StoreFrontData): string {
  const { accent } = resolveTheme(store.config);
  return contrastRatio(accent, '#ffffff') >= 4.5 ? accent : '#111111';
}

const toWidgetItem = (product: StoreFrontProduct): MatchItem => ({
  productId: product.id,
  name: product.name,
  imageUrl: product.imageUrl,
  category: product.category,
  sizes: product.sizes.map(label => ({ label, soldOut: product.soldOutSizes.includes(label) })),
});

/** The shop is told when a size is only a guess, so they confirm it before sending. */
const sizeLabel = ({ size, guessed }: SizeChoice) => (size && guessed ? `${size} (guessed from photo)` : size);

export function StoreClient({ store, publicKey }: { store: StoreFrontData; publicKey: string }) {
  const widget = useRef<ReturnType<typeof mountWidget> | null>(null);
  const [size, setSize] = useState<string | null>(null);
  const [finding, setFinding] = useState(false);
  const { sizeChart } = store.config;

  const tryOn = (product: StoreFrontProduct) => {
    const { config } = store;
    widget.current ??= mountWidget({
      publicKey,
      apiBase: window.location.origin,
      views: config.views,
      color: dialogColor(store),
      placement: 'floating',
      position: 'bottom-end',
      offset: 20,
      locale: config.language,
      launcher: false,
      rememberPhoto: true,
    });

    const order = (choice: SizeChoice, added: readonly LookChoice[]) => {
      const storeUrl = `${window.location.origin}/s/${store.slug}`;
      const addedItems = added.flatMap(entry => {
        const match = store.products.find(candidate => candidate.id === entry.productId);
        return match ? [{ ...match, size: sizeLabel(entry.choice) }] : [];
      });
      window.open(whatsappOrderLink(config.whatsapp, { ...product, size: sizeLabel(choice) }, storeUrl, addedItems), '_blank', 'noopener');
    };
    widget.current.open({
      ...toWidgetItem(product),
      matches: store.products.map(toWidgetItem),
      size,
      guessesSize: Boolean(sizeChart),
      ...(config.whatsapp ? { order: { label: config.orderLabel || 'Order on WhatsApp', run: order } } : {}),
    });
  };

  return (
    <StoreFront store={store} onTry={tryOn} size={size} onFindSize={() => setFinding(true)}>
      {finding && sizeChart && (
        <SizeFinder
          chart={sizeChart}
          onPick={picked => {
            setSize(picked);
            setFinding(false);
          }}
          onClose={() => setFinding(false)}
        />
      )}
    </StoreFront>
  );
}
