import { describe, expect, it } from 'vitest';
import { contrastIssues, createCustomTheme, parseThemeFile, serializeTheme } from './customTheme';
import { findPreset } from './presets';
import { defaultThemeSettings, resolvePreset, themeVariables } from './theme';

const base = findPreset('alvorada');

describe('custom themes', () => {
  it('starts from a copy of the base preset', () => {
    const theme = createCustomTheme(base, 'mine', 'Meu tema');
    theme.colors.accent = '#000000';
    expect(base.colors.accent).not.toBe('#000000');
    expect(theme).toMatchObject({ id: 'mine', name: 'Meu tema', scheme: 'light', custom: true });
  });

  it('resolves to the custom theme when selected', () => {
    const theme = createCustomTheme(base, 'mine', 'Meu tema');
    const settings = {
      ...defaultThemeSettings,
      mode: 'light' as const,
      lightPresetId: 'mine',
      customThemes: [theme],
    };
    expect(resolvePreset(settings, false).id).toBe('mine');
  });

  it('turns font and radius into variables', () => {
    const theme = {
      ...createCustomTheme(base, 'mine', 'x'),
      font: 'mono' as const,
      radius: 'sharp' as const,
    };
    const variables = themeVariables(theme, defaultThemeSettings);
    expect(variables['--font-sans']).toContain('monospace');
    expect(variables['--radius-large']).toBe('6px');
  });
});

describe('contrastIssues', () => {
  it('passes the built-in presets', () => {
    expect(contrastIssues(base.colors)).toEqual([]);
  });

  it('reports pairs under WCAG AA', () => {
    const issues = contrastIssues({ ...base.colors, textMuted: base.colors.background });
    expect(issues.map((issue) => [issue.foreground, issue.background])).toEqual([
      ['textMuted', 'background'],
      ['textMuted', 'surface'],
    ]);
  });
});

describe('theme files', () => {
  it('round-trips a theme with a new id', () => {
    const theme = { ...createCustomTheme(base, 'mine', 'Meu tema'), font: 'serif' as const };
    const parsed = parseThemeFile(serializeTheme(theme), 'imported');
    expect(parsed).toEqual({ ...theme, id: 'imported' });
  });

  it.each([
    ['not json', '{'],
    ['another format', JSON.stringify({ format: 'x', theme: {} })],
    [
      'bad colors',
      JSON.stringify({
        format: 'lume-theme',
        theme: { ...base, colors: { ...base.colors, text: 'red' } },
      }),
    ],
  ])('rejects %s', (_, text) => {
    expect(parseThemeFile(text, 'x')).toBeNull();
  });

  it('drops a gradient that would load a url', () => {
    const text = JSON.stringify({
      format: 'lume-theme',
      theme: { ...base, glow: 'url(https://example.com/x.png)' },
    });
    expect(parseThemeFile(text, 'x')?.glow).toBe('none');
  });
});
