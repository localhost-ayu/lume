export type MonthCard = {
  kicker: string;
  headline: string;
  caption: string;
  segments: { color: string; share: number }[];
};

const width = 1080;
const height = 1920;
const margin = 96;

export function themeColor(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888';
}

export function resolveColor(color: string): string {
  const variable = /^var\((--[\w-]+)\)$/.exec(color.trim());
  return variable?.[1] ? themeColor(variable[1]) : color;
}

export function fit(context: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (context.measureText(text).width <= maxWidth) {
    return text;
  }
  let cut = text;
  while (cut.length > 1 && context.measureText(`${cut}…`).width > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return `${cut}…`;
}

export function drawCrescent(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
) {
  context.save();
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.arc(x + radius * 0.45, y - radius * 0.3, radius * 0.85, 0, Math.PI * 2, true);
  context.fill('evenodd');
  context.restore();
}

function glow(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
) {
  const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, 'transparent');
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);
}

export async function renderMonthCard(card: MonthCard): Promise<Uint8Array<ArrayBuffer>> {
  await document.fonts.ready;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('Canvas is not available');
  }
  const font = getComputedStyle(document.body).fontFamily;
  const root = getComputedStyle(document.documentElement);
  const display = root.getPropertyValue('--font-display').trim() || font;
  const accent = themeColor('--color-accent');
  const second = root.getPropertyValue('--lume-2').trim() || accent;

  context.fillStyle = '#1B1320';
  context.fillRect(0, 0, width, height);
  glow(context, width * 0.7, height * 0.1, width * 0.9, accent);
  glow(context, width * 0.1, height * 0.9, width * 0.8, second);

  context.fillStyle = '#FFFFFF';
  context.textBaseline = 'alphabetic';
  context.font = `800 64px ${display}`;
  context.fillText('lume', margin, margin + 48);

  const bottom = height - margin;
  context.globalAlpha = 0.85;
  context.font = `500 48px ${font}`;
  context.fillText(fit(context, card.kicker, width - margin * 2), margin, bottom - 360);
  context.globalAlpha = 1;
  context.font = `800 170px ${display}`;
  context.fillText(fit(context, card.headline, width - margin * 2), margin, bottom - 190);
  context.globalAlpha = 0.85;
  context.font = `500 48px ${font}`;
  context.fillText(fit(context, card.caption, width - margin * 2), margin, bottom - 110);
  context.globalAlpha = 1;

  const total = card.segments.reduce((sum, segment) => sum + segment.share, 0);
  const gap = 8;
  const barWidth = width - margin * 2 - gap * Math.max(0, card.segments.length - 1);
  let x = margin;
  context.save();
  context.beginPath();
  context.roundRect(margin, bottom - 36, width - margin * 2, 36, 18);
  context.clip();
  for (const segment of card.segments) {
    const segmentWidth = total > 0 ? (segment.share / total) * barWidth : 0;
    context.fillStyle = resolveColor(segment.color);
    context.fillRect(x, bottom - 36, segmentWidth, 36);
    x += segmentWidth + gap;
  }
  context.restore();

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) {
    throw new Error('Could not render the image');
  }
  return new Uint8Array(await blob.arrayBuffer());
}
