const photoSize = 160;

export async function resizePhoto(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = photoSize;
  canvas.height = photoSize;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('canvas is not available');
  }
  context.drawImage(
    bitmap,
    (bitmap.width - side) / 2,
    (bitmap.height - side) / 2,
    side,
    side,
    0,
    0,
    photoSize,
    photoSize,
  );
  bitmap.close();
  return canvas.toDataURL('image/webp', 0.85);
}
