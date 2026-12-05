export type MarkShape =
  | { kind: 'circle'; cx: number; cy: number; r: number }
  | { kind: 'ellipse'; cx: number; cy: number; rx: number; ry: number; rotate: number };

type Circle = { cx: number; cy: number; r: number };

export type MarkVariant = {
  moon: Circle;
  hollow: Circle;
  bunny: MarkShape[];
  gap: number;
  eye: boolean;
  halo: boolean;
};

export const markViewBox = 64;

export const markVariants: Record<'detailed' | 'compact', MarkVariant> = {
  detailed: {
    moon: { cx: 30, cy: 32, r: 26 },
    hollow: { cx: 40, cy: 26, r: 19 },
    bunny: [
      { kind: 'ellipse', cx: 41, cy: 39, rx: 10, ry: 6, rotate: 0 },
      { kind: 'circle', cx: 30, cy: 35, r: 6 },
      { kind: 'ellipse', cx: 27.5, cy: 21.5, rx: 2.7, ry: 9, rotate: -14 },
      { kind: 'ellipse', cx: 31, cy: 20, rx: 2.7, ry: 9, rotate: 4 },
      { kind: 'circle', cx: 51.5, cy: 37, r: 2.5 },
    ],
    gap: 2.6,
    eye: true,
    halo: true,
  },
  compact: {
    moon: { cx: 30, cy: 32, r: 28 },
    hollow: { cx: 40, cy: 26, r: 19 },
    bunny: [
      { kind: 'ellipse', cx: 41, cy: 39, rx: 10.5, ry: 6.5, rotate: 0 },
      { kind: 'circle', cx: 30, cy: 35, r: 6.5 },
      { kind: 'ellipse', cx: 27, cy: 21.5, rx: 3.4, ry: 9, rotate: -14 },
      { kind: 'ellipse', cx: 32, cy: 20.5, rx: 3.4, ry: 9, rotate: 6 },
    ],
    gap: 4,
    eye: false,
    halo: false,
  },
};

export const markEyePath = 'M26.6 35.4q1.6 1.4 3.2 0';

export function markVariantFor(size: number): MarkVariant {
  return size >= 40 ? markVariants.detailed : markVariants.compact;
}

function tracePath(context: CanvasRenderingContext2D, shape: MarkShape) {
  context.beginPath();
  if (shape.kind === 'circle') {
    context.arc(shape.cx, shape.cy, shape.r, 0, Math.PI * 2);
  } else {
    const angle = (shape.rotate * Math.PI) / 180;
    context.ellipse(shape.cx, shape.cy, shape.rx, shape.ry, angle, 0, Math.PI * 2);
  }
}

export function drawMark(context: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const variant = markVariantFor(size);
  const scale = size / markViewBox;
  const layer = document.createElement('canvas');
  layer.width = Math.ceil(size);
  layer.height = Math.ceil(size);
  const paint = layer.getContext('2d');
  if (!paint) {
    return;
  }
  paint.scale(scale, scale);
  paint.fillStyle = context.fillStyle;
  paint.strokeStyle = '#000';
  paint.lineWidth = variant.gap;

  tracePath(paint, { kind: 'circle', ...variant.moon });
  paint.fill();
  paint.globalCompositeOperation = 'destination-out';
  tracePath(paint, { kind: 'circle', ...variant.hollow });
  paint.fill();
  for (const shape of variant.bunny) {
    tracePath(paint, shape);
    paint.fill();
    paint.stroke();
  }
  paint.globalCompositeOperation = 'source-over';
  for (const shape of variant.bunny) {
    tracePath(paint, shape);
    paint.fill();
  }

  context.drawImage(layer, x - size / 2, y - size / 2);
}
