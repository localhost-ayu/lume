import { useId } from 'react';
import { markEyePath, markVariantFor, markViewBox, type MarkShape } from './markShape';

function Shape({ shape }: { shape: MarkShape }) {
  if (shape.kind === 'circle') {
    return <circle cx={shape.cx} cy={shape.cy} r={shape.r} />;
  }
  return (
    <ellipse
      cx={shape.cx}
      cy={shape.cy}
      rx={shape.rx}
      ry={shape.ry}
      transform={`rotate(${shape.rotate} ${shape.cx} ${shape.cy})`}
    />
  );
}

export function LumeMark({ size = 28, plain = false }: { size?: number; plain?: boolean }) {
  const id = useId();
  const variant = markVariantFor(size);
  const bunnyId = `${id}-bunny`;
  const maskId = `${id}-cut`;
  const center = markViewBox / 2;
  return (
    <svg
      className={plain ? 'lume-mark lume-mark-plain' : 'lume-mark'}
      width={size}
      height={size}
      viewBox={`0 0 ${markViewBox} ${markViewBox}`}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <g id={bunnyId}>
          {variant.bunny.map((shape, index) => (
            <Shape key={index} shape={shape} />
          ))}
        </g>
        <mask id={maskId}>
          <rect width={markViewBox} height={markViewBox} fill="white" />
          <circle {...variant.hollow} fill="black" />
          <use href={`#${bunnyId}`} fill="black" stroke="black" strokeWidth={variant.gap} />
        </mask>
      </defs>
      {variant.halo && !plain && (
        <circle className="lume-mark-halo" cx={center} cy={center} r={center - 1} />
      )}
      <circle className="lume-mark-moon" {...variant.moon} mask={`url(#${maskId})`} />
      <use className="lume-mark-bunny" href={`#${bunnyId}`} />
      {variant.eye && !plain && <path className="lume-mark-eye" d={markEyePath} />}
    </svg>
  );
}
