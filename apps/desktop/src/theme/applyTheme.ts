import {
  isMotionReduced,
  photoVeilPercent,
  resolvePreset,
  themeVariables,
  type ThemeSettings,
} from '@lume/ui';

const cacheKey = 'lume:theme-vars';

function writeVariables(variables: Record<string, string>) {
  const root = document.documentElement;
  for (const [name, value] of Object.entries(variables)) {
    root.style.setProperty(name, value);
  }
}

export function applyTheme(
  settings: ThemeSettings,
  systemPrefersDark: boolean,
  systemPrefersReducedMotion: boolean,
) {
  const preset = resolvePreset(settings, systemPrefersDark);
  const variables = themeVariables(preset, settings);
  writeVariables(variables);
  const root = document.documentElement;
  root.dataset.motion = isMotionReduced(settings.motion, systemPrefersReducedMotion)
    ? 'reduced'
    : 'full';
  root.dataset.glass = String(settings.glass);
  root.dataset.backdrop = settings.backdrop;
  if (settings.backdrop === 'photo' && settings.backdropPhoto) {
    root.style.setProperty('--backdrop-photo', `url("${settings.backdropPhoto}")`);
    root.style.setProperty('--photo-veil', `${photoVeilPercent(settings.backdropFocus)}%`);
  } else {
    root.style.removeProperty('--backdrop-photo');
    root.style.removeProperty('--photo-veil');
  }
  try {
    localStorage.setItem(cacheKey, JSON.stringify(variables));
  } catch {
    return;
  }
}

export function applyCachedTheme() {
  try {
    const cached = localStorage.getItem(cacheKey);
    if (cached) {
      writeVariables(JSON.parse(cached) as Record<string, string>);
    }
  } catch {
    return;
  }
}
