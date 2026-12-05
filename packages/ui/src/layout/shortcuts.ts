export type ShortcutAction = 'quickAdd' | 'palette' | 'import' | 'switchProfile';

export type Shortcuts = Record<ShortcutAction, string>;

export type KeyPress = {
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
};

export const shortcutActions: readonly ShortcutAction[] = [
  'quickAdd',
  'palette',
  'import',
  'switchProfile',
];

export const defaultShortcuts: Shortcuts = {
  quickAdd: 'mod+n',
  palette: 'mod+k',
  import: 'mod+o',
  switchProfile: 'mod+shift+p',
};

const reserved = new Set([
  'mod+a',
  'mod+c',
  'mod+v',
  'mod+x',
  'mod+z',
  'mod+y',
  'mod+shift+z',
  'mod+f',
  'mod+r',
  'mod+w',
  'mod+q',
  'alt+f4',
]);

const shortcutPattern = /^(mod\+)?(alt\+)?(shift\+)?([a-z0-9]|f([1-9]|1[0-2]))$/;

function keyOf(code: string): string | null {
  const letter = /^Key([A-Z])$/.exec(code);
  if (letter?.[1]) {
    return letter[1].toLowerCase();
  }
  const digit = /^Digit([0-9])$/.exec(code);
  if (digit?.[1]) {
    return digit[1];
  }
  return /^F([1-9]|1[0-2])$/.test(code) ? code.toLowerCase() : null;
}

export function isShortcut(value: unknown): value is string {
  if (typeof value !== 'string' || !shortcutPattern.test(value)) {
    return false;
  }
  return value.startsWith('mod+') || value.startsWith('alt+') || /(^|\+)f\d+$/.test(value);
}

export function shortcutFromKeyPress(press: KeyPress): string | null {
  const key = keyOf(press.code);
  if (!key) {
    return null;
  }
  const parts = [
    press.ctrlKey || press.metaKey ? 'mod' : null,
    press.altKey ? 'alt' : null,
    press.shiftKey ? 'shift' : null,
    key,
  ].filter((part): part is string => part !== null);
  const combo = parts.join('+');
  return isShortcut(combo) ? combo : null;
}

export function matchShortcut(shortcuts: Shortcuts, press: KeyPress): ShortcutAction | null {
  const combo = shortcutFromKeyPress(press);
  return combo ? (shortcutActions.find((action) => shortcuts[action] === combo) ?? null) : null;
}

export function shortcutConflict(
  shortcuts: Shortcuts,
  action: ShortcutAction,
  combo: string,
): 'reserved' | ShortcutAction | null {
  if (reserved.has(combo)) {
    return 'reserved';
  }
  return shortcutActions.find((other) => other !== action && shortcuts[other] === combo) ?? null;
}

export function normalizeShortcuts(stored: unknown): Shortcuts {
  const source = typeof stored === 'object' && stored !== null ? stored : {};
  const shortcuts = { ...defaultShortcuts };
  for (const action of shortcutActions) {
    const value = (source as Record<string, unknown>)[action];
    if (isShortcut(value) && shortcutConflict(shortcuts, action, value) === null) {
      shortcuts[action] = value;
    }
  }
  return shortcuts;
}

export function formatShortcut(combo: string, mac = false): string {
  return combo
    .split('+')
    .map((part) => {
      if (part === 'mod') {
        return mac ? 'Cmd' : 'Ctrl';
      }
      if (part === 'alt') {
        return mac ? 'Option' : 'Alt';
      }
      if (part === 'shift') {
        return 'Shift';
      }
      return part.toUpperCase();
    })
    .join('+');
}
