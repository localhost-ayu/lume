import type { CSSProperties, ReactNode } from 'react';

export type DialTone = 'came' | 'attention' | 'expected' | 'suggestion';

export type DialDot = {
  id: string;
  dayIndex: number;
  initial: string;
  label: string;
  tone: DialTone;
};

type Props = {
  totalDays: number;
  todayIndex: number | null;
  dots: DialDot[];
  selectedId: string | null;
  onPick: (id: string) => void;
  dayLabels: { dayIndex: number; text: string }[];
  children: ReactNode;
};

const dotRadius = 41.5;
const ringStep = 8;
const minimumGapDays = 1.4;
const labelRadius = 47;

function polar(fraction: number, radius: number): CSSProperties {
  const angle = fraction * 2 * Math.PI - Math.PI / 2;
  return {
    left: `${50 + radius * Math.cos(angle)}%`,
    top: `${50 + radius * Math.sin(angle)}%`,
  };
}

function placeOnRings(dots: DialDot[], totalDays: number): Map<string, number> {
  const lastDayOnRing: number[] = [];
  const rings = new Map<string, number>();
  for (const dot of [...dots].sort((a, b) => a.dayIndex - b.dayIndex)) {
    const free = lastDayOnRing.findIndex(
      (day) => Math.min(dot.dayIndex - day, totalDays - (dot.dayIndex - day)) >= minimumGapDays,
    );
    const ring = free === -1 ? lastDayOnRing.length : free;
    lastDayOnRing[ring] = dot.dayIndex;
    rings.set(dot.id, ring);
  }
  return rings;
}

export function RecurrenceDial({
  totalDays,
  todayIndex,
  dots,
  selectedId,
  onPick,
  dayLabels,
  children,
}: Props) {
  const fraction = (dayIndex: number) => dayIndex / totalDays;
  const progress = todayIndex === null ? 0 : Math.round(fraction(todayIndex) * 360);
  const ringOf = placeOnRings(dots, totalDays);
  return (
    <div className="dial">
      <div
        className="dial-ring"
        aria-hidden="true"
        style={{ '--dial-progress': `${progress}deg` } as CSSProperties}
      />
      {Array.from({ length: totalDays }, (_, index) => (
        <span
          key={index}
          className="dial-tick"
          aria-hidden="true"
          data-major={index % 5 === 0 || undefined}
          data-past={todayIndex !== null && index <= todayIndex ? true : undefined}
          style={{
            transform: `rotate(${fraction(index) * 360 + 180}deg) translateY(var(--dial-tick-radius))`,
          }}
        />
      ))}
      {dayLabels.map((label) => (
        <span
          key={label.dayIndex}
          className="dial-day money"
          aria-hidden="true"
          style={polar(fraction(label.dayIndex), labelRadius)}
        >
          {label.text}
        </span>
      ))}
      <div className="dial-center">{children}</div>
      {dots.map((dot) => {
        return (
          <button
            key={dot.id}
            type="button"
            className="dial-dot"
            data-tone={dot.tone}
            aria-label={dot.label}
            aria-pressed={dot.id === selectedId}
            onClick={() => onPick(dot.id)}
            style={polar(fraction(dot.dayIndex), dotRadius - (ringOf.get(dot.id) ?? 0) * ringStep)}
          >
            {dot.initial}
          </button>
        );
      })}
      {todayIndex !== null && (
        <span
          className="dial-today"
          aria-hidden="true"
          style={polar(fraction(todayIndex), dotRadius)}
        />
      )}
    </div>
  );
}
