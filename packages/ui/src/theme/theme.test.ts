import { describe, expect, it } from 'vitest';
import { contrastRatio } from './contrast';
import { findPreset, themePresets, type ThemePreset } from './presets';
import {
  categoryColor,
  defaultThemeSettings,
  isMotionReduced,
  normalizeThemeSettings,
  photoBlurPixels,
  photoVeilPercent,
  resolvePreset,
  selectPreset,
  themeVariables,
  warningColors,
  withBackdrop,
  withGlow,
} from './theme';

describe('presets', () => {
  it('include at least one light pastel and one dark preset', () => {
    expect(themePresets.some((p) => p.scheme === 'light')).toBe(true);
    expect(themePresets.some((p) => p.scheme === 'dark')).toBe(true);
  });

  describe.each(themePresets.map((preset) => [preset.name, preset] as const))('%s', (_, preset) => {
    const { colors } = preset;

    it('meets WCAG AA for text on every surface', () => {
      for (const surface of [colors.background, colors.surface, colors.surfaceRaised]) {
        expect(contrastRatio(colors.text, surface)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(colors.textMuted, surface)).toBeGreaterThanOrEqual(4.5);
      }
    });

    it('meets WCAG AA for accent and status colors', () => {
      expect(contrastRatio(colors.onAccent, colors.accent)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(colors.accent, colors.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(colors.positive, colors.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(colors.danger, colors.background)).toBeGreaterThanOrEqual(4.5);
    });

    it('keeps category colors visible against the surface', () => {
      for (const color of preset.categoryColors) {
        expect(contrastRatio(color, colors.surface)).toBeGreaterThanOrEqual(3);
      }
    });
  });
});

describe('resolvePreset', () => {
  it('follows the system scheme in system mode', () => {
    expect(resolvePreset(defaultThemeSettings, false).id).toBe('algodao');
    expect(resolvePreset(defaultThemeSettings, true).id).toBe('penumbra');
  });

  it('forces the chosen scheme', () => {
    expect(resolvePreset({ ...defaultThemeSettings, mode: 'dark' }, false).id).toBe('penumbra');
  });

  it('falls back to the first preset for unknown ids', () => {
    expect(findPreset('missing').id).toBe(themePresets[0]?.id);
  });
});

describe('selectPreset', () => {
  it('stores the preset in the slot of its scheme and switches to it', () => {
    const selected = selectPreset(defaultThemeSettings, findPreset('carvao'));
    expect(selected).toMatchObject({
      mode: 'dark',
      darkPresetId: 'carvao',
      lightPresetId: 'algodao',
    });
  });
});

describe('themeVariables', () => {
  const preset = findPreset('brisa');

  it('exposes colors and density as CSS variables', () => {
    const vars = themeVariables(preset, { glow: false, density: 'comfortable' });
    expect(vars['--color-bg']).toBe(preset.colors.background);
    expect(vars['--glow']).toBe('none');
    expect(vars['--row-height']).toBe('44px');
  });

  it('uses the preset gradient when glow is on', () => {
    expect(themeVariables(preset, { glow: true, density: 'dense' })['--glow']).toBe(preset.glow);
  });

  it('pairs the default font with the display and number fonts', () => {
    const vars = themeVariables(preset, { glow: false, density: 'dense' });
    expect(vars['--font-sans']).toContain('Geist Variable');
    expect(vars['--font-display']).toContain('Bricolage Grotesque');
    expect(vars['--font-number']).toContain('Geist Mono');
  });

  it('keeps a chosen font everywhere', () => {
    const vars = themeVariables({ ...preset, font: 'serif' }, { glow: false, density: 'dense' });
    expect(vars['--font-display']).toBe(vars['--font-sans']);
    expect(vars['--font-number']).toBe(vars['--font-sans']);
  });
});

describe('warningColors', () => {
  it.each(Object.entries(warningColors))('meets WCAG AA in %s schemes', (_, colors) => {
    expect(contrastRatio(colors.text, colors.background)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('categoryColor', () => {
  it('cycles through the preset palette', () => {
    const preset = findPreset('alvorada');
    expect(categoryColor(preset, 0)).toBe(preset.categoryColors[0]);
    expect(categoryColor(preset, preset.categoryColors.length)).toBe(preset.categoryColors[0]);
  });
});

describe('glass variables', () => {
  const preset = themePresets[0] as ThemePreset;

  it('uses the defaults when nothing is set', () => {
    const vars = themeVariables(preset, { glow: true, density: 'dense' });
    expect(vars['--glass-opacity']).toBe('62%');
    expect(vars['--glass-blur']).toBe('18px');
  });

  it('keeps opacity and blur inside their ranges', () => {
    const vars = themeVariables(preset, {
      glow: true,
      density: 'dense',
      glassOpacity: 5,
      glassBlur: 99.6,
    });
    expect(vars['--glass-opacity']).toBe('30%');
    expect(vars['--glass-blur']).toBe('40px');
  });
});

describe('motion and backdrop', () => {
  it('reduces motion when asked, or when the system asks and nothing overrides it', () => {
    expect(isMotionReduced('reduced', false)).toBe(true);
    expect(isMotionReduced('system', true)).toBe(true);
    expect(isMotionReduced('system', false)).toBe(false);
    expect(isMotionReduced('full', true)).toBe(false);
  });

  it('keeps the glow in step with the background', () => {
    expect(withBackdrop(defaultThemeSettings, 'flat')).toMatchObject({
      backdrop: 'flat',
      glow: false,
    });
    expect(withBackdrop(defaultThemeSettings, 'aurora')).toMatchObject({ glow: true });
    expect(withGlow(defaultThemeSettings, false).backdrop).toBe('flat');
    expect(withGlow(defaultThemeSettings, true).backdrop).toBe('orb');
  });

  it('sharpens the background photo as the focus goes up, keeping a readable veil', () => {
    expect(photoBlurPixels(0)).toBe(28);
    expect(photoVeilPercent(0)).toBe(72);
    expect(photoBlurPixels(50)).toBe(14);
    expect(photoBlurPixels(100)).toBe(0);
    expect(photoVeilPercent(100)).toBe(55);
    expect(photoBlurPixels(250)).toBe(0);
    expect(photoVeilPercent(-5)).toBe(72);
  });

  it('keeps the photo focus inside its range when loading settings', () => {
    expect(normalizeThemeSettings({}).backdropFocus).toBe(0);
    expect(normalizeThemeSettings({ backdropFocus: 140 }).backdropFocus).toBe(100);
    expect(normalizeThemeSettings({ backdropFocus: 'x' }).backdropFocus).toBe(0);
  });

  it('gives the spacious density more room than the dense one', () => {
    expect(
      themeVariables(findPreset('algodao'), { glow: false, density: 'spacious' })['--row-height'],
    ).toBe('52px');
  });
});
