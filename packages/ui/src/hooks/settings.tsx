import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import { createTranslator, type Locale, type Translate } from '../i18n/translate';
import {
  defaultTransactionColumns,
  normalizeColumns,
  type TransactionColumn,
} from '../layout/columns';
import { defaultShortcuts, normalizeShortcuts, type Shortcuts } from '../layout/shortcuts';
import { defaultDashboardWidgets, normalizeWidgets, type DashboardWidget } from '../layout/widgets';
import type { PinLock } from '../security/pin';
import { defaultThemeSettings, type ThemeSettings } from '../theme/theme';
import { useLiveQuery, useStore } from './store';

export type Profile = {
  name: string;
  photo: string | null;
};

export type AppSettings = {
  theme: ThemeSettings;
  locale: Locale;
  monthStartDay: number;
  onboardedAt: string | null;
  closedMonths: string[];
  transactionColumns: TransactionColumn[];
  dashboardWidgets: DashboardWidget[];
  shortcuts: Shortcuts;
  checkForUpdates: boolean;
  profile: Profile;
  pinLock: PinLock | null;
};

export const defaultAppSettings: AppSettings = {
  theme: defaultThemeSettings,
  locale: 'pt-BR',
  monthStartDay: 1,
  onboardedAt: null,
  closedMonths: [],
  transactionColumns: defaultTransactionColumns,
  dashboardWidgets: defaultDashboardWidgets,
  shortcuts: defaultShortcuts,
  checkForUpdates: true,
  profile: { name: '', photo: null },
  pinLock: null,
};

export function mergeSettings(stored: Record<string, unknown>): AppSettings {
  return {
    ...defaultAppSettings,
    ...(stored as Partial<AppSettings>),
    theme: { ...defaultThemeSettings, ...(stored.theme as Partial<ThemeSettings> | undefined) },
    transactionColumns: normalizeColumns(stored.transactionColumns),
    dashboardWidgets: normalizeWidgets(stored.dashboardWidgets),
    shortcuts: normalizeShortcuts(stored.shortcuts),
    profile: { ...defaultAppSettings.profile, ...(stored.profile as Partial<Profile> | undefined) },
  };
}

type SettingsContextValue = {
  settings: AppSettings;
  update: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => Promise<void>;
  t: Translate;
};

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({
  children,
  fallback,
}: {
  children: ReactNode;
  fallback: ReactNode;
}) {
  const store = useStore();
  const { data } = useLiveQuery('settings', (current) => current.settings.all());
  const settings = useMemo(() => (data ? mergeSettings(data) : null), [data]);
  const update = useCallback<SettingsContextValue['update']>(
    (key, value) => store.settings.set(key, value),
    [store],
  );
  const value = useMemo(
    () => (settings ? { settings, update, t: createTranslator(settings.locale) } : null),
    [settings, update],
  );
  if (!value) {
    return fallback;
  }
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const value = useContext(SettingsContext);
  if (!value) {
    throw new Error('useSettings must be used inside SettingsProvider');
  }
  return value;
}

export function useT(): Translate {
  return useSettings().t;
}
