import sharp from 'sharp';

/** Makes an uploaded picture ready for a store page: upright, no hidden metadata (location), and not too big. */

export type StoreImageUse = 'product' | 'cover' | 'logo';

const MAX_SIDE: Record<StoreImageUse, number> = { product: 1400, cover: 1600, logo: 400 };
const MAX_PIXELS = 50_000_000;
const ACCEPTED_FORMATS = new Set(['jpeg', 'png', 'webp']);

export async function prepareStoreImage(
  bytes: Uint8Array,
  use: StoreImageUse
): Promise<{ bytes: Uint8Array; contentType: 'image/jpeg' | 'image/png' }> {
  const source = sharp(bytes, { limitInputPixels: MAX_PIXELS });
  // Decide by what the file really is, not what it was called: other formats are never decoded further.
  const { format } = await source.metadata();
  if (!format || !ACCEPTED_FORMATS.has(format)) throw new Error('Unsupported picture format');

  const image = source
    .rotate()
    .resize(MAX_SIDE[use], MAX_SIDE[use], { fit: 'inside', withoutEnlargement: true });

  // A logo keeps its see-through background; photos become JPEG on white.
  if (use === 'logo') return { bytes: new Uint8Array(await image.png().toBuffer()), contentType: 'image/png' };

  const jpeg = await image.flatten({ background: '#ffffff' }).jpeg({ quality: 82 }).toBuffer();
  return { bytes: new Uint8Array(jpeg), contentType: 'image/jpeg' };
}
