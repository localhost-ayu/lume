import { themeFontVariables, themeRadii } from './customTheme';
import { findPreset, type ThemePreset, type ThemeScheme } from './presets';

export const warningColors: Record<ThemeScheme, { text: string; background: string }> = {
  light: { text: '#8A5A00', background: '#FFF1D6' },
  dark: { text: '#FFE1A8', background: '#3A2F1E' },
};

export type ThemeMode = 'system' | 'light' | 'dark';
export type Density = 'dense' | 'comfortable' | 'spacious';
export type MotionPreference = 'system' | 'full' | 'reduced';
export type Backdrop = 'orb' | 'aurora' | 'grain' | 'stripes' | 'flat' | 'photo';

export const densities: readonly Density[] = ['dense', 'comfortable', 'spacious'];
export const motionPreferences: readonly MotionPreference[] = ['system', 'full', 'reduced'];
export const backdrops: readonly Backdrop[] = ['orb', 'aurora', 'grain', 'stripes', 'flat'];

export type ThemeSettings = {
  mode: ThemeMode;
  lightPresetId: string;
  darkPresetId: string;
  glow: boolean;
  density: Density;
  motion: MotionPreference;
  backdrop: Backdrop;
  backdropPhoto: string | null;
  backdropPhotoSource: string | null;
  backdropFocus: number;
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
  motion: 'system',
  backdrop: 'orb',
  backdropPhoto: null,
  backdropPhotoSource: null,
  backdropFocus: 0,
  glass: true,
  glassOpacity: 62,
  glassBlur: 18,
  customThemes: [],
};

export function normalizeThemeSettings(stored: Record<string, unknown> | undefined): ThemeSettings {
  const { reduceMotion, ...rest } = (stored ?? {}) as Partial<ThemeSettings> & {
    reduceMotion?: boolean;
  };
  const merged = { ...defaultThemeSettings, ...rest };
  return {
    ...merged,
    density: densities.includes(merged.density) ? merged.density : 'dense',
    backdropFocus: clamp(merged.backdropFocus, backdropFocusRange, 0),
    motion: rest.motion ?? (reduceMotion ? 'reduced' : 'system'),
    backdrop:
      rest.backdrop === 'photo' && !merged.backdropPhoto
        ? 'orb'
        : (rest.backdrop ?? (rest.glow === false ? 'flat' : 'orb')),
  };
}

export const backdropFocusRange = { min: 0, max: 100 } as const;
const photoBlurMax = 28;
const photoVeilMax = 72;
const photoVeilMin = 55;

export function photoBlurPixels(focus: number): number {
  return Math.round(photoBlurMax * (1 - clamp(focus, backdropFocusRange, 0) / 100));
}

export function photoVeilPercent(focus: number): number {
  const share = clamp(focus, backdropFocusRange, 0) / 100;
  return Math.round(photoVeilMax - (photoVeilMax - photoVeilMin) * share);
}

export function isMotionReduced(motion: MotionPreference, systemPrefersReduced: boolean): boolean {
  return motion === 'reduced' || (motion === 'system' && systemPrefersReduced);
}

export function withBackdrop(settings: ThemeSettings, backdrop: Backdrop): ThemeSettings {
  return { ...settings, backdrop, glow: backdrop !== 'flat' };
}

export function withGlow(settings: ThemeSettings, glow: boolean): ThemeSettings {
  return { ...settings, glow, backdrop: glow ? 'orb' : 'flat' };
}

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
  spacious: { row: '52px', gap: '16px', pad: '24px' },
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
