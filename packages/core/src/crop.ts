export type ImageSize = { width: number; height: number };

export type CropView = { zoom: number; centerX: number; centerY: number };

export type CropRect = { x: number; y: number; width: number; height: number };

export const maxCropZoom = 4;

export const initialCropView: CropView = { zoom: 1, centerX: 0.5, centerY: 0.5 };

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function cropRect(image: ImageSize, aspect: number, view: CropView): CropRect {
  const zoom = clamp(view.zoom, 1, maxCropZoom);
  const width = Math.min(image.width, image.height * aspect) / zoom;
  const height = width / aspect;
  return {
    x: clamp(view.centerX * image.width - width / 2, 0, image.width - width),
    y: clamp(view.centerY * image.height - height / 2, 0, image.height - height),
    width,
    height,
  };
}

export function settleCropView(image: ImageSize, aspect: number, view: CropView): CropView {
  const rect = cropRect(image, aspect, view);
  return {
    zoom: clamp(view.zoom, 1, maxCropZoom),
    centerX: (rect.x + rect.width / 2) / image.width,
    centerY: (rect.y + rect.height / 2) / image.height,
  };
}

export function panCropView(
  image: ImageSize,
  aspect: number,
  view: CropView,
  frameWidth: number,
  dx: number,
  dy: number,
): CropView {
  const imagePixelsPerFramePixel = cropRect(image, aspect, view).width / frameWidth;
  return settleCropView(image, aspect, {
    ...view,
    centerX: view.centerX - (dx * imagePixelsPerFramePixel) / image.width,
    centerY: view.centerY - (dy * imagePixelsPerFramePixel) / image.height,
  });
}

export function zoomCropView(
  image: ImageSize,
  aspect: number,
  view: CropView,
  zoom: number,
): CropView {
  return settleCropView(image, aspect, { ...view, zoom });
}
