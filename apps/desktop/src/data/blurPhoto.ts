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
