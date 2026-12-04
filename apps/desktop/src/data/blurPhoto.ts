const backdropWidth = 960;

function canvasOf(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = Math.round(height);
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('canvas is not available');
  }
  return { canvas, context };
}

export async function shrinkPhoto(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = backdropWidth / bitmap.width;
  const { canvas, context } = canvasOf(backdropWidth, bitmap.height * scale);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/webp', 0.85);
}

export async function blurPhoto(source: string, blurPixels: number): Promise<string> {
  const image = new Image();
  image.src = source;
  await image.decode();
  const { canvas, context } = canvasOf(image.naturalWidth, image.naturalHeight);
  context.filter = blurPixels > 0 ? `blur(${blurPixels}px)` : 'none';
  context.drawImage(
    image,
    -blurPixels * 2,
    -blurPixels * 2,
    canvas.width + blurPixels * 4,
    canvas.height + blurPixels * 4,
  );
  return canvas.toDataURL('image/webp', 0.8);
}

export async function squarePhoto(file: File, size: number): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const { canvas, context } = canvasOf(size, size);
  context.drawImage(
    bitmap,
    (bitmap.width - side) / 2,
    (bitmap.height - side) / 2,
    side,
    side,
    0,
    0,
    size,
    size,
  );
  bitmap.close();
  return canvas.toDataURL('image/png');
}
