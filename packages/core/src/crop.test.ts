import { describe, expect, it } from 'vitest';
import { cropRect, initialCropView, panCropView, zoomCropView } from './crop';

const landscape = { width: 1200, height: 800 };
const portrait = { width: 600, height: 900 };

describe('cropRect', () => {
  it('starts with the largest centred area of the asked shape', () => {
    expect(cropRect(landscape, 1, initialCropView)).toEqual({
      x: 200,
      y: 0,
      width: 800,
      height: 800,
    });
    expect(cropRect(portrait, 16 / 9, initialCropView)).toMatchObject({
      x: 0,
      width: 600,
      height: 337.5,
    });
  });

  it('shrinks the area when zooming and never leaves the image', () => {
    const rect = cropRect(landscape, 1, { zoom: 2, centerX: 0, centerY: 1 });
    expect(rect).toEqual({ x: 0, y: 400, width: 400, height: 400 });
  });

  it('keeps the zoom between 1 and the maximum', () => {
    expect(cropRect(landscape, 1, { ...initialCropView, zoom: 0.2 }).width).toBe(800);
    expect(cropRect(landscape, 1, { ...initialCropView, zoom: 40 }).width).toBe(200);
  });
});

describe('moving the crop', () => {
  it('drags the picture with the pointer, in frame pixels', () => {
    const view = panCropView(landscape, 1, initialCropView, 400, 50, 0);
    expect(cropRect(landscape, 1, view).x).toBe(100);
  });

  it('stops at the edge of the picture', () => {
    const view = panCropView(landscape, 1, initialCropView, 400, 5000, 0);
    expect(view.centerX).toBeCloseTo(400 / 1200);
    expect(cropRect(landscape, 1, view).x).toBe(0);
  });

  it('zooms around the current centre', () => {
    const zoomed = zoomCropView(landscape, 1, { zoom: 1, centerX: 0.5, centerY: 0.5 }, 2);
    expect(cropRect(landscape, 1, zoomed)).toEqual({ x: 400, y: 200, width: 400, height: 400 });
  });
});
