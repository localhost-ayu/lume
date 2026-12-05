import { useSyncExternalStore } from 'react';

function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia(query);
      media.addEventListener('change', onChange);
      return () => media.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

export function useSystemDark(): boolean {
  return useMediaQuery('(prefers-color-scheme: dark)');
}

export function useSystemReducedMotion(): boolean {
  return useMediaQuery('(prefers-reduced-motion: reduce)');
}
