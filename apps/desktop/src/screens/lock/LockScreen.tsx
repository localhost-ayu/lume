import { useSettings, verifyPin, type PinLock } from '@lume/ui';
import { useState } from 'react';
import { MoonMark } from '../../shell/MoonMark';

export function LockScreen({ lock, onUnlock }: { lock: PinLock; onUnlock: () => void }) {
  const { t, settings } = useSettings();
  const [pin, setPin] = useState('');
  const [wrong, setWrong] = useState(false);
  const [checking, setChecking] = useState(false);
  const firstName = settings.profile.name.trim().split(/\s+/)[0] ?? '';

  return (
    <main className="lock">
      <form
        className="lock-form"
        onSubmit={async (event) => {
          event.preventDefault();
          if (checking) {
            return;
          }
          setChecking(true);
          const ok = await verifyPin(pin, lock);
          setChecking(false);
          if (ok) {
            onUnlock();
            return;
          }
          setWrong(true);
          setPin('');
        }}
      >
        <MoonMark size={48} />
        <h1 className="lock-title">
          {firstName ? t('lock.titleNamed', { name: firstName }) : t('lock.title')}
        </h1>
        <input
          className="input lock-input"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={8}
          aria-label={t('lock.pin')}
          aria-invalid={wrong}
          placeholder={t('lock.pin')}
          autoFocus
          value={pin}
          onChange={(event) => {
            setWrong(false);
            setPin(event.target.value.replace(/\D/g, ''));
          }}
        />
        {wrong && <p className="error-text">{t('lock.wrong')}</p>}
        <button className="button" data-variant="primary" type="submit" disabled={checking}>
          {t('lock.unlock')}
        </button>
      </form>
    </main>
  );
}
