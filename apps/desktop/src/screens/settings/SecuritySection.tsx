import { createPinLock, isValidPin, useSettings, verifyPin } from '@lume/ui';
import { useState } from 'react';
import { useToast } from '../../shell/useToast';

function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

export function SecuritySection() {
  const { t, settings, update } = useSettings();
  const toast = useToast();
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [current, setCurrent] = useState('');
  const [problem, setProblem] = useState<'invalid' | 'mismatch' | 'wrong' | null>(null);
  const lock = settings.pinLock;

  return (
    <div className="settings-sub">
      <h3 className="settings-sub-title">{t('settings.security')}</h3>
      <p className="muted">{t('settings.security.hint')}</p>
      {lock ? (
        <form
          className="inline-form"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!(await verifyPin(current, lock))) {
              setProblem('wrong');
              return;
            }
            setProblem(null);
            setCurrent('');
            await update('pinLock', null);
            toast({ message: t('settings.security.removed') });
          }}
        >
          <input
            className="input"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={8}
            aria-label={t('settings.security.current')}
            placeholder={t('settings.security.current')}
            value={current}
            onChange={(event) => setCurrent(digitsOnly(event.target.value))}
          />
          <button className="button" type="submit">
            {t('settings.security.remove')}
          </button>
        </form>
      ) : (
        <form
          className="inline-form"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!isValidPin(pin)) {
              setProblem('invalid');
              return;
            }
            if (pin !== confirm) {
              setProblem('mismatch');
              return;
            }
            setProblem(null);
            await update('pinLock', await createPinLock(pin));
            setPin('');
            setConfirm('');
            toast({ message: t('settings.security.set') });
          }}
        >
          <input
            className="input"
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            maxLength={8}
            aria-label={t('settings.security.new')}
            placeholder={t('settings.security.new')}
            value={pin}
            onChange={(event) => setPin(digitsOnly(event.target.value))}
          />
          <input
            className="input"
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            maxLength={8}
            aria-label={t('settings.security.confirm')}
            placeholder={t('settings.security.confirm')}
            value={confirm}
            onChange={(event) => setConfirm(digitsOnly(event.target.value))}
          />
          <button className="button" type="submit">
            {t('settings.security.create')}
          </button>
        </form>
      )}
      {problem && <p className="error-text">{t(`settings.security.${problem}`)}</p>}
    </div>
  );
}
