import {
  defaultShortcuts,
  shortcutActions,
  shortcutConflict,
  shortcutFromKeyPress,
  useSettings,
  type ShortcutAction,
} from '@lume/ui';
import { useState, type ReactNode } from 'react';
import { shortcutLabel } from '../../format';

export function ShortcutsSection({ fixed }: { fixed: ReactNode }) {
  const { t, settings, update } = useSettings();
  const [recording, setRecording] = useState<ShortcutAction | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const shortcuts = settings.shortcuts;

  function record(action: ShortcutAction, event: React.KeyboardEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Escape') {
      setRecording(null);
      setProblem(null);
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
      setProblem(null);
      setRecording(null);
      void update('shortcuts', { ...shortcuts, [action]: combo });
    }
  }

  return (
    <section>
      <h2>{t('settings.shortcuts')}</h2>
      <p className="muted">{t('settings.shortcuts.hint')}</p>
      <dl className="shortcut-list">
        {shortcutActions.map((action) => {
          const isRecording = recording === action;
          return (
            <div key={action} className="shortcut-row">
              <dt>
                <button
                  className="kbd kbd-button"
                  type="button"
                  aria-label={t('settings.shortcuts.change', { name: t(`shortcut.${action}`) })}
                  aria-pressed={isRecording}
                  onClick={() => {
                    setProblem(null);
                    setRecording(isRecording ? null : action);
                  }}
                  onBlur={() => {
                    if (isRecording) {
                      setRecording(null);
                      setProblem(null);
                    }
                  }}
                  onKeyDown={(event) => {
                    if (isRecording) {
                      record(action, event);
                    }
                  }}
                >
                  {isRecording
                    ? t('settings.shortcuts.recording')
                    : shortcutLabel(shortcuts[action])}
                </button>
              </dt>
              <dd>
                {t(`shortcut.${action}`)}
                {shortcuts[action] !== defaultShortcuts[action] && (
                  <button
                    className="link-button"
                    type="button"
                    onClick={() => apply(action, defaultShortcuts[action])}
                  >
                    {t('settings.shortcuts.reset')}
                  </button>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
      {problem && (
        <p className="error-text" role="alert">
          {problem}
        </p>
      )}
      <h3 className="shortcut-subtitle">{t('settings.shortcuts.fixed')}</h3>
      {fixed}
    </section>
  );
}
