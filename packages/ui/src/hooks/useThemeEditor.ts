import { createUlid } from '@lume/core';
import { useCallback, useMemo, useState } from 'react';
import {
  contrastIssues,
  createCustomTheme,
  parseThemeFile,
  serializeTheme,
  type ThemeFont,
  type ThemeRadius,
} from '../theme/customTheme';
import { themePresets, type ThemeColors, type ThemePreset } from '../theme/presets';
import { defaultThemeSettings, selectPreset, type ThemeSettings } from '../theme/theme';
import { useSettings } from './settings';

export function withoutCustomTheme(settings: ThemeSettings, id: string): ThemeSettings {
  const fallback = (scheme: 'light' | 'dark') =>
    scheme === 'light' ? defaultThemeSettings.lightPresetId : defaultThemeSettings.darkPresetId;
  return {
    ...settings,
    customThemes: settings.customThemes.filter((theme) => theme.id !== id),
    lightPresetId: settings.lightPresetId === id ? fallback('light') : settings.lightPresetId,
    darkPresetId: settings.darkPresetId === id ? fallback('dark') : settings.darkPresetId,
  };
}

export function withCustomTheme(settings: ThemeSettings, theme: ThemePreset): ThemeSettings {
  const exists = settings.customThemes.some((current) => current.id === theme.id);
  const customThemes = exists
    ? settings.customThemes.map((current) => (current.id === theme.id ? theme : current))
    : [...settings.customThemes, theme];
  return selectPreset({ ...settings, customThemes }, theme);
}

export function useThemeEditor() {
  const { settings, update, t } = useSettings();
  const theme = settings.theme;
  const [draft, setDraft] = useState<ThemePreset | null>(null);
  const [baseGlow, setBaseGlow] = useState('none');

  const presets = useMemo(() => [...themePresets, ...theme.customThemes], [theme.customThemes]);

  const startFrom = useCallback(
    (preset: ThemePreset) => {
      setBaseGlow(
        preset.glow !== 'none'
          ? preset.glow
          : (themePresets.find((builtin) => builtin.scheme === preset.scheme)?.glow ?? 'none'),
      );
      setDraft(
        preset.custom
          ? { ...preset, colors: { ...preset.colors } }
          : createCustomTheme(
              preset,
              createUlid(),
              t('themeEditor.copyName', { name: preset.name }),
            ),
      );
    },
    [t],
  );

  const change = useCallback(
    (patch: Partial<Omit<ThemePreset, 'colors'>>) =>
      setDraft((current) => (current ? { ...current, ...patch } : current)),
    [],
  );

  const setColor = useCallback(
    (key: keyof ThemeColors, value: string) =>
      setDraft((current) =>
        current ? { ...current, colors: { ...current.colors, [key]: value } } : current,
      ),
    [],
  );

  const setGradient = useCallback(
    (enabled: boolean) => change({ glow: enabled ? baseGlow : 'none' }),
    [change, baseGlow],
  );

  const save = useCallback(async () => {
    if (!draft || !draft.name.trim()) {
      return;
    }
    await update('theme', withCustomTheme(theme, { ...draft, name: draft.name.trim() }));
    setDraft(null);
  }, [draft, theme, update]);

  const remove = useCallback(
    (id: string) => update('theme', withoutCustomTheme(theme, id)),
    [theme, update],
  );

  const importFile = useCallback(
    async (text: string) => {
      const imported = parseThemeFile(text, createUlid());
      if (imported) {
        await update('theme', withCustomTheme(theme, imported));
      }
      return imported;
    },
    [theme, update],
  );

  return {
    presets,
    customThemes: theme.customThemes,
    draft,
    issues: draft ? contrastIssues(draft.colors) : [],
    startFrom,
    edit: startFrom,
    cancel: () => setDraft(null),
    setName: (name: string) => change({ name }),
    setFont: (font: ThemeFont) => change({ font }),
    setRadius: (radius: ThemeRadius) => change({ radius }),
    setColor,
    setGradient,
    hasGradient: draft ? draft.glow !== 'none' : false,
    canHaveGradient: baseGlow !== 'none',
    save,
    remove,
    importFile,
    exportFile: (preset: ThemePreset) => ({
      fileName: `lume-tema-${
        preset.name
          .toLowerCase()
          .normalize('NFD')
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'tema'
      }.json`,
      mimeType: 'application/json',
      contents: serializeTheme(preset),
    }),
  };
}
