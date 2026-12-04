import { useId } from 'react';
import { labelTops, riverGeometry } from './flowPath';

const width = 1000;
const height = 200;
const padding = 28;

export type RiverMarker = {
  index: number;
  text: string;
  tone?: 'chip' | 'muted';
};

type MonthRiverProps = {
  actual: readonly number[];
  projected: readonly number[];
  slots: number;
  label: string;
  todayLabel?: string | undefined;
  endLabel?: string | undefined;
  markers?: readonly RiverMarker[];
};

function percent(x: number): string {
  return `${(x / width) * 100}%`;
}

export function MonthRiver({
  actual,
  projected,
  slots,
  label,
  todayLabel,
  endLabel,
  markers = [],
}: MonthRiverProps) {
  const gradientId = useId();
  const geometry = riverGeometry(actual, projected, slots, width, height, padding);
  const today = todayLabel ? geometry.points[geometry.points.length - 1] : undefined;
  const end = geometry.projectionPoints[geometry.projectionPoints.length - 1];
  const pointAt = (index: number) =>
    geometry.points[index] ?? geometry.projectionPoints[index - (geometry.points.length - 1)];
  const placed = markers.flatMap((marker) => {
    const point = pointAt(marker.index);
    return point ? [{ marker, point }] : [];
  });
  const tops = labelTops(
    placed.map((item) => item.point),
    height,
    width * 0.16,
  );

  return (
    <div className="river">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={label}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" className="river-fade-top" />
            <stop offset="1" className="river-fade-bottom" />
          </linearGradient>
        </defs>
        <line
          className="river-zero"
          x1={0}
          x2={width}
          y1={geometry.zeroY}
          y2={geometry.zeroY}
          vectorEffect="non-scaling-stroke"
        />
        {geometry.area && <path d={geometry.area} fill={`url(#${gradientId})`} />}
        {geometry.points.length > 1 && (
          <path className="river-line" d={geometry.line} vectorEffect="non-scaling-stroke" />
        )}
        {geometry.projectionPoints.length > 1 && (
          <path
            className="river-projection"
            d={geometry.projection}
            vectorEffect="non-scaling-stroke"
          />
        )}
        {today && (
          <line
            className="river-today"
            x1={today.x}
            x2={today.x}
            y1={0}
            y2={height}
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>
      {today && (
        <>
          <span
            className="river-dot"
            style={{ left: percent(today.x), top: today.y }}
            aria-hidden="true"
          />
          <span className="river-today-label" style={{ left: percent(today.x) }} aria-hidden="true">
            {todayLabel}
          </span>
        </>
      )}
      {placed.map(({ marker, point }, index) => {
        return (
          <span
            key={`${marker.index}-${marker.text}`}
            className="river-marker"
            data-tone={marker.tone ?? 'chip'}
            data-edge={point.x > width * 0.85 ? 'end' : point.x < width * 0.1 ? 'start' : undefined}
            style={{ left: percent(point.x), top: tops[index] }}
            aria-hidden="true"
          >
            {marker.text}
          </span>
        );
      })}
      {endLabel && end && (
        <span
          className="river-end money"
          style={{ top: end.y > height / 2 ? end.y - 26 : end.y + 8 }}
          aria-hidden="true"
        >
          {endLabel}
        </span>
      )}
    </div>
  );
}
