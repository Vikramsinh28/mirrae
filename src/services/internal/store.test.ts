import { generateDownloadUrl, deleteObject, putObject } from '@/services/external/aws/s3';
import * as shopRepo from '@/services/repositories/shop';
import * as repo from '@/services/repositories/store';
import { prepareStoreImage } from './store-image';
import { MAX_PRODUCTS_PER_STORE, StoreService } from './store';

jest.mock('@/services/external/aws/s3');
jest.mock('@/services/repositories/shop');
jest.mock('@/services/repositories/store');
jest.mock('./store-image');

const shop = {
  id: 'shop-1',
  ownerId: 7,
  name: 'Riya',
  platform: 'HOSTED',
  domain: 'riya',
  publicKey: 'pk_live_x',
  status: 'ACTIVE',
  dailyTryOnCap: 50,
  storefrontConfig: { theme: 'midnight', logoKey: 'catalog/shop-1/logo' },
} as never;

const product = { id: 'p1', shopId: 'shop-1', name: 'Kurta', priceLabel: '₹999', category: null, imageKey: 'catalog/a', hidden: false, sizes: ['S', 'M'], soldOutSizes: ['M'] };

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(shopRepo.findShopByIdForOwner).mockResolvedValue(shop);
  jest.mocked(shopRepo.countShopsByOwner).mockResolvedValue(0);
  jest.mocked(repo.listProducts).mockResolvedValue([product] as never);
  jest.mocked(repo.countProducts).mockResolvedValue(0);
  jest.mocked(generateDownloadUrl).mockImplementation(async (_bucket, key) => ({ downloadUrl: `https://s3/${key}`, expiresAt: new Date() }));
  jest.mocked(prepareStoreImage).mockResolvedValue({ bytes: new Uint8Array([1]), contentType: 'image/jpeg' });
  jest.mocked(putObject).mockResolvedValue({ key: 'catalog/new', bucket: 'b' });
});

describe('create', () => {
  test('refuses when the merchant already has the maximum number of shops', async () => {
    jest.mocked(shopRepo.countShopsByOwner).mockResolvedValue(5);

    expect(await StoreService.create(7, { name: 'A', slug: 'abc' })).toEqual({ ok: false, reason: 'LIMIT_REACHED' });
  });

  test('a link name someone else has is reported as taken', async () => {
    jest.mocked(repo.findHostedShopBySlug).mockResolvedValue(shop);

    expect(await StoreService.create(7, { name: 'A', slug: 'riya' })).toEqual({ ok: false, reason: 'SLUG_TAKEN' });
  });
});

describe('another merchant’s store', () => {
  test.each([
    ['get', () => StoreService.get(8, 'shop-1')],
    ['add an item', () => StoreService.addProduct(8, 'shop-1', new Uint8Array([1]), { name: 'x', priceLabel: null, category: null, sizes: [] })],
    ['delete an item', () => StoreService.deleteProduct(8, 'shop-1', 'p1')],
    ['change the design', () => StoreService.updateConfig(8, 'shop-1', { theme: 'mono' })],
  ])('cannot %s', async (_name, call) => {
    jest.mocked(shopRepo.findShopByIdForOwner).mockResolvedValue(null);

    expect(await call()).toMatchObject({ ok: false, reason: 'NOT_FOUND' });
    expect(putObject).not.toHaveBeenCalled();
    expect(repo.mergeStoreConfig).not.toHaveBeenCalled();
  });
});

describe('addProduct', () => {
  test('refuses past the limit without storing anything', async () => {
    jest.mocked(repo.countProducts).mockResolvedValue(MAX_PRODUCTS_PER_STORE);

    const result = await StoreService.addProduct(7, 'shop-1', new Uint8Array([1]), { name: 'x', priceLabel: null, category: null, sizes: [] });

    expect(result).toEqual({ ok: false, reason: 'LIMIT_REACHED' });
    expect(putObject).not.toHaveBeenCalled();
  });

  test('a file that is not a picture is refused', async () => {
    jest.mocked(prepareStoreImage).mockRejectedValue(new Error('unsupported'));

    const result = await StoreService.addProduct(7, 'shop-1', new Uint8Array([1]), { name: 'x', priceLabel: null, category: null, sizes: [] });

    expect(result).toEqual({ ok: false, reason: 'INVALID_IMAGE' });
  });
});

