import { describe, expect, it } from 'vitest';
import { defaultThemeSettings } from '../theme/theme';
import { cdiInUse, defaultAppSettings, mergeSettings, statementNames } from './settings';

describe('mergeSettings', () => {
  it('fills missing keys with defaults', () => {
    expect(mergeSettings({})).toEqual(defaultAppSettings);
  });

  it('merges partial theme settings', () => {
    const merged = mergeSettings({ theme: { glow: false } });
    expect(merged.theme).toEqual({ ...defaultThemeSettings, glow: false, backdrop: 'flat' });
  });

  it('turns the old month start day into a fixed day rule', () => {
    const merged = mergeSettings({ monthStartDay: 5 });
    expect(merged.monthStart).toEqual({ kind: 'day', day: 5, nonBankingDay: 'keep' });
    expect(merged).not.toHaveProperty('monthStartDay');
    expect(mergeSettings({ monthStartDay: 31 }).monthStart).toMatchObject({ day: 28 });
  });

  it('uses the embedded CDI unless a valid one was saved', () => {
    expect(cdiInUse(mergeSettings({}))).toMatchObject({ custom: false, annualPercent: 13.65 });
    const saved = { annualPercent: 14, asOf: '2026-12-10' };
    expect(cdiInUse(mergeSettings({ cdi: saved }))).toEqual({ ...saved, custom: true });
    expect(mergeSettings({ cdi: { annualPercent: 900, asOf: '2026-12-10' } }).cdi).toBeNull();
  });

  it('keeps a stored payday rule over the old day', () => {
    const rule = { kind: 'businessDay', nth: 5, saturday: 'before' };
    expect(mergeSettings({ monthStart: rule, monthStartDay: 10 }).monthStart).toEqual(rule);
    expect(mergeSettings({ monthStart: { kind: 'weird' } }).monthStart).toEqual(
      defaultAppSettings.monthStart,
    );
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
