import { useQuery, useQueryClient } from '@tanstack/react-query';

import { useApiMutation } from '@/hooks/useApiMutation';
import type { StoreConfigPatch } from '@/lib/store/config';
import { storesApi, type ProductChanges, type StoreImage } from '@/services/api/stores';

const storeKey = (id: string) => ['store', id];

export function useStore(id: string) {
  // Picture links are signed afresh on every load: do not reload them just because the tab got focus.
  return useQuery({ queryKey: storeKey(id), queryFn: () => storesApi.get(id), refetchOnWindowFocus: false });
}

/** For uploads done one after another: reload once at the end, not after each file. */
export function useReloadStore(id: string) {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: storeKey(id) });
}

export function useCreateStore() {
  return useApiMutation({
    mutationFn: (params: { name: string; slug: string }) => storesApi.create(params),
    invalidateQueries: [['shops']],
    successMessage: 'Your store is ready',
  });
}

export function useSaveDesign(id: string) {
  return useApiMutation({
    mutationFn: (patch: StoreConfigPatch) => storesApi.saveDesign(id, patch),
    invalidateQueries: [storeKey(id)],
    successMessage: 'Design saved',
  });
}

export function useUpdateProduct(id: string) {
  return useApiMutation({
    mutationFn: ({ productId, changes }: { productId: string; changes: ProductChanges }) =>
      storesApi.updateProduct(id, productId, changes),
    invalidateQueries: [storeKey(id)],
    successMessage: 'Saved',
  });
}

export function useDeleteProduct(id: string) {
  return useApiMutation({
    mutationFn: (productId: string) => storesApi.deleteProduct(id, productId),
    invalidateQueries: [storeKey(id)],
    successMessage: 'Removed',
  });
}

export function useStoreImage(id: string) {
  return useApiMutation({
    mutationFn: ({ kind, file }: { kind: StoreImage; file: Blob | null }) =>
      file ? storesApi.setImage(id, kind, file) : storesApi.removeImage(id, kind),
    invalidateQueries: [storeKey(id)],
    successMessage: 'Saved',
  });
}
