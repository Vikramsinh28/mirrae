import sharp from 'sharp';

import { prepareStoreImage } from './store-image';

const blank = () => sharp({ create: { width: 8, height: 8, channels: 3, background: '#ff0000' } });

test.each(['jpeg', 'png', 'webp'] as const)('accepts %s', async format => {
  const bytes = await blank()[format]().toBuffer();

  await expect(prepareStoreImage(bytes, 'product')).resolves.toMatchObject({ contentType: 'image/jpeg' });
});

test.each([
  ['SVG', () => Promise.resolve(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>'))],
  ['TIFF', () => blank().tiff().toBuffer()],
])('refuses %s', async (_name, make) => {
  await expect(prepareStoreImage(await make(), 'product')).rejects.toThrow();
});
