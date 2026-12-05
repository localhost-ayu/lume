import type { CropRect } from '@lume/core';

export function loadPicture(file: File): Promise<ImageBitmap> {
  return createImageBitmap(file);
}

export function drawCrop(
  context: CanvasRenderingContext2D,
  image: CanvasImageSource,
  rect: CropRect,
  width: number,
  height: number,
): void {
  context.clearRect(0, 0, width, height);
  context.drawImage(image, rect.x, rect.y, rect.width, rect.height, 0, 0, width, height);
}

export function renderCrop(
  image: CanvasImageSource,
  rect: CropRect,
  width: number,
  height: number,
  type: 'image/webp' | 'image/png' = 'image/webp',
): string {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('canvas is not available');
  }
  drawCrop(context, image, rect, canvas.width, canvas.height);
  return canvas.toDataURL(type, 0.85);
}
