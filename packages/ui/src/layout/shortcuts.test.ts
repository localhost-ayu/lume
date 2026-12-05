import { describe, expect, it } from 'vitest';
import {
  defaultShortcuts,
  formatShortcut,
  isShortcut,
  matchShortcut,
  normalizeShortcuts,
  shortcutConflict,
  shortcutFromKeyPress,
  type KeyPress,
} from './shortcuts';

function press(code: string, modifiers: Partial<KeyPress> = {}): KeyPress {
  return { code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...modifiers };
}

describe('shortcutFromKeyPress', () => {
  it.each([
    [press('KeyK', { ctrlKey: true }), 'mod+k'],
    [press('KeyK', { metaKey: true }), 'mod+k'],
    [press('Digit1', { ctrlKey: true, shiftKey: true }), 'mod+shift+1'],
    [press('KeyJ', { altKey: true }), 'alt+j'],
    [press('F2'), 'f2'],
    [press('F12', { shiftKey: true }), 'shift+f12'],
  ])('reads %o as %s', (input, expected) => {
    expect(shortcutFromKeyPress(input)).toBe(expected);
  });

  it.each([
    press('KeyK'),
    press('KeyK', { shiftKey: true }),
    press('ControlLeft', { ctrlKey: true }),
    press('Enter', { ctrlKey: true }),
    press('Space', { altKey: true }),
  ])('rejects %o', (input) => {
    expect(shortcutFromKeyPress(input)).toBeNull();
  });
});

describe('matchShortcut', () => {
  it('finds the action bound to the key press', () => {
    expect(matchShortcut(defaultShortcuts, press('KeyN', { ctrlKey: true }))).toBe('quickAdd');
    expect(matchShortcut(defaultShortcuts, press('KeyN', { ctrlKey: true, shiftKey: true }))).toBe(
      null,
    );
  });

  it('opens the profile switcher with mod+shift+p', () => {
    expect(matchShortcut(defaultShortcuts, press('KeyP', { ctrlKey: true, shiftKey: true }))).toBe(
      'switchProfile',
    );
    expect(matchShortcut(defaultShortcuts, press('KeyP', { ctrlKey: true }))).toBeNull();
  });

  it('follows rebinding', () => {
    const shortcuts = { ...defaultShortcuts, palette: 'mod+p' };
    expect(matchShortcut(shortcuts, press('KeyP', { ctrlKey: true }))).toBe('palette');
    expect(matchShortcut(shortcuts, press('KeyK', { ctrlKey: true }))).toBeNull();
  });
});

describe('shortcutConflict', () => {
  it('flags combinations the system already uses', () => {
    expect(shortcutConflict(defaultShortcuts, 'palette', 'mod+c')).toBe('reserved');
  });

  it('names the action already using the combination', () => {
    expect(shortcutConflict(defaultShortcuts, 'palette', 'mod+n')).toBe('quickAdd');
  });

  it('allows keeping the same combination', () => {
    expect(shortcutConflict(defaultShortcuts, 'palette', 'mod+k')).toBeNull();
  });
});

describe('normalizeShortcuts', () => {
  it('fills missing and invalid entries with defaults', () => {
    expect(normalizeShortcuts({ palette: 'mod+p', import: 'k', extra: 'mod+e' })).toEqual({
      ...defaultShortcuts,
      palette: 'mod+p',
    });
    expect(normalizeShortcuts(null)).toEqual(defaultShortcuts);
  });

  it('falls back to defaults when stored values collide', () => {
    expect(normalizeShortcuts({ palette: 'mod+o', import: 'mod+i' })).toEqual({
      ...defaultShortcuts,
      import: 'mod+i',
      palette: 'mod+k',
    });
    expect(normalizeShortcuts({ quickAdd: 'mod+k', palette: 'mod+n' })).toEqual(defaultShortcuts);
  });
});

describe('isShortcut', () => {
  it('needs a modifier unless it is a function key', () => {
    expect(isShortcut('mod+k')).toBe(true);
    expect(isShortcut('f5')).toBe(true);
    expect(isShortcut('k')).toBe(false);
    expect(isShortcut('shift+k')).toBe(false);
    expect(isShortcut(42)).toBe(false);
  });
});

describe('formatShortcut', () => {
  it('shows the keys people press', () => {
    expect(formatShortcut('mod+shift+k')).toBe('Ctrl+Shift+K');
    expect(formatShortcut('mod+alt+1', true)).toBe('Cmd+Option+1');
    expect(formatShortcut('f2')).toBe('F2');
  });
});
