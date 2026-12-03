import { describe, expect, it } from 'vitest';
import { defaultThemeSettings } from '../theme/theme';
import { defaultAppSettings, mergeSettings } from './settings';

describe('mergeSettings', () => {
  it('fills missing keys with defaults', () => {
    expect(mergeSettings({})).toEqual(defaultAppSettings);
  });

  it('merges partial theme settings', () => {
    const merged = mergeSettings({ theme: { glow: false }, monthStartDay: 5 });
    expect(merged.theme).toEqual({ ...defaultThemeSettings, glow: false });
    expect(merged.monthStartDay).toBe(5);
  });
});
