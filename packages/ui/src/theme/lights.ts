import { contrastRatio, relativeLuminance } from './contrast';
import { themePresets, type ThemePreset } from './presets';

export type ThemeLights = {
  ground: string;
  hue: number;
  hue2: number;
  gradient: boolean;
};

export const themeGrounds = [
  { id: 'penumbra', hex: '#0E0C12' },
  { id: 'graphite', hex: '#0A0A0A' },
  { id: 'plum', hex: '#1E1426' },
  { id: 'cotton', hex: '#F7F0F5' },
  { id: 'mist', hex: '#EDF4F6' },
  { id: 'cream', hex: '#FBF5EA' },
] as const;

const darkLuminance = 0.2;
const inkOnLight = '#1B1320';
const inkOnDark = '#FFFFFF';
const categoryCount = 8;

export function hslToHex(hue: number, saturation: number, lightness: number): string {
  const s = saturation / 100;
  const l = lightness / 100;
  const k = (n: number) => (n + hue / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) =>
    Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
  return `#${[f(0), f(8), f(4)].map((value) => value.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

export function hexToHue(hex: string): number {
  const value = parseInt(hex.slice(1), 16);
  const r = ((value >> 16) & 255) / 255;
  const g = ((value >> 8) & 255) / 255;
  const b = (value & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  if (delta === 0) {
    return 0;
  }
  const raw =
    max === r ? ((g - b) / delta) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  return Math.round((raw * 60 + 360) % 360);
}

export function mixHex(from: string, to: string, amount: number): string {
  const parse = (hex: string) => {
    const value = parseInt(hex.slice(1), 16);
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  };
  const a = parse(from);
  const b = parse(to);
  return `#${a
    .map((channel, index) => Math.round(channel + ((b[index] ?? 0) - channel) * amount))
    .map((channel) => channel.toString(16).padStart(2, '0'))
    .join('')}`.toUpperCase();
}

export function isDarkColor(hex: string): boolean {
  return relativeLuminance(hex) < darkLuminance;
}

function readableLight(
  hue: number,
  saturation: number,
  dark: boolean,
  ink: string,
  ground: string,
) {
  let lightness = dark ? 80 : 46;
  const step = dark ? 2 : -2;
  let color = hslToHex(hue, saturation, lightness);
  while (
    lightness > 8 &&
    lightness < 96 &&
    (contrastRatio(ink, color) < 4.5 || contrastRatio(color, ground) < 3)
  ) {
    lightness += step;
    color = hslToHex(hue, saturation, lightness);
  }
  return color;
}

export function lightsOf(preset: ThemePreset): ThemeLights {
  return {
    ground: preset.colors.background,
    hue: hexToHue(preset.colors.accent),
    hue2: hexToHue(preset.accent2 ?? preset.categoryColors[1] ?? preset.colors.accent),
    gradient: preset.glow !== 'none',
  };
}

function glowOf(light: string, light2: string, dark: boolean): string {
  const strong = dark ? '33' : '80';
  const soft = dark ? '26' : '66';
  return `radial-gradient(60% 55% at 12% -8%, ${light}${strong} 0%, ${light}00 70%), radial-gradient(50% 45% at 92% 4%, ${light2}${soft} 0%, ${light2}00 70%)`;
}

export function themeFromLights(base: ThemePreset, lights: ThemeLights): ThemePreset {
  const dark = isDarkColor(lights.ground);
  const scheme = dark ? 'dark' : 'light';
  const reference = themePresets.find((preset) => preset.scheme === scheme) ?? base;
  const text = dark ? '#F5F1F7' : '#241B2C';
  const textMuted = dark ? '#B4ACBF' : '#5C5066';
  const onAccent = dark ? inkOnLight : inkOnDark;
  const accent = readableLight(lights.hue, dark ? 85 : 60, dark, onAccent, lights.ground);
  const light = hslToHex(lights.hue, 85, dark ? 80 : 70);
  const light2 = hslToHex(lights.hue2, 80, dark ? 78 : 72);
  const categoryColors = Array.from({ length: categoryCount }, (_, index) => {
    const hue = index % 2 === 0 ? lights.hue + index * 45 : lights.hue2 + (index - 1) * 45;
    return hslToHex(hue % 360, dark ? 75 : 68, dark ? 76 : 62);
  });
  return {
    ...base,
    scheme,
    accent2: light2,
    colors: {
      background: lights.ground,
      surface: dark
        ? mixHex(lights.ground, '#FFFFFF', 0.05)
        : mixHex(lights.ground, '#FFFFFF', 0.7),
      surfaceRaised: dark
        ? mixHex(lights.ground, '#FFFFFF', 0.09)
        : mixHex(lights.ground, text, 0.05),
      border: mixHex(lights.ground, text, dark ? 0.14 : 0.1),
      text,
      textMuted,
      accent,
      onAccent,
      positive: reference.colors.positive,
      danger: reference.colors.danger,
    },
    categoryColors,
    glow: lights.gradient ? glowOf(light, light2, dark) : 'none',
  };
}
