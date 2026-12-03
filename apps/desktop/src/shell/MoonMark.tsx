import { useId } from 'react';

export function MoonMark({ size = 28 }: { size?: number }) {
  const maskId = useId();
  return (
    <svg
      className="moon-mark"
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <mask id={maskId}>
          <rect width="32" height="32" fill="white" />
          <circle cx="21" cy="12" r="9" fill="black" />
        </mask>
      </defs>
      <circle className="moon-mark-halo" cx="16" cy="16" r="15" />
      <circle className="moon-mark-body" cx="16" cy="16" r="10" mask={`url(#${maskId})`} />
    </svg>
  );
}
