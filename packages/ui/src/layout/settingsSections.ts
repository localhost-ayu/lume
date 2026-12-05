import { normalizeText } from '@lume/core';

export const settingsSections = [
  'month',
  'appearance',
  'language',
  'shortcuts',
  'organize',
  'privacy',
  'about',
] as const;

export type SettingsSection = (typeof settingsSections)[number];

export function matchSettingsSections(
  query: string,
  searchTextOf: (section: SettingsSection) => string,
): Set<SettingsSection> {
  const words = normalizeText(query).split(' ').filter(Boolean);
  return new Set(
    settingsSections.filter((section) => {
      const text = normalizeText(searchTextOf(section));
      return words.every((word) => text.includes(word));
    }),
  );
}
