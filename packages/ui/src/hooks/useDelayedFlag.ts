import { useEffect, useState } from 'react';

export const skeletonDelayMs = 300;

export function useDelayedFlag(flag: boolean, delayMs = skeletonDelayMs): boolean {
  const [shown, setShown] = useState(false);
  const [previous, setPrevious] = useState(flag);
  if (flag !== previous) {
    setPrevious(flag);
    setShown(false);
  }
  useEffect(() => {
    if (!flag) {
      return;
    }
    const timer = setTimeout(() => setShown(true), delayMs);
    return () => clearTimeout(timer);
  }, [flag, delayMs]);
  return flag && shown;
}
