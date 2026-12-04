const backdropWidth = 960;
const blurPixels = 28;

export async function blurPhoto(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = backdropWidth / bitmap.width;
  const canvas = document.createElement('canvas');
  canvas.width = backdropWidth;
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('canvas is not available');
  }
  context.filter = `blur(${blurPixels}px)`;
  context.drawImage(
    bitmap,
    -blurPixels * 2,
    -blurPixels * 2,
    canvas.width + blurPixels * 4,
    canvas.height + blurPixels * 4,
  );
  bitmap.close();
  return canvas.toDataURL('image/webp', 0.8);
}
