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
    id: 'sereno',
    name: 'Sereno',
    scheme: 'light',
    colors: {
      background: '#F3F8FD',
      surface: '#E5F0FA',
      surfaceRaised: '#D7E8F6',
      border: '#C3DAEE',
      text: '#1D2B3A',
      textMuted: '#4E6278',
      accent: '#2F6AA6',
      onAccent: '#FFFFFF',
      positive: '#237157',
      danger: '#B1343F',
    },
    categoryColors: [
      '#3A78B8',
      '#2C8070',
      '#7466C0',
      '#B0587F',
      '#986F27',
      '#6F8092',
      '#43804B',
      '#3B7E98',
      '#9070B0',
      '#8F6A30',
      '#56789A',
    ],
    glow: 'radial-gradient(120% 70% at 12% -10%, #CBE5FA 0%, #E2EEFB 38%, rgba(243, 248, 253, 0) 72%)',
  },
  {
    id: 'mare',
    name: 'Maré',
    scheme: 'light',
    colors: {
      background: '#F0FAF9',
      surface: '#DFF3F1',
      surfaceRaised: '#CDEBE8',
      border: '#B5DEDA',
      text: '#14302E',
      textMuted: '#44625F',
      accent: '#11706A',
      onAccent: '#FFFFFF',
      positive: '#1E6E4C',
      danger: '#B1343F',
    },
    categoryColors: [
      '#13807A',
      '#3577AE',
      '#7A64B8',
      '#B2587C',
      '#937028',
      '#5F807C',
      '#3E7F45',
      '#2B7E98',
      '#8F6AAE',
      '#8A6A2E',
      '#4F7A86',
    ],
    glow: 'radial-gradient(120% 70% at 12% -10%, #BDEDE7 0%, #DCF4EF 38%, rgba(240, 250, 249, 0) 72%)',
  },
  {
    id: 'algodao',
    name: 'Algodão',
    scheme: 'light',
    colors: {
      background: '#FDF5F8',
      surface: '#F9E7EE',
      surfaceRaised: '#F3D9E3',
      border: '#EAC6D4',
      text: '#36202A',
      textMuted: '#6C4F5B',
      accent: '#A93A6B',
      onAccent: '#FFFFFF',
      positive: '#28705A',
      danger: '#B12E36',
    },
    categoryColors: [
      '#B84A7C',
      '#7A62BE',
      '#3C78AC',
      '#2C7F70',
      '#A06A27',
      '#8A7380',
      '#47804C',
      '#B05A6A',
      '#6A80B2',
      '#8A6C2E',
      '#86629A',
    ],
    glow: 'radial-gradient(120% 70% at 12% -10%, #F9CFE0 0%, #FBE3EC 38%, rgba(253, 245, 248, 0) 72%)',
  },
  {
    id: 'jardim',
    name: 'Jardim',
    scheme: 'light',
    colors: {
      background: '#F5F7EF',
      surface: '#E9EEDF',
      surfaceRaised: '#DDE5D0',
      border: '#CBD6BA',
      text: '#232B1C',
      textMuted: '#535F47',
      accent: '#3F6B3A',
      onAccent: '#FFFFFF',
      positive: '#2F6A40',
      danger: '#A8332E',
    },
    categoryColors: [
      '#4C7F45',
      '#8A6A28',
      '#3E7393',
      '#9A5A6E',
      '#6E68A8',
      '#6F7A5C',
      '#2E7A6A',
      '#A0623A',
      '#5E7EA6',
      '#7C7030',
      '#86659A',
    ],
    glow: 'radial-gradient(120% 70% at 12% -10%, #D9E8C6 0%, #EAF0DF 38%, rgba(245, 247, 239, 0) 72%)',
  },
  {
    id: 'madrugada',
    name: 'Madrugada',
    scheme: 'dark',
    colors: {
      background: '#12141F',
      surface: '#1A1D2B',
      surfaceRaised: '#232738',
      border: '#30354A',
      text: '#E8EAF5',
      textMuted: '#A7ACC6',
      accent: '#BCC8F5',
      onAccent: '#161A2C',
      positive: '#9FD8C0',
      danger: '#F4A3AE',
    },
    categoryColors: [
      '#BCC8F5',
      '#F2B8D2',
      '#9FD8E6',
      '#D8C08A',
      '#C4B2F0',
      '#A9AFC8',
      '#9FD8C0',
      '#F0B898',
      '#A0C4F0',
      '#D8D08E',
      '#D6A8E2',
    ],
    glow: 'radial-gradient(110% 60% at 12% -10%, #2E3560 0%, #1B1F33 42%, rgba(18, 20, 31, 0) 75%)',
  },
  {
    id: 'estufa',
    name: 'Estufa',
    scheme: 'dark',
    colors: {
      background: '#111813',
      surface: '#18221A',
      surfaceRaised: '#212D23',
      border: '#2E3C30',
      text: '#E5EEE1',
      textMuted: '#A3B39E',
      accent: '#A6D3A0',
      onAccent: '#132013',
      positive: '#9BD4A8',
      danger: '#F0A39A',
    },
    categoryColors: [
      '#A6D3A0',
      '#E2C27A',
      '#8EC3D8',
      '#E3A3B8',
      '#B8A8E6',
      '#B5C2A8',
      '#7FCFB8',
      '#E7AE86',
      '#A2B8E8',
      '#D4CB86',
      '#CDA6D8',
    ],
    glow: 'radial-gradient(110% 60% at 12% -10%, #2B4A30 0%, #18261B 42%, rgba(17, 24, 19, 0) 75%)',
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
