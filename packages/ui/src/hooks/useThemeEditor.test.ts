import { describe, expect, it } from 'vitest';
import { createCustomTheme } from '../theme/customTheme';
import { findPreset } from '../theme/presets';
import { defaultThemeSettings } from '../theme/theme';
import { withCustomTheme, withoutCustomTheme } from './useThemeEditor';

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
