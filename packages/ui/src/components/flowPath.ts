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
