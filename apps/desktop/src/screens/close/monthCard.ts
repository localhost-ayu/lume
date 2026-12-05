export type MonthCardCategory = {
  name: string;
  color: string;
  amount: string;
  share: number;
};

export type MonthCard = {
  title: string;
  net: string;
  caption: string;
  comparison: string;
  incomeLabel: string;
  income: string;
  expensesLabel: string;
  expenses: string;
  categoriesTitle: string;
  categories: MonthCardCategory[];
};

const width = 1080;
const height = 1350;
const margin = 96;
const maxCategories = 6;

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
  const background = themeColor('--color-bg');
  const surface = themeColor('--color-surface');
  const text = themeColor('--color-text');
  const muted = themeColor('--color-text-muted');
  const accent = themeColor('--color-accent');

  context.fillStyle = background;
  context.fillRect(0, 0, width, height);
  const glow = context.createRadialGradient(width * 0.82, 120, 0, width * 0.82, 120, 720);
  glow.addColorStop(0, accent);
  glow.addColorStop(1, background);
  context.globalAlpha = 0.24;
  context.fillStyle = glow;
  context.fillRect(0, 0, width, height);
  context.globalAlpha = 1;

  context.textBaseline = 'alphabetic';
  context.fillStyle = muted;
  context.font = `600 34px ${font}`;
  context.fillText(card.title, margin, 170);

  context.fillStyle = text;
  context.font = `700 132px ${font}`;
  context.fillText(fit(context, card.net, width - margin * 2), margin, 320);

  context.fillStyle = muted;
  context.font = `500 34px ${font}`;
  context.fillText(card.caption, margin, 378);
  context.font = `500 30px ${font}`;
  context.fillText(fit(context, card.comparison, width - margin * 2), margin, 432);

  const totalsTop = 500;
  const columnWidth = (width - margin * 2 - 32) / 2;
  [
    [card.incomeLabel, card.income],
    [card.expensesLabel, card.expenses],
  ].forEach(([label, value], index) => {
    const x = margin + index * (columnWidth + 32);
    context.fillStyle = surface;
    context.beginPath();
    context.roundRect(x, totalsTop, columnWidth, 150, 24);
    context.fill();
    context.fillStyle = muted;
    context.font = `600 28px ${font}`;
    context.fillText(label ?? '', x + 32, totalsTop + 56);
    context.fillStyle = text;
    context.font = `700 48px ${font}`;
    context.fillText(fit(context, value ?? '', columnWidth - 64), x + 32, totalsTop + 118);
  });

  context.fillStyle = text;
  context.font = `700 34px ${font}`;
  context.fillText(card.categoriesTitle, margin, 760);

  card.categories.slice(0, maxCategories).forEach((category, index) => {
    const top = 810 + index * 76;
    const color = resolveColor(category.color);
    context.fillStyle = color;
    context.beginPath();
    context.arc(margin + 9, top + 18, 9, 0, Math.PI * 2);
    context.fill();
    context.font = `600 30px ${font}`;
    context.fillStyle = text;
    context.textAlign = 'right';
    context.fillText(category.amount, width - margin, top + 28);
    const amountWidth = context.measureText(category.amount).width;
    context.textAlign = 'left';
    context.fillText(
      fit(context, category.name, width - margin * 2 - amountWidth - 72),
      margin + 34,
      top + 28,
    );
    context.fillStyle = surface;
    context.beginPath();
    context.roundRect(margin, top + 46, width - margin * 2, 10, 5);
    context.fill();
    context.fillStyle = color;
    context.beginPath();
    context.roundRect(margin, top + 46, Math.max(10, (width - margin * 2) * category.share), 10, 5);
    context.fill();
  });

  context.fillStyle = accent;
  drawCrescent(context, margin + 18, height - 92, 18);
  context.fillStyle = muted;
  context.font = `700 30px ${font}`;
  context.fillText('Lume', margin + 52, height - 81);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) {
    throw new Error('Could not render the image');
  }
  return new Uint8Array(await blob.arrayBuffer());
}
