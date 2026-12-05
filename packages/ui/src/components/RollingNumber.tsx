import { useEffect, useState } from 'react';
import { useReducedMotion } from '../hooks/data';

const digits = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

export function RollingNumber({ text, className }: { text: string; className?: string }) {
  const reduced = useReducedMotion();
  const [settled, setSettled] = useState(reduced);

  useEffect(() => {
    if (settled) {
      return;
    }
    const frame = requestAnimationFrame(() => setSettled(true));
    return () => cancelAnimationFrame(frame);
  }, [settled]);

  const characters = [...text];
  return (
    <span className={['rolling', className].filter(Boolean).join(' ')} aria-hidden="true">
      {characters.map((character, index) => {
        const key = characters.length - index;
        const digit = digits.indexOf(character);
        if (digit < 0) {
          return <span key={`c${key}`}>{character}</span>;
        }
        return (
          <span key={`d${key}`} className="roll-digit">
            <span
              className="roll-strip"
              style={{ transform: `translateY(${-(settled ? digit : 0) * 10}%)` }}
            >
              {digits.map((value) => (
                <span key={value}>{value}</span>
              ))}
            </span>
            <span className="roll-sizer">{character}</span>
          </span>
        );
      })}
    </span>
  );
}
