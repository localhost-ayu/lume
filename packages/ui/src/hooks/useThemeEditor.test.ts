import { describe, expect, it } from 'vitest';
import { createCustomTheme } from '../theme/customTheme';
import { findPreset } from '../theme/presets';
import { defaultThemeSettings } from '../theme/theme';
import { contrastChecks, withCustomTheme, withoutCustomTheme } from './useThemeEditor';

const dark = createCustomTheme(findPreset('grafite'), 'mine', 'Meu escuro');

describe('custom theme settings', () => {
  it('adds, selects and replaces a custom theme', () => {
    const added = withCustomTheme(defaultThemeSettings, dark);
    expect(added).toMatchObject({ mode: 'dark', darkPresetId: 'mine' });
    const renamed = withCustomTheme(added, { ...dark, name: 'Outro' });
    expect(renamed.customThemes).toEqual([{ ...dark, name: 'Outro' }]);
  });

  it('falls back to the default preset when the selected theme is removed', () => {
    const removed = withoutCustomTheme(withCustomTheme(defaultThemeSettings, dark), 'mine');
    expect(removed.customThemes).toEqual([]);
    expect(removed.darkPresetId).toBe(defaultThemeSettings.darkPresetId);
  });
});

describe('contrastChecks', () => {
  it('rates text, muted text and the button against AA', () => {
    const checks = contrastChecks({
      ...dark.colors,
      background: '#000000',
      text: '#FFFFFF',
      textMuted: '#444444',
      accent: '#FFFFFF',
      onAccent: '#000000',
    });
    expect(checks.map((check) => [check.id, check.passes])).toEqual([
      ['text', true],
      ['muted', false],
      ['button', true],
    ]);
    expect(checks[0]?.ratio).toBeCloseTo(21);
  });
});
