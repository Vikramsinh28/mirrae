import { prisma } from '@/lib/prisma';

/** Hosted store pages and their clothes. */

export const findHostedShopBySlug = (slug: string) =>
  prisma.shop.findUnique({ where: { platform_domain: { platform: 'HOSTED', domain: slug } } });

export const createHostedShop = (data: {
  ownerId: number;
  name: string;
  slug: string;
  publicKey: string;
  dailyTryOnCap: number;
}) =>
  prisma.shop.create({
    data: {
      ownerId: data.ownerId,
      name: data.name,
      platform: 'HOSTED',
      domain: data.slug,
      publicKey: data.publicKey,
      allowedOrigins: [],
      imageHosts: [],
      dailyTryOnCap: data.dailyTryOnCap,
      verifiedAt: new Date(),
    },
  });

/**
 * Adds the changed settings to what is stored, in one statement, so saving the design while a logo uploads
 * cannot lose either of them.
 */
export const mergeStoreConfig = (shopId: string, patch: Record<string, unknown>) =>
  prisma.$executeRaw`
    UPDATE "Shop"
    SET "storefrontConfig" = COALESCE("storefrontConfig", '{}'::jsonb) || ${JSON.stringify(patch)}::jsonb, "updatedAt" = NOW()
    WHERE id = ${shopId}::uuid AND platform = 'HOSTED'`;

export const listProducts = (shopId: string, { visibleOnly = false } = {}) =>
  prisma.shopProduct.findMany({
    where: { shopId, ...(visibleOnly ? { hidden: false } : {}) },
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
  });

export const countProducts = (shopId: string) => prisma.shopProduct.count({ where: { shopId } });

export const findProduct = (shopId: string, productId: string) =>
  prisma.shopProduct.findFirst({ where: { id: productId, shopId } });

export const findVisibleProduct = (shopId: string, productId: string) =>
  prisma.shopProduct.findFirst({ where: { id: productId, shopId, hidden: false } });

export const createProduct = (data: {
  shopId: string;
  name: string;
  imageKey: string;
  priceLabel: string | null;
  category: string | null;
  sizes?: string[];
}) => prisma.shopProduct.create({ data });

export const updateProduct = (
  productId: string,
  data: {
    name?: string;
    priceLabel?: string | null;
    category?: string | null;
    hidden?: boolean;
    sizes?: string[];
    soldOutSizes?: string[];
  }
) => prisma.shopProduct.update({ where: { id: productId }, data });

export const deleteProduct = (productId: string) => prisma.shopProduct.delete({ where: { id: productId } });
