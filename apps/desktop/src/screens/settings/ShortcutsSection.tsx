import {
  defaultShortcuts,
  shortcutActions,
  shortcutConflict,
  shortcutFromKeyPress,
  useSettings,
  type ShortcutAction,
} from '@lume/ui';
import { useState } from 'react';
import { shortcutLabel } from '../../format';

const fixedShortcuts = [
  { keys: ['Ctrl+Enter'], labels: ['shortcut.confirmImport', 'shortcut.closeMonth'] },
  { keys: ['[', ']'], labels: ['command.previousMonth', 'command.nextMonth'] },
  { keys: ['↑', '↓'], labels: ['shortcut.navigate'] },
  { keys: ['Enter'], labels: ['shortcut.edit'] },
  { keys: ['Delete'], labels: ['shortcut.delete'] },
] as const;

export function ShortcutsSection() {
  const { t, settings, update } = useSettings();
  const [recording, setRecording] = useState<ShortcutAction | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const shortcuts = settings.shortcuts;

  function stop() {
    setRecording(null);
    setProblem(null);
  }

  function record(action: ShortcutAction, event: React.KeyboardEvent) {
    if (event.key === 'Tab') {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Escape') {
      stop();
      return;
    }
    const combo = shortcutFromKeyPress(event.nativeEvent);
    if (combo) {
      apply(action, combo);
    }
  }

  function apply(action: ShortcutAction, combo: string) {
    const conflict = shortcutConflict(shortcuts, action, combo);
    if (conflict === 'reserved') {
      setProblem(t('settings.shortcuts.reserved'));
    } else if (conflict) {
      setProblem(t('settings.shortcuts.taken', { name: t(`shortcut.${conflict}`) }));
    } else {
      stop();
      void update('shortcuts', { ...shortcuts, [action]: combo });
    }
  }

  return (
    <>
      <h2 className="settings-card-title">{t('settings.section.shortcuts')}</h2>
      {shortcutActions.map((action) => {
        const isRecording = recording === action;
        const name = t(`shortcut.${action}`);
        return (
          <div key={action} className="settings-row">
            <span>{name}</span>
            <span className="settings-shortcut">
              {isRecording ? (
                <span className="settings-recording">{t('settings.shortcuts.press')}</span>
              ) : (
                <kbd className="kbd">{shortcutLabel(shortcuts[action])}</kbd>
              )}
              {!isRecording && shortcuts[action] !== defaultShortcuts[action] && (
                <button
                  className="link-button"
                  type="button"
                  onClick={() => apply(action, defaultShortcuts[action])}
                >
                  {t('settings.shortcuts.reset')}
                </button>
              )}
              <button
                className="button settings-shortcut-button"
                type="button"
                aria-pressed={isRecording}
                aria-label={t('settings.shortcuts.change', { name })}
                onClick={() => {
                  setProblem(null);
                  setRecording(isRecording ? null : action);
                }}
                onBlur={() => {
                  if (isRecording) {
                    stop();
                  }
                }}
                onKeyDown={(event) => {
                  if (isRecording) {
                    record(action, event);
                  }
                }}
              >
                {isRecording ? t('settings.shortcuts.cancel') : t('settings.shortcuts.edit')}
              </button>
            </span>
          </div>
        );
      })}
      {problem && (
        <p className="error-text" role="alert">
          {problem}
        </p>
      )}
      <h3 className="panel-title settings-subtitle">{t('settings.shortcuts.fixed')}</h3>
      {fixedShortcuts.map((shortcut) => (
        <div key={shortcut.keys.join()} className="settings-row settings-row-quiet">
          <span>{shortcut.labels.map((label) => t(label)).join(' / ')}</span>
          <span className="settings-shortcut">
            {shortcut.keys.map((key) => (
              <kbd key={key} className="kbd">
                {key}
              </kbd>
            ))}
          </span>
        </div>
      ))}
    </>
  );
}
