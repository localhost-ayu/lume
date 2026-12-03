import { resolvePreset, themeVariables, type ThemeSettings } from '@lume/ui';

const cacheKey = 'lume:theme-vars';

function writeVariables(variables: Record<string, string>) {
  const root = document.documentElement;
  for (const [name, value] of Object.entries(variables)) {
    root.style.setProperty(name, value);
  }
}

export function applyTheme(settings: ThemeSettings, systemPrefersDark: boolean) {
  const preset = resolvePreset(settings, systemPrefersDark);
  const variables = themeVariables(preset, settings);
  writeVariables(variables);
  document.documentElement.dataset.reduceMotion = String(settings.reduceMotion);
  document.documentElement.dataset.glass = String(settings.glass);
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
