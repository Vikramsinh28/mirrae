// Builds public/og-image.jpg (1200x630, the size link previews expect) from the home page hero photo:
// forest-green panel with the name and tagline on the left, the try-on result on the right.
//   node scripts/make-og-image.mjs
import sharp from 'sharp';

const WIDTH = 1200;
const HEIGHT = 630;
const PHOTO_WIDTH = 420;

const photo = await sharp('public/marketing/hero-after.jpg')
  .resize(PHOTO_WIDTH, HEIGHT, { fit: 'cover', position: 'attention' })
  .toBuffer();

const text = Buffer.from(`
<svg width="${WIDTH - PHOTO_WIDTH}" height="${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
  <rect width="100%" height="100%" fill="#15311f"/>
  <text x="72" y="150" font-family="Georgia, serif" font-size="34" fill="#cfd9cf" letter-spacing="6">MIRRAE</text>
  <text x="72" y="290" font-family="Georgia, serif" font-size="68" fill="#f7f4ed">See it on</text>
  <text x="72" y="368" font-family="Georgia, serif" font-size="68" font-style="italic" fill="#f7f4ed">yourself.</text>
  <text x="72" y="470" font-family="Helvetica, Arial, sans-serif" font-size="26" fill="#cfd9cf">Virtual try-on for online</text>
  <text x="72" y="508" font-family="Helvetica, Arial, sans-serif" font-size="26" fill="#cfd9cf">fashion stores</text>
</svg>`);

await sharp({ create: { width: WIDTH, height: HEIGHT, channels: 3, background: '#15311f' } })
  .composite([
    { input: text, left: 0, top: 0 },
    { input: photo, left: WIDTH - PHOTO_WIDTH, top: 0 },
  ])
  .jpeg({ quality: 86 })
  .toFile('public/og-image.jpg');

console.log('wrote public/og-image.jpg');
