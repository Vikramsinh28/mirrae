import type { Shop, ShopProduct } from '@/lib/prisma/generated/client';
import { generatePublicKey } from '@/lib/storefront/public-key';
import { keepSoldOut } from '@/lib/store/sizes';
import { parseStoreConfig, type StoreConfig, type StoreConfigPatch, type StoreSettings } from '@/lib/store/config';
import { deleteObject, generateDownloadUrl, putObject } from '@/services/external/aws/s3';
import * as shopRepo from '@/services/repositories/shop';
import * as repo from '@/services/repositories/store';
import type { CreateStoreInput, NewProductInput, StoreImageKind, UpdateProductInput } from '@/validations/store';
import { getBucketName } from './files/file-upload/file-upload-config';
import { MAX_SHOPS_PER_OWNER, uniqueViolationOn } from './shop';
import { prepareStoreImage } from './store-image';

/**
 * Hosted store pages: a merchant without a website uploads their clothes and shares one link with customers.
 * Every merchant call is scoped to the owner; someone else's store is "not found".
 */

export const MAX_PRODUCTS_PER_STORE = 300;
const DEFAULT_DAILY_CAP = 50;
// A customer often leaves the store open in a tab and comes back: the pictures must still load.
const PICTURE_LINK_SECONDS = 24 * 60 * 60;

export interface StoreProductView {
  id: string;
  name: string;
  priceLabel: string | null;
  category: string | null;
  imageUrl: string;
  sizes: string[];
  soldOutSizes: string[];
}

export interface OwnerProductView extends StoreProductView {
  hidden: boolean;
}

export interface StoreView {
  name: string;
  slug: string;
  config: StoreSettings;
  logoUrl: string | null;
  coverUrl: string | null;
}

export interface PublicStore extends StoreView {
  publicKey: string;
  /** False when the merchant paused it, or we suspended it: nothing is listed. */
  open: boolean;
  products: StoreProductView[];
}

type Failure<Reason extends string> = { ok: false; reason: Reason };

const NOT_FOUND: Failure<'NOT_FOUND'> = { ok: false, reason: 'NOT_FOUND' };

const privateBucket = () => getBucketName('private');

const signedUrl = async (key: string) =>
  (await generateDownloadUrl(privateBucket(), key, undefined, PICTURE_LINK_SECONDS)).downloadUrl;

async function removeStored(key: string) {
  try {
    await deleteObject(privateBucket(), key);
  } catch (error) {
    // An orphaned picture costs a little storage; it must not stop the merchant's change.
    console.error('Failed to delete a store picture', { key, error });
  }
}

const toProductView = async (product: ShopProduct): Promise<StoreProductView> => ({
  id: product.id,
  name: product.name,
  priceLabel: product.priceLabel,
  category: product.category,
  imageUrl: await signedUrl(product.imageKey),
  sizes: product.sizes ?? [],
  soldOutSizes: product.soldOutSizes ?? [],
});

const toOwnerProductView = async (product: ShopProduct): Promise<OwnerProductView> => ({
  ...(await toProductView(product)),
  hidden: product.hidden,
});

/** What may leave the server: the settings and picture links, never storage keys. */
async function toStoreView(shop: Shop): Promise<StoreView> {
  const { logoKey, coverKey, ...config } = parseStoreConfig(shop.storefrontConfig);
  return {
    name: shop.name,
    slug: shop.domain,
    config,
    logoUrl: logoKey ? await signedUrl(logoKey) : null,
    coverUrl: coverKey ? await signedUrl(coverKey) : null,
  };
}

async function ownedStore(ownerId: number, shopId: string): Promise<Shop | null> {
  const shop = await shopRepo.findShopByIdForOwner(shopId, ownerId);
  return shop?.platform === 'HOSTED' ? shop : null;
}

async function storeImage(shopId: string, bytes: Uint8Array, use: 'product' | StoreImageKind): Promise<string | null> {
  let prepared: Awaited<ReturnType<typeof prepareStoreImage>>;
  try {
    prepared = await prepareStoreImage(bytes, use);
  } catch {
    return null;
  }
  const { key } = await putObject('CatalogImage', shopId, use, prepared.contentType, prepared.bytes);
  return key;
}

const imageKeyField: Record<StoreImageKind, keyof Pick<StoreConfig, 'logoKey' | 'coverKey'>> = {
  logo: 'logoKey',
  cover: 'coverKey',
};

export class StoreService {
  static async create(
    ownerId: number,
    input: CreateStoreInput
  ): Promise<{ ok: true; shopId: string } | Failure<'LIMIT_REACHED' | 'SLUG_TAKEN'>> {
    if ((await shopRepo.countShopsByOwner(ownerId)) >= MAX_SHOPS_PER_OWNER) return { ok: false, reason: 'LIMIT_REACHED' };
    if (await repo.findHostedShopBySlug(input.slug)) return { ok: false, reason: 'SLUG_TAKEN' };

    try {
      const shop = await repo.createHostedShop({
        ownerId,
        name: input.name,
        slug: input.slug,
        publicKey: generatePublicKey(),
        dailyTryOnCap: DEFAULT_DAILY_CAP,
      });
      return { ok: true, shopId: shop.id };
    } catch (error) {
      if (uniqueViolationOn(error, 'domain')) return { ok: false, reason: 'SLUG_TAKEN' };
      throw error;
    }
  }

