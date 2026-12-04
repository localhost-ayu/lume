import { themeFontVariables, themeRadii } from './customTheme';
import { findPreset, type ThemePreset, type ThemeScheme } from './presets';

export const warningColors: Record<ThemeScheme, { text: string; background: string }> = {
  light: { text: '#8A5A00', background: '#FFF1D6' },
  dark: { text: '#FFE1A8', background: '#3A2F1E' },
};

export type ThemeMode = 'system' | 'light' | 'dark';
export type Density = 'dense' | 'comfortable';

export type ThemeSettings = {
  mode: ThemeMode;
  lightPresetId: string;
  darkPresetId: string;
  glow: boolean;
  density: Density;
  reduceMotion: boolean;
  glass: boolean;
  glassOpacity: number;
  glassBlur: number;
  customThemes: ThemePreset[];
};

export const defaultThemeSettings: ThemeSettings = {
  mode: 'system',
  lightPresetId: 'algodao',
  darkPresetId: 'penumbra',
  glow: true,
  density: 'dense',
  reduceMotion: false,
  glass: false,
  glassOpacity: 62,
  glassBlur: 18,
  customThemes: [],
};

export function activeScheme(mode: ThemeMode, systemPrefersDark: boolean): ThemeScheme {
  if (mode === 'system') {
    return systemPrefersDark ? 'dark' : 'light';
  }
  return mode;
}

export function resolvePreset(settings: ThemeSettings, systemPrefersDark: boolean): ThemePreset {
  const scheme = activeScheme(settings.mode, systemPrefersDark);
  return findPreset(
    scheme === 'dark' ? settings.darkPresetId : settings.lightPresetId,
    settings.customThemes,
  );
}

export function selectPreset(settings: ThemeSettings, preset: ThemePreset): ThemeSettings {
  return {
    ...settings,
    mode: preset.scheme,
    ...(preset.scheme === 'dark' ? { darkPresetId: preset.id } : { lightPresetId: preset.id }),
  };
}

const densityScale: Record<Density, { row: string; gap: string; pad: string }> = {
  dense: { row: '32px', gap: '8px', pad: '12px' },
  comfortable: { row: '44px', gap: '12px', pad: '18px' },
};

export const glassOpacityRange = { min: 30, max: 90 } as const;
export const glassBlurRange = { min: 0, max: 40 } as const;

function clamp(value: number | undefined, range: { min: number; max: number }, fallback: number) {
  if (value === undefined || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(range.max, Math.max(range.min, Math.round(value)));
}

export function themeVariables(
  preset: ThemePreset,
  settings: Pick<ThemeSettings, 'glow' | 'density'> &
    Partial<Pick<ThemeSettings, 'glassOpacity' | 'glassBlur'>>,
): Record<string, string> {
  const { colors } = preset;
  const density = densityScale[settings.density];
  const radius = themeRadii[preset.radius ?? 'soft'];
  return {
    '--color-bg': colors.background,
    '--color-surface': colors.surface,
    '--color-surface-raised': colors.surfaceRaised,
    '--color-border': colors.border,
    '--color-text': colors.text,
    '--color-text-muted': colors.textMuted,
    '--color-accent': colors.accent,
    '--lume-2': preset.accent2 ?? categoryColor(preset, 1),
    '--color-on-accent': colors.onAccent,
    '--color-positive': colors.positive,
    '--color-danger': colors.danger,
    '--glow': settings.glow ? preset.glow : 'none',
    '--glass-opacity': `${clamp(settings.glassOpacity, glassOpacityRange, defaultThemeSettings.glassOpacity)}%`,
    '--glass-blur': `${clamp(settings.glassBlur, glassBlurRange, defaultThemeSettings.glassBlur)}px`,
    '--row-height': density.row,
    '--space-gap': density.gap,
    '--space-pad': density.pad,
    '--radius-small': radius.small,
    '--radius-large': radius.large,
    ...themeFontVariables(preset.font),
    '--color-warning': warningColors[preset.scheme].text,
    '--color-warning-bg': warningColors[preset.scheme].background,
    'color-scheme': preset.scheme,
  };
}

export function categoryColor(preset: ThemePreset, index: number): string {
  const colors = preset.categoryColors;
  return colors[((index % colors.length) + colors.length) % colors.length] ?? preset.colors.accent;
}
