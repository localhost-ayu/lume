import { describe, expect, it } from 'vitest';
import { defaultThemeSettings } from '../theme/theme';
import { defaultAppSettings, mergeSettings, statementNames } from './settings';

describe('mergeSettings', () => {
  it('fills missing keys with defaults', () => {
    expect(mergeSettings({})).toEqual(defaultAppSettings);
  });

  it('merges partial theme settings', () => {
    const merged = mergeSettings({ theme: { glow: false }, monthStartDay: 5 });
    expect(merged.theme).toEqual({ ...defaultThemeSettings, glow: false, backdrop: 'flat' });
    expect(merged.monthStartDay).toBe(5);
  });

  it('carries the old motion switch and keeps unknown densities out', () => {
    const merged = mergeSettings({ theme: { reduceMotion: true, density: 'roomy' } });
    expect(merged.theme.motion).toBe('reduced');
    expect(merged.theme.density).toBe('dense');
    expect(merged.theme).not.toHaveProperty('reduceMotion');
  });

  it('falls back to the orb when the background photo is gone', () => {
    expect(mergeSettings({ theme: { backdrop: 'photo' } }).theme.backdrop).toBe('orb');
  });

  it('gives old profiles the first avatar color and the default icon', () => {
    expect(mergeSettings({ profile: { name: 'Bia' } }).profile).toEqual({
      name: 'Bia',
      photo: null,
      avatarColor: 0,
      mark: null,
      statementNames: [],
    });
  });
});

describe('statementNames', () => {
  const profile = { name: ' Ana ', photo: null, avatarColor: 0, mark: null, statementNames: [] };

  it('uses the profile name until other names are given', () => {
    expect(statementNames(profile)).toEqual(['Ana']);
    expect(statementNames({ ...profile, statementNames: [' Ana B Costa ', ''] })).toEqual([
      'Ana B Costa',
    ]);
    expect(statementNames({ ...profile, name: '' })).toEqual([]);
  });
});
