import type { AccountKind } from '@lume/db';
import {
  defaultCategoryNames,
  resolvePreset,
  selectPreset,
  useSettings,
  useStore,
  useSystemDark,
  withGlow,
} from '@lume/ui';
import { useState } from 'react';
import { ThemePicker } from '../ThemePicker';

const accountKinds: AccountKind[] = ['checking', 'credit_card', 'cash', 'savings'];
const totalSteps = 3;

export function OnboardingDesktop() {
  const { t, settings, update } = useSettings();
  const store = useStore();
  const systemDark = useSystemDark();
  const [step, setStep] = useState(1);
  const [accountName, setAccountName] = useState(t('account.kind.checking'));
  const [accountKind, setAccountKind] = useState<AccountKind>('checking');
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const theme = settings.theme;
  const activePreset = resolvePreset(theme, systemDark);

  async function createAccount() {
    setSaving(true);
    setFailed(false);
    try {
      const existing = await store.accounts.list();
      if (existing.length === 0) {
        await store.accounts.create({
          name: accountName.trim() || t('account.kind.checking'),
          kind: accountKind,
        });
      }
      await store.categories.seedDefaults(defaultCategoryNames(settings.locale));
      setStep(3);
    } catch (error) {
      console.error(error);
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  async function next() {
    if (step === 1) {
      setStep(2);
    } else if (step === 2) {
      await createAccount();
    } else {
      await update('onboardedAt', new Date().toISOString());
    }
  }

  return (
    <main className="onboarding">
      <form
        className="onboarding-card"
        onSubmit={(event) => {
          event.preventDefault();
          void next();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && step > 1) {
            setStep(step - 1);
          }
        }}
      >
        <p className="muted">{t('onboarding.step', { current: step, total: totalSteps })}</p>

        {step === 1 && (
          <>
            <div>
              <h1>{t('onboarding.theme.title')}</h1>
              <p className="muted">{t('onboarding.theme.body')}</p>
            </div>
            <ThemePicker
              selectedId={activePreset.id}
              glow={theme.glow}
              onSelect={(preset) => void update('theme', selectPreset(theme, preset))}
            />
            <label className="switch">
              <input
                type="checkbox"
                checked={theme.glow}
                onChange={(event) => void update('theme', withGlow(theme, event.target.checked))}
              />
              {t('onboarding.theme.glow')}
            </label>
          </>
        )}

        {step === 2 && (
          <>
            <div>
              <h1>{t('onboarding.account.title')}</h1>
              <p className="muted">{t('onboarding.account.body')}</p>
            </div>
            <div className="account-form">
              <label className="field">
                <span>{t('onboarding.account.name')}</span>
                <input
                  className="input"
                  autoFocus
                  value={accountName}
                  onChange={(event) => setAccountName(event.target.value)}
                />
              </label>
              <label className="field">
                <span>{t('onboarding.account.kind')}</span>
                <select
                  className="select"
                  value={accountKind}
                  onChange={(event) => setAccountKind(event.target.value as AccountKind)}
                >
                  {accountKinds.map((kind) => (
                    <option key={kind} value={kind}>
                      {t(`account.kind.${kind}`)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {failed && <p className="error-text">{t('app.loadError')}</p>}
          </>
        )}

        {step === 3 && (
          <div>
            <h1>{t('onboarding.ready.title')}</h1>
            <p className="muted" style={{ maxWidth: '60ch', marginTop: 6 }}>
              {t('onboarding.ready.body')}
            </p>
          </div>
        )}

        <div className="onboarding-footer">
          {step === 2 && (
            <button
              className="button"
              data-variant="ghost"
              type="button"
              onClick={() => setStep(1)}
            >
              {t('onboarding.back')}
            </button>
          )}
          <button
            className="button push"
            data-variant="primary"
            type="submit"
            disabled={saving}
            key={step}
            autoFocus={step === totalSteps}
          >
            {step === totalSteps ? t('onboarding.finish') : t('onboarding.next')}
          </button>
        </div>
      </form>
    </main>
  );
}
