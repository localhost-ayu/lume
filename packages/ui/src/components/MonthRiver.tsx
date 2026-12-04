import type { DailyBalance } from '@lume/core';
import { flowGeometry } from './flowPath';

const width = 600;
const height = 120;

export function FlowBand({
  daily,
  shownDays,
  label,
}: {
  daily: readonly DailyBalance[];
  shownDays: number;
  label: string;
}) {
  const values = daily.slice(0, shownDays).map((day) => day.cumulativeCents);
  const geometry = flowGeometry(values, width, height, 10, daily.length);
  const last = geometry.points[geometry.points.length - 1];

  return (
    <svg
      className="flow"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={label}
    >
      <line
        className="flow-zero"
        x1={0}
        x2={width}
        y1={geometry.zeroY}
        y2={geometry.zeroY}
        vectorEffect="non-scaling-stroke"
      />
      {values.length > 1 && (
        <>
          <path className="flow-area" d={geometry.area} />
          <path className="flow-halo" d={geometry.line} vectorEffect="non-scaling-stroke" />
          <path className="flow-line" d={geometry.line} vectorEffect="non-scaling-stroke" />
        </>
      )}
      {last && (
        <circle
          className="flow-today"
          cx={last.x}
          cy={last.y}
          r={4}
          vectorEffect="non-scaling-stroke"
        />
      )}
    </svg>
  );
}
