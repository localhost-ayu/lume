import { describe, expect, it } from 'vitest';
import { contrastIssues } from './customTheme';
import { hexToHue, hslToHex, lightsOf, mixHex, themeFromLights, themeGrounds } from './lights';
import { themePresets } from './presets';

const base = themePresets[0]!;

describe('color helpers', () => {
  it('converts between hue and hex', () => {
    expect(hslToHex(0, 100, 50)).toBe('#FF0000');
    expect(hslToHex(120, 100, 25)).toBe('#008000');
    expect(hexToHue('#FF0000')).toBe(0);
    expect(hexToHue('#0000FF')).toBe(240);
    expect(hexToHue('#808080')).toBe(0);
  });

  it('mixes two colors', () => {
    expect(mixHex('#000000', '#FFFFFF', 0.5)).toBe('#808080');
    expect(mixHex('#102030', '#102030', 0.3)).toBe('#102030');
  });
});

describe('themeFromLights', () => {
  it('picks the scheme from the ground and keeps the gradient choice', () => {
    const dark = themeFromLights(base, { ground: '#0E0C12', hue: 326, hue2: 254, gradient: true });
    expect(dark.scheme).toBe('dark');
    expect(dark.colors.background).toBe('#0E0C12');
    expect(dark.glow).toContain('radial-gradient');
    const light = themeFromLights(base, {
      ground: '#F7F0F5',
      hue: 326,
      hue2: 254,
      gradient: false,
    });
    expect(light.scheme).toBe('light');
    expect(light.glow).toBe('none');
  });

  it('always reaches AA contrast, whatever the angle of the lights', () => {
    for (const ground of themeGrounds) {
      for (let hue = 0; hue < 360; hue += 15) {
        const theme = themeFromLights(base, {
          ground: ground.hex,
          hue,
          hue2: (hue + 90) % 360,
          gradient: true,
        });
        expect(contrastIssues(theme.colors), `${ground.id} ${hue}`).toEqual([]);
      }
    }
  });

  it('reads the lights back from a theme it made', () => {
    const theme = themeFromLights(base, { ground: '#1E1426', hue: 200, hue2: 40, gradient: true });
    const lights = lightsOf(theme);
    expect(lights.ground).toBe('#1E1426');
    expect(Math.abs(lights.hue - 200)).toBeLessThanOrEqual(3);
    expect(Math.abs(lights.hue2 - 40)).toBeLessThanOrEqual(3);
    expect(lights.gradient).toBe(true);
  });
});
