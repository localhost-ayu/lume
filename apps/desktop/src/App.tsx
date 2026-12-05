import type { LumeStore } from '@lume/db';
import { createTranslator, SettingsProvider, StoreProvider, useSettings } from '@lume/ui';
import { useCallback, useEffect, useState } from 'react';
import { openStore } from './data/openStore';
import { Onboarding } from './screens';
import { LockScreen } from './screens/lock/LockScreen';
import { Shell } from './shell/Shell';
import { ToastProvider } from './shell/toasts';
import { ThemeApplier } from './theme/ThemeApplier';

const bootText = createTranslator('pt-BR');

type Boot = { state: 'loading' } | { state: 'ready'; store: LumeStore } | { state: 'error' };

export function App() {
  const [boot, setBoot] = useState<Boot>({ state: 'loading' });

  const load = useCallback(() => {
    openStore().then(
      (store) => setBoot({ state: 'ready', store }),
      (error: unknown) => {
        console.error(error);
        setBoot({ state: 'error' });
      },
    );
  }, []);

  useEffect(load, [load]);

  if (boot.state === 'loading') {
    return <BootMessage text={bootText('app.loading')} />;
  }
  if (boot.state === 'error') {
    return (
      <div className="boot">
        <p className="error-text">{bootText('app.loadError')}</p>
        <button
          className="button"
          type="button"
          onClick={() => {
            setBoot({ state: 'loading' });
            load();
          }}
        >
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

function BootMessage({ text }: { text: string }) {
  return (
    <div className="boot" aria-busy="true">
      <p>{text}</p>
    </div>
  );
}
