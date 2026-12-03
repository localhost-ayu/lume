import type { ThemeFont, ThemeRadius } from './customTheme';

export type ThemeScheme = 'light' | 'dark';

export type ThemeColors = {
  background: string;
  surface: string;
  surfaceRaised: string;
  border: string;
  text: string;
  textMuted: string;
  accent: string;
  onAccent: string;
  positive: string;
  danger: string;
};

export type ThemePreset = {
  id: string;
  name: string;
  scheme: ThemeScheme;
  colors: ThemeColors;
  categoryColors: readonly string[];
  glow: string;
  font?: ThemeFont;
  radius?: ThemeRadius;
  custom?: boolean;
};

export const themePresets: readonly ThemePreset[] = [
  {
    id: 'alvorada',
    name: 'Alvorada',
    scheme: 'light',
    colors: {
      background: '#FBF4F8',
      surface: '#F3E7F0',
      surfaceRaised: '#EBDAE7',
      border: '#E0CBDB',
      text: '#2E2433',
      textMuted: '#64566B',
      accent: '#A44C8C',
      onAccent: '#FFFFFF',
      positive: '#2F7A62',
      danger: '#B0303C',
    },
    categoryColors: [
      '#C25E9F',
      '#7C67C9',
      '#3F7BAD',
      '#2F8676',
      '#A8702B',
      '#8E7A86',
      '#4A8550',
      '#B5677D',
      '#6E86B8',
      '#8C7030',
      '#7E6E9C',
    ],
    glow: 'radial-gradient(120% 70% at 12% -10%, #F6D3E8 0%, #EFDDF3 35%, rgba(251, 244, 248, 0) 70%)',
  },
  {
    id: 'brisa',
    name: 'Brisa',
    scheme: 'light',
    colors: {
      background: '#F2F7FA',
      surface: '#E4EEF4',
      surfaceRaised: '#D7E5EE',
      border: '#C9DAE6',
      text: '#1E2A36',
      textMuted: '#56677A',
      accent: '#3F73B0',
      onAccent: '#FFFFFF',
      positive: '#2C7A5C',
      danger: '#B23A3A',
    },
    categoryColors: [
      '#3F7FC4',
      '#2D8576',
      '#7A6CC2',
      '#B0607F',
      '#9E7428',
      '#7A8796',
      '#46864F',
      '#3A8099',
      '#9B76B5',
      '#946C31',
      '#5A7B94',
    ],
    glow: 'radial-gradient(120% 70% at 12% -10%, #CFE6F5 0%, #DDF1EA 38%, rgba(242, 247, 250, 0) 72%)',
  },
  {
    id: 'grafite',
    name: 'Grafite',
    scheme: 'dark',
    colors: {
      background: '#000000',
      surface: '#141414',
      surfaceRaised: '#1F1F1F',
      border: '#2B2B2B',
      text: '#FFFFFF',
      textMuted: '#A3A3A3',
      accent: '#FFFFFF',
      onAccent: '#000000',
      positive: '#FFFFFF',
      danger: '#FF8A8A',
    },
    categoryColors: [
      '#FFFFFF',
      '#D9D9D9',
      '#B8B8B8',
      '#9A9A9A',
      '#7D7D7D',
      '#626262',
      '#F0F0F0',
      '#C9C9C9',
      '#A8A8A8',
      '#8A8A8A',
      '#6E6E6E',
    ],
    glow: 'radial-gradient(110% 60% at 12% -10%, #3A3A3A 0%, #161616 40%, rgba(0, 0, 0, 0) 75%)',
  },
  {
    id: 'carvao',
    name: 'Carvão',
    scheme: 'dark',
    colors: {
      background: '#1A1A1A',
      surface: '#232323',
      surfaceRaised: '#2E2E2E',
      border: '#383838',
      text: '#EDEDED',
      textMuted: '#A0A0A0',
      accent: '#EDEDED',
      onAccent: '#1A1A1A',
      positive: '#EDEDED',
      danger: '#FF9A9A',
    },
    categoryColors: [
      '#EDEDED',
      '#CFCFCF',
      '#B3B3B3',
      '#989898',
      '#808080',
      '#7A7A7A',
      '#DEDEDE',
      '#C2C2C2',
      '#A6A6A6',
      '#8C8C8C',
      '#747474',
    ],
    glow: 'radial-gradient(110% 60% at 12% -10%, #474747 0%, #262626 42%, rgba(26, 26, 26, 0) 75%)',
  },
];

export function findPreset(id: string, customThemes: readonly ThemePreset[] = []): ThemePreset {
  return (
    customThemes.find((preset) => preset.id === id) ??
    themePresets.find((preset) => preset.id === id) ??
    (themePresets[0] as ThemePreset)
  );
}
