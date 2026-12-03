import { contrastRatio } from './contrast';
import type { ThemeColors, ThemePreset } from './presets';

export type ThemeFont = 'manrope' | 'system' | 'serif' | 'mono';
export type ThemeRadius = 'sharp' | 'soft' | 'round';

export const themeFonts: Record<ThemeFont, string> = {
  manrope: "'Manrope Variable', system-ui, sans-serif",
  system: "system-ui, 'Segoe UI', Roboto, sans-serif",
  serif: "'Iowan Old Style', 'Palatino Linotype', Georgia, serif",
  mono: "ui-monospace, 'Cascadia Mono', Consolas, monospace",
};

export const themeRadii: Record<ThemeRadius, { small: string; large: string }> = {
  sharp: { small: '2px', large: '4px' },
  soft: { small: '6px', large: '14px' },
  round: { small: '10px', large: '22px' },
};

export const colorKeys: readonly (keyof ThemeColors)[] = [
  'background',
  'surface',
  'surfaceRaised',
  'border',
  'text',
  'textMuted',
  'accent',
  'onAccent',
  'positive',
  'danger',
];

export type ContrastIssue = {
  foreground: keyof ThemeColors;
  background: keyof ThemeColors;
  ratio: number;
  minimum: number;
};

const checks: readonly [keyof ThemeColors, keyof ThemeColors, number][] = [
  ['text', 'background', 4.5],
  ['text', 'surface', 4.5],
  ['text', 'surfaceRaised', 4.5],
  ['textMuted', 'background', 4.5],
  ['textMuted', 'surface', 4.5],
  ['onAccent', 'accent', 4.5],
  ['accent', 'background', 3],
  ['positive', 'background', 4.5],
  ['danger', 'background', 4.5],
];

export function contrastIssues(colors: ThemeColors): ContrastIssue[] {
  return checks.flatMap(([foreground, background, minimum]) => {
    const ratio = contrastRatio(colors[foreground], colors[background]);
    return ratio < minimum ? [{ foreground, background, ratio, minimum }] : [];
  });
}

export function createCustomTheme(base: ThemePreset, id: string, name: string): ThemePreset {
  return {
    ...base,
    id,
    name,
    colors: { ...base.colors },
    categoryColors: [...base.categoryColors],
    custom: true,
  };
}

export const themeFileFormat = 'lume-theme';

export function serializeTheme(preset: ThemePreset): string {
  const theme = {
    name: preset.name,
    scheme: preset.scheme,
    colors: preset.colors,
    categoryColors: preset.categoryColors,
    glow: preset.glow,
    font: preset.font,
    radius: preset.radius,
  };
  return JSON.stringify({ format: themeFileFormat, version: 1, theme }, null, 2);
}

const hexColor = /^#[0-9a-f]{6}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseThemeFile(text: string, id: string): ThemePreset | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(data) || data.format !== themeFileFormat || !isRecord(data.theme)) {
    return null;
  }
  const theme = data.theme;
  const colors = theme.colors;
  if (
    typeof theme.name !== 'string' ||
    !theme.name.trim() ||
    (theme.scheme !== 'light' && theme.scheme !== 'dark') ||
    !isRecord(colors) ||
    !colorKeys.every((key) => typeof colors[key] === 'string' && hexColor.test(colors[key])) ||
    !Array.isArray(theme.categoryColors) ||
    theme.categoryColors.length === 0 ||
    !theme.categoryColors.every((color) => typeof color === 'string' && hexColor.test(color))
  ) {
    return null;
  }
  const font = typeof theme.font === 'string' && theme.font in themeFonts ? theme.font : undefined;
  const radius =
    typeof theme.radius === 'string' && theme.radius in themeRadii ? theme.radius : undefined;
  return {
    id,
    name: theme.name.trim().slice(0, 40),
    scheme: theme.scheme,
    colors: Object.fromEntries(colorKeys.map((key) => [key, colors[key]])) as ThemeColors,
    categoryColors: theme.categoryColors as string[],
    glow: typeof theme.glow === 'string' && !/url\s*\(/i.test(theme.glow) ? theme.glow : 'none',
    ...(font ? { font: font as ThemeFont } : {}),
    ...(radius ? { radius: radius as ThemeRadius } : {}),
    custom: true,
  };
}
