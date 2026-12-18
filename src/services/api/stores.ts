import type { StoreConfigPatch, StoreSettings } from '@/lib/store/config';
import { axios } from '@/lib/utils';

export interface StoreProduct {
  id: string;
  name: string;
  priceLabel: string | null;
  category: string | null;
  imageUrl: string;
  sizes: string[];
  soldOutSizes: string[];
  hidden: boolean;
}

export interface OwnStore {
  name: string;
  slug: string;
  config: StoreSettings;
  logoUrl: string | null;
  coverUrl: string | null;
  products: StoreProduct[];
}

export type StoreImage = 'logo' | 'cover';

export interface NewProductDetails {
  name: string;
  priceLabel?: string;
  category?: string;
  /** One line, for example "S, M, L". */
  sizes?: string;
}

export type ProductChanges = Partial<Pick<StoreProduct, 'name' | 'priceLabel' | 'category' | 'hidden' | 'sizes' | 'soldOutSizes'>>;

const unwrap = <T>(response: { data?: { data?: T } }): T => {
  if (!response.data?.data) throw new Error('No Data was sent in Response');
  return response.data.data;
};

const asImage = (file: Blob) => ({ headers: { 'Content-Type': file.type } });

export const storesApi = {
  create: async (params: { name: string; slug: string }): Promise<{ shopId: string }> =>
    unwrap<{ shopId: string }>(await axios.post('/stores', params)),

  get: async (id: string): Promise<OwnStore> => unwrap<{ store: OwnStore }>(await axios.get(`/stores/${id}`)).store,

  saveDesign: async (id: string, patch: StoreConfigPatch): Promise<void> => {
    await axios.patch(`/stores/${id}`, patch);
  },

  addProduct: async (id: string, file: Blob, details: NewProductDetails): Promise<void> => {
    await axios.post(`/stores/${id}/products`, file, { ...asImage(file), params: details });
  },

  updateProduct: async (id: string, productId: string, changes: ProductChanges): Promise<void> => {
    await axios.patch(`/stores/${id}/products/${productId}`, changes);
  },

  deleteProduct: async (id: string, productId: string): Promise<void> => {
    await axios.delete(`/stores/${id}/products/${productId}`);
  },

  setImage: async (id: string, kind: StoreImage, file: Blob): Promise<void> => {
    await axios.put(`/stores/${id}/images/${kind}`, file, asImage(file));
  },

  removeImage: async (id: string, kind: StoreImage): Promise<void> => {
    await axios.delete(`/stores/${id}/images/${kind}`);
  },
};