describe('deleteProduct', () => {
  test('removes the record and its picture', async () => {
    jest.mocked(repo.findProduct).mockResolvedValue(product as never);

    await StoreService.deleteProduct(7, 'shop-1', 'p1');

    expect(repo.deleteProduct).toHaveBeenCalledWith('p1');
    expect(deleteObject).toHaveBeenCalledWith(expect.any(String), 'catalog/a');
  });
});

describe('getPublic', () => {
  test('an unknown link name is null', async () => {
    jest.mocked(repo.findHostedShopBySlug).mockResolvedValue(null);

    expect(await StoreService.getPublic('nobody')).toBeNull();
  });

  test('a paused store shows as closed and lists nothing', async () => {
    jest.mocked(repo.findHostedShopBySlug).mockResolvedValue({ ...(shop as object), status: 'PAUSED' } as never);

    const store = await StoreService.getPublic('riya');

    expect(store).toMatchObject({ open: false, products: [] });
    expect(repo.listProducts).not.toHaveBeenCalled();
  });

  test.each(['SUSPENDED', 'UNINSTALLED'])('a %s store shows nothing at all', async status => {
    jest.mocked(repo.findHostedShopBySlug).mockResolvedValue({ ...(shop as object), status } as never);

    expect(await StoreService.getPublic('riya')).toBeNull();
  });

  test('gives only visible items, with picture links and no storage keys', async () => {
    jest.mocked(repo.findHostedShopBySlug).mockResolvedValue(shop);

    const store = await StoreService.getPublic('riya');

    expect(repo.listProducts).toHaveBeenCalledWith('shop-1', { visibleOnly: true });
    expect(store?.products).toEqual([{ id: 'p1', name: 'Kurta', priceLabel: '₹999', category: null, imageUrl: 'https://s3/catalog/a', sizes: ['S', 'M'], soldOutSizes: ['M'] }]);
    expect(store?.logoUrl).toBe('https://s3/catalog/shop-1/logo');
    expect(JSON.stringify(store?.config)).not.toContain('catalog/');
  });
});

describe('sizes of an item', () => {
  beforeEach(() => {
    jest.mocked(shopRepo.findShopByIdForOwner).mockResolvedValue(shop as never);
    jest.mocked(repo.findProduct).mockResolvedValue(product as never);
  });

  test('customers see which sizes there are and which are sold out', async () => {
    jest.mocked(repo.findHostedShopBySlug).mockResolvedValue(shop as never);

    const store = await StoreService.getPublic('riya');

    expect(store?.products[0]).toMatchObject({ sizes: ['S', 'M'], soldOutSizes: ['M'] });
  });

  test('a size that no longer exists is not kept as sold out', async () => {
    await StoreService.updateProduct(7, 'shop-1', 'p1', { sizes: ['S', 'L'] });

    expect(repo.updateProduct).toHaveBeenCalledWith('p1', { sizes: ['S', 'L'], soldOutSizes: [] });
  });

  test('retyping the sizes with other capitals keeps them sold out', async () => {
    await StoreService.updateProduct(7, 'shop-1', 'p1', { sizes: ['s', 'm'] });

    expect(repo.updateProduct).toHaveBeenCalledWith('p1', { sizes: ['s', 'm'], soldOutSizes: ['m'] });
  });

  test('only a size the item comes in can be sold out', async () => {
    await StoreService.updateProduct(7, 'shop-1', 'p1', { soldOutSizes: ['S', 'XXL'] });

    expect(repo.updateProduct).toHaveBeenCalledWith('p1', { soldOutSizes: ['S'] });
  });
});