  /** Everything the editor needs. */
  static async get(
    ownerId: number,
    shopId: string
  ): Promise<{ ok: true; store: StoreView & { products: OwnerProductView[] } } | Failure<'NOT_FOUND'>> {
    const shop = await ownedStore(ownerId, shopId);
    if (!shop) return NOT_FOUND;

    const products = await repo.listProducts(shop.id);
    return {
      ok: true,
      store: { ...(await toStoreView(shop)), products: await Promise.all(products.map(toOwnerProductView)) },
    };
  }

  static async updateConfig(ownerId: number, shopId: string, patch: StoreConfigPatch): Promise<{ ok: true } | Failure<'NOT_FOUND'>> {
    const shop = await ownedStore(ownerId, shopId);
    if (!shop) return NOT_FOUND;

    await repo.mergeStoreConfig(shop.id, patch);
    return { ok: true };
  }

  static async setImage(
    ownerId: number,
    shopId: string,
    kind: StoreImageKind,
    bytes: Uint8Array
  ): Promise<{ ok: true } | Failure<'NOT_FOUND' | 'INVALID_IMAGE'>> {
    const shop = await ownedStore(ownerId, shopId);
    if (!shop) return NOT_FOUND;

    const key = await storeImage(shop.id, bytes, kind);
    if (!key) return { ok: false, reason: 'INVALID_IMAGE' };

    const previous = parseStoreConfig(shop.storefrontConfig)[imageKeyField[kind]];
    await repo.mergeStoreConfig(shop.id, { [imageKeyField[kind]]: key });
    if (previous) await removeStored(previous);
    return { ok: true };
  }

  static async removeImage(ownerId: number, shopId: string, kind: StoreImageKind): Promise<{ ok: true } | Failure<'NOT_FOUND'>> {
    const shop = await ownedStore(ownerId, shopId);
    if (!shop) return NOT_FOUND;

    const previous = parseStoreConfig(shop.storefrontConfig)[imageKeyField[kind]];
    await repo.mergeStoreConfig(shop.id, { [imageKeyField[kind]]: null });
    if (previous) await removeStored(previous);
    return { ok: true };
  }

  static async addProduct(
    ownerId: number,
    shopId: string,
    bytes: Uint8Array,
    details: NewProductInput
  ): Promise<{ ok: true; product: OwnerProductView } | Failure<'NOT_FOUND' | 'LIMIT_REACHED' | 'INVALID_IMAGE'>> {
    const shop = await ownedStore(ownerId, shopId);
    if (!shop) return NOT_FOUND;
    if ((await repo.countProducts(shop.id)) >= MAX_PRODUCTS_PER_STORE) return { ok: false, reason: 'LIMIT_REACHED' };

    const imageKey = await storeImage(shop.id, bytes, 'product');
    if (!imageKey) return { ok: false, reason: 'INVALID_IMAGE' };

    const product = await repo.createProduct({ shopId: shop.id, imageKey, ...details });
    return { ok: true, product: await toOwnerProductView(product) };
  }

  static async updateProduct(
    ownerId: number,
    shopId: string,
    productId: string,
    changes: UpdateProductInput
  ): Promise<{ ok: true } | Failure<'NOT_FOUND'>> {
    const shop = await ownedStore(ownerId, shopId);
    const product = shop ? await repo.findProduct(shop.id, productId) : null;
    if (!product) return NOT_FOUND;

    // Only a size the item comes in can be sold out, so a removed size does not linger.
    const tidied = { ...changes };
    if (changes.sizes || changes.soldOutSizes) {
      const sizes = changes.sizes ?? product.sizes;
      tidied.soldOutSizes = keepSoldOut(sizes, changes.soldOutSizes ?? product.soldOutSizes);
    }

    await repo.updateProduct(productId, tidied);
    return { ok: true };
  }

  static async deleteProduct(ownerId: number, shopId: string, productId: string): Promise<{ ok: true } | Failure<'NOT_FOUND'>> {
    const shop = await ownedStore(ownerId, shopId);
    const product = shop ? await repo.findProduct(shop.id, productId) : null;
    if (!product) return NOT_FOUND;

    await repo.deleteProduct(product.id);
    await removeStored(product.imageKey);
    return { ok: true };
  }

  /** What a customer sees at /s/<slug>; null when there is no such store. */
  static async getPublic(slug: string): Promise<PublicStore | null> {
    const shop = await repo.findHostedShopBySlug(slug);
    // Paused is the merchant's own break and still shows their name; anything else we took down shows nothing.
    if (!shop || (shop.status !== 'ACTIVE' && shop.status !== 'PAUSED')) return null;

    const open = shop.status === 'ACTIVE';
    const products = open ? await repo.listProducts(shop.id, { visibleOnly: true }) : [];
    return {
      ...(await toStoreView(shop)),
      publicKey: shop.publicKey,
      open,
      products: await Promise.all(products.map(toProductView)),
    };
  }
}
