import type { LumeStore } from '@lume/db';
import { createTranslator, SettingsProvider, StoreProvider, useSettings } from '@lume/ui';
import { invoke } from '@tauri-apps/api/core';
import { relaunch } from '@tauri-apps/plugin-process';
import { useCallback, useEffect, useState } from 'react';
import { openStore } from './data/openStore';
import { Onboarding } from './screens';
import { LockScreen } from './screens/lock/LockScreen';
import { Shell } from './shell/Shell';
import { ToastProvider } from './shell/toasts';
import { ThemeApplier } from './theme/ThemeApplier';

const bootText = createTranslator('pt-BR');

type Boot =
  { state: 'loading' } | { state: 'ready'; store: LumeStore } | { state: 'error'; locked: boolean };

export function App() {
  const [boot, setBoot] = useState<Boot>({ state: 'loading' });

  const load = useCallback(() => {
    openStore().then(
      (store) => setBoot({ state: 'ready', store }),
      (error: unknown) => {
        console.error(error);
        setBoot({ state: 'error', locked: isLockedDatabase(error) });
      },
    );
  }, []);

  useEffect(load, [load]);

  if (boot.state === 'loading') {
    return <BootMessage text={bootText('app.loading')} />;
  }
  if (boot.state === 'error') {
    const retry = () => {
      setBoot({ state: 'loading' });
      load();
    };
    return boot.locked ? (
      <LockedData onRetry={retry} />
    ) : (
      <div className="boot">
        <p className="error-text">{bootText('app.loadError')}</p>
        <button className="button" type="button" onClick={retry}>
          {bootText('app.retry')}
        </button>
      </div>
    );
  }

  return (
    <StoreProvider store={boot.store}>
      <SettingsProvider fallback={<BootMessage text={bootText('app.loading')} />}>
        <ThemeApplier />
        <ToastProvider>
          <Root />
        </ToastProvider>
      </SettingsProvider>
    </StoreProvider>
  );
}

function Root() {
  const { settings } = useSettings();
  const [unlocked, setUnlocked] = useState(() => !settings.pinLock);
  const [firstReview, setFirstReview] = useState<string | null>(null);
  if (!settings.onboardedAt) {
    return <Onboarding onFinish={setFirstReview} />;
  }
  if (settings.pinLock && !unlocked) {
    return <LockScreen lock={settings.pinLock} onUnlock={() => setUnlocked(true)} />;
  }
  return <Shell firstReview={firstReview} />;
}

function isLockedDatabase(error: unknown): boolean {
  return String(error).includes('database-unavailable');
}

function LockedData({ onRetry }: { onRetry: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [failed, setFailed] = useState(false);

  async function startEmpty() {
    try {
      await invoke<string>('db_set_aside');
      await relaunch();
    } catch (error) {
      console.error(error);
      setFailed(true);
    }
  }

  return (
    <div className="boot boot-locked" role="alert">
      <h1>{bootText('app.locked.title')}</h1>
      <p>{bootText('app.locked.body')}</p>
      {confirming && <p className="muted">{bootText('app.locked.confirm')}</p>}
      {failed && <p className="error-text">{bootText('app.locked.failed')}</p>}
      <div className="boot-actions">
        <button className="button" data-variant="primary" type="button" onClick={onRetry}>
          {bootText('app.retry')}
        </button>
        <button
          className="button"
          type="button"
          onClick={() => (confirming ? void startEmpty() : setConfirming(true))}
        >
          {bootText(confirming ? 'app.locked.startEmptyConfirm' : 'app.locked.startEmpty')}
        </button>
      </div>
    </div>
  );
}

function BootMessage({ text }: { text: string }) {
  return (
    <div className="boot" aria-busy="true">
      <p>{text}</p>
    </div>
  );
}
