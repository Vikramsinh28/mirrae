import type { StoreSettings } from '@/lib/store/config';

export interface StoreFrontProduct {
  id: string;
  name: string;
  priceLabel: string | null;
  category: string | null;
  imageUrl: string;
  sizes: string[];
  soldOutSizes: string[];
}

export interface StoreFrontData {
  name: string;
  slug: string;
  config: StoreSettings;
  logoUrl: string | null;
  coverUrl: string | null;
  open: boolean;
  products: StoreFrontProduct[];
}
