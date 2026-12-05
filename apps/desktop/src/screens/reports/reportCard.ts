import { drawMark } from '../../shell/markShape';
import { fit, resolveColor, themeColor } from '../close/monthCard';

export type ReportCardStat = { label: string; value: string };
export type ReportCardBar = { label: string; segments: { color: string; cents: number }[] };

export type ReportCard = {
  title: string;
  stats: ReportCardStat[];
  chartTitle: string;
  bars: ReportCardBar[];
  legend: { name: string; color: string }[];
};

const width = 1350;
const height = 1080;
const margin = 88;

export async function renderReportCard(card: ReportCard): Promise<Uint8Array<ArrayBuffer>> {
  await document.fonts.ready;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('Canvas is not available');
  }
  const font = getComputedStyle(document.body).fontFamily;
  const background = themeColor('--color-bg');
  const surface = themeColor('--color-surface');
  const text = themeColor('--color-text');
  const muted = themeColor('--color-text-muted');
  const accent = themeColor('--color-accent');

  context.fillStyle = background;
  context.fillRect(0, 0, width, height);
  const glow = context.createRadialGradient(width * 0.2, 0, 0, width * 0.2, 0, 760);
  glow.addColorStop(0, accent);
  glow.addColorStop(1, background);
  context.globalAlpha = 0.2;
  context.fillStyle = glow;
  context.fillRect(0, 0, width, height);
  context.globalAlpha = 1;

  context.fillStyle = text;
  context.font = `800 64px ${font}`;
  context.fillText(fit(context, card.title, width - margin * 2), margin, 150);

  const statWidth = (width - margin * 2) / card.stats.length;
  card.stats.forEach((stat, index) => {
    const x = margin + index * statWidth;
    context.fillStyle = muted;
    context.font = `500 24px ${font}`;
    context.fillText(fit(context, stat.label, statWidth - 24), x, 230);
    context.fillStyle = index === card.stats.length - 1 ? accent : text;
    context.font = `800 46px ${font}`;
    context.fillText(fit(context, stat.value, statWidth - 24), x, 290);
  });

  const chartTop = 360;
  const chartBottom = height - 190;
  context.fillStyle = surface;
  context.beginPath();
  context.roundRect(
    margin - 24,
    chartTop - 24,
    width - margin * 2 + 48,
    chartBottom - chartTop + 96,
    28,
  );
  context.fill();
  context.fillStyle = muted;
  context.font = `600 22px ${font}`;
  context.fillText(card.chartTitle.toUpperCase(), margin, chartTop + 16);

  const barsTop = chartTop + 50;
  const totals = card.bars.map((bar) => bar.segments.reduce((sum, item) => sum + item.cents, 0));
  const scale = Math.max(1, ...totals) * 1.08;
  const slot = (width - margin * 2) / Math.max(1, card.bars.length);
  const barWidth = Math.min(72, slot * 0.6);
  card.bars.forEach((bar, index) => {
    const x = margin + index * slot + (slot - barWidth) / 2;
    let y = chartBottom;
    for (const segment of bar.segments) {
      const segmentHeight = ((chartBottom - barsTop) * segment.cents) / scale;
      context.fillStyle = resolveColor(segment.color);
      context.fillRect(x, y - segmentHeight, barWidth, segmentHeight);
      y -= segmentHeight;
    }
    context.fillStyle = muted;
    context.font = `500 22px ${font}`;
    context.textAlign = 'center';
    context.fillText(bar.label, x + barWidth / 2, chartBottom + 40);
    context.textAlign = 'left';
  });

  let legendX = margin;
  context.font = `500 22px ${font}`;
  for (const item of card.legend) {
    const labelWidth = context.measureText(item.name).width;
    if (legendX + labelWidth + 40 > width - margin - 180) {
      break;
    }
    context.fillStyle = resolveColor(item.color);
    context.beginPath();
    context.arc(legendX + 8, height - 92, 8, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = muted;
    context.fillText(item.name, legendX + 24, height - 84);
    legendX += labelWidth + 56;
  }

  context.fillStyle = accent;
  drawMark(context, width - margin - 120, height - 92, 40);
  context.fillStyle = muted;
  context.font = `700 28px ${font}`;
  context.fillText('Lume', width - margin - 92, height - 82);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) {
    throw new Error('Could not render the image');
  }
  return new Uint8Array(await blob.arrayBuffer());
}
