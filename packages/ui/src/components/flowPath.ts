export type FlowPoint = { x: number; y: number };

export type FlowGeometry = {
  points: FlowPoint[];
  line: string;
  area: string;
  zeroY: number;
};

export function flowGeometry(
  values: readonly number[],
  width: number,
  height: number,
  padding = 4,
  slots = values.length,
): FlowGeometry {
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const span = max - min || 1;
  const usable = height - padding * 2;
  const toY = (value: number) =>
    max === min ? height / 2 : padding + ((max - value) / span) * usable;
  const step = slots > 1 ? width / (slots - 1) : 0;
  const points = values.map((value, index) => ({
    x: Number((index * step).toFixed(2)),
    y: Number(toY(value).toFixed(2)),
  }));
  const zeroY = Number(toY(0).toFixed(2));
  if (points.length === 0) {
    return { points, line: '', area: '', zeroY };
  }
  const line = points
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x},${point.y}`)
    .join(' ');
  const last = points[points.length - 1] as FlowPoint;
  const first = points[0] as FlowPoint;
  const area = `${line} L${last.x},${zeroY} L${first.x},${zeroY} Z`;
  return { points, line, area, zeroY };
}

export type RiverGeometry = {
  points: FlowPoint[];
  projectionPoints: FlowPoint[];
  line: string;
  area: string;
  projection: string;
  zeroY: number;
};

function toPath(points: readonly FlowPoint[]): string {
  return points.map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x},${point.y}`).join(' ');
}

export function riverGeometry(
  actual: readonly number[],
  projected: readonly number[],
  slots: number,
  width: number,
  height: number,
  padding = 4,
): RiverGeometry {
  const all = [...actual, ...projected];
  const min = Math.min(0, ...all);
  const max = Math.max(0, ...all);
  const span = max - min || 1;
  const usable = height - padding * 2;
  const step = slots > 1 ? width / (slots - 1) : 0;
  const point = (value: number, index: number) => ({
    x: Number((index * step).toFixed(2)),
    y: Number((max === min ? height / 2 : padding + ((max - value) / span) * usable).toFixed(2)),
  });
  const points = actual.map(point);
  const start = Math.max(0, actual.length - 1);
  const projectionPoints = projected.map((value, index) => point(value, start + index));
  const line = toPath(points);
  const first = points[0];
  const last = points[points.length - 1];
  return {
    points,
    projectionPoints,
    line,
    area: first && last ? `${line} L${last.x},${height} L${first.x},${height} Z` : '',
    projection: toPath(projectionPoints),
    zeroY: point(0, 0).y,
  };
}

const labelHeight = 24;
const labelGap = 6;

export function labelTops(points: readonly FlowPoint[], height: number, minGap: number): number[] {
  const placed: { x: number; top: number }[] = [];
  const fits = (x: number, top: number) =>
    top >= 0 &&
    top + labelHeight <= height &&
    !placed.some(
      (other) =>
        Math.abs(other.x - x) < minGap &&
        top < other.top + labelHeight &&
        other.top < top + labelHeight,
    );
  return points.map((point) => {
    const preferAbove = point.y > height / 2;
    const candidates = [0, 1, 2, 3].flatMap((row) => {
      const below = point.y + labelGap + row * (labelHeight + labelGap);
      const above = point.y - labelGap - labelHeight - row * (labelHeight + labelGap);
      return preferAbove ? [above, below] : [below, above];
    });
    const top = candidates.find((candidate) => fits(point.x, candidate)) ?? candidates[0] ?? 0;
    placed.push({ x: point.x, top });
    return top;
  });
}
