/** Makes a phone photo small enough to upload, in the browser. Anything it cannot read is sent as it is. */

const MAX_SIDE = 2000;
const SMALL_ENOUGH = 1.5 * 1024 * 1024;

export async function shrinkImage(file: File, { keepTransparency = false } = {}): Promise<Blob> {
  if (file.size <= SMALL_ENOUGH) return file;

  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext('2d');
    if (!context) return file;
    // JPEG has no see-through: without this, transparent parts of a PNG come out black.
    if (!keepTransparency) {
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();

    const type = keepTransparency ? 'image/png' : 'image/jpeg';
    const smaller = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, 0.85));
    return smaller && smaller.size < file.size ? smaller : file;
  } catch {
    return file;
  }
}
