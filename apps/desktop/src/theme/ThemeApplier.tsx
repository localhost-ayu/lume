import {
  isMotionReduced,
  resolvePreset,
  useSettings,
  useSystemDark,
  useSystemReducedMotion,
} from '@lume/ui';
import { useEffect, useRef } from 'react';
import { applyTheme } from './applyTheme';

const revealMs = 500;
const pointerFreshMs = 1500;

let lastPointer = { x: 0, y: 0, at: 0 };

if (typeof window !== 'undefined') {
  window.addEventListener(
    'pointerdown',
    (event) => {
      lastPointer = { x: event.clientX, y: event.clientY, at: performance.now() };
    },
    { capture: true },
  );
}

function revealOrigin() {
  const fresh = performance.now() - lastPointer.at < pointerFreshMs;
  return fresh
    ? { x: lastPointer.x, y: lastPointer.y }
    : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
}

function revealFrom(apply: () => void) {
  const { x, y } = revealOrigin();
  const radius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y),
  );
  const transition = document.startViewTransition(apply);
  void transition.ready.then(() => {
    document.documentElement.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
      {
        duration: revealMs,
        easing: 'cubic-bezier(0.6, 0, 0.2, 1)',
        pseudoElement: '::view-transition-new(root)',
      },
    );
  });
}

export function ThemeApplier() {
  const { settings } = useSettings();
  const systemDark = useSystemDark();
  const systemReduced = useSystemReducedMotion();
  const shownPreset = useRef<string | null>(null);
  const presetId = resolvePreset(settings.theme, systemDark).id;

  useEffect(() => {
    const apply = () => applyTheme(settings.theme, systemDark, systemReduced);
    const changedPreset = shownPreset.current !== null && shownPreset.current !== presetId;
    shownPreset.current = presetId;
    const canReveal =
      changedPreset &&
      'startViewTransition' in document &&
      !isMotionReduced(settings.theme.motion, systemReduced);
    if (canReveal) {
      revealFrom(apply);
    } else {
      apply();
    }
    document.documentElement.lang = settings.locale;
  }, [settings.theme, settings.locale, systemDark, systemReduced, presetId]);

  return null;
}
