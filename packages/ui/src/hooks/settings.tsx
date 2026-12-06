import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import {
  balanceViews,
  embeddedCdi,
  fixedDayRule,
  isMonthStartRule,
  isValidCdiPercent,
  type BalanceView,
  type CdiRate,
  monthStartDays,
  type MonthStartRule,
  type WeekStart,
} from '@lume/core';
import { createTranslator, type Locale, type Translate } from '../i18n/translate';
import {
  defaultTransactionColumns,
  normalizeColumns,
  type TransactionColumn,
} from '../layout/columns';
import { defaultShortcuts, normalizeShortcuts, type Shortcuts } from '../layout/shortcuts';
import {
  defaultDashboardWidgets,
  defaultWidgetSizes,
  normalizeWidgets,
  normalizeWidgetSizes,
  type DashboardWidget,
  type WidgetSizes,
} from '../layout/widgets';
import type { PinLock } from '../security/pin';
import { defaultThemeSettings, normalizeThemeSettings, type ThemeSettings } from '../theme/theme';
import { useLiveQuery, useStore } from './store';

export type Profile = {
  name: string;
  photo: string | null;
  avatarColor: number;
  mark: string | null;
  statementNames: string[];
};

export function statementNames(profile: Profile): string[] {
  const names = profile.statementNames.map((name) => name.trim()).filter(Boolean);
  return names.length > 0 ? names : [profile.name.trim()].filter(Boolean);
}

export const avatarColors: readonly (readonly [string, string])[] = [
  ['#FFB8DE', '#B7A6FF'],
  ['#FFE1A8', '#FFB8DE'],
  ['#8FD3FF', '#9BE7C4'],
  ['#B7A6FF', '#8FD3FF'],
  ['#F2F2F2', '#7A7A7A'],
];

export function avatarGradient(index: number): string {
  const [from, to] = avatarColors[index] ?? avatarColors[0] ?? ['#FFB8DE', '#B7A6FF'];
  return `radial-gradient(circle at 30% 30%, #FFFFFF, ${from} 50%, ${to})`;
}

export type { WeekStart };

export type AppSettings = {
  theme: ThemeSettings;
  locale: Locale;
  monthStart: MonthStartRule;
  cdi: CdiRate | null;
  homeBalance: BalanceView;
  weekStart: WeekStart;
  onboardedAt: string | null;
  closedMonths: string[];
  transactionColumns: TransactionColumn[];
  dashboardWidgets: DashboardWidget[];
  dashboardSizes: WidgetSizes;
  shortcuts: Shortcuts;
  checkForUpdates: boolean;
  profile: Profile;
  pinLock: PinLock | null;
};

export const defaultAppSettings: AppSettings = {
  theme: defaultThemeSettings,
  locale: 'pt-BR',
  monthStart: fixedDayRule(1),
  cdi: null,
  homeBalance: 'all',
  weekStart: 'sunday',
  onboardedAt: null,
  closedMonths: [],
  transactionColumns: defaultTransactionColumns,
  dashboardWidgets: defaultDashboardWidgets,
  dashboardSizes: defaultWidgetSizes,
  shortcuts: defaultShortcuts,
  checkForUpdates: true,
  profile: { name: '', photo: null, avatarColor: 0, mark: null, statementNames: [] },
  pinLock: null,
};

function storedMonthStart(stored: Record<string, unknown>): MonthStartRule {
  if (isMonthStartRule(stored.monthStart)) {
    return stored.monthStart;
  }
  const day = Number(stored.monthStartDay);
  return Number.isInteger(day) && day >= 1
    ? fixedDayRule(Math.min(day, monthStartDays))
    : fixedDayRule(1);
}

export function describeMonthStart(rule: MonthStartRule, t: Translate): string {
  return rule.kind === 'businessDay'
    ? t('monthStart.businessDay', { nth: rule.nth })
    : t('monthStart.day', { day: rule.day });
}

function storedCdi(value: unknown): CdiRate | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const rate = value as Partial<CdiRate>;
  return typeof rate.annualPercent === 'number' &&
    isValidCdiPercent(rate.annualPercent) &&
    typeof rate.asOf === 'string'
    ? { annualPercent: rate.annualPercent, asOf: rate.asOf }
    : null;
}

export function cdiInUse(settings: AppSettings): CdiRate & { custom: boolean } {
  return settings.cdi ? { ...settings.cdi, custom: true } : { ...embeddedCdi, custom: false };
}

export function mergeSettings(stored: Record<string, unknown>): AppSettings {
  const current = { ...stored };
  delete current.monthStartDay;
  return {
    ...defaultAppSettings,
    ...(current as Partial<AppSettings>),
    monthStart: storedMonthStart(stored),
    cdi: storedCdi(stored.cdi),
    homeBalance: balanceViews.includes(stored.homeBalance as BalanceView)
      ? (stored.homeBalance as BalanceView)
      : 'all',
    theme: normalizeThemeSettings(stored.theme as Record<string, unknown> | undefined),
    transactionColumns: normalizeColumns(stored.transactionColumns),
    dashboardWidgets: normalizeWidgets(stored.dashboardWidgets),
    dashboardSizes: normalizeWidgetSizes(stored.dashboardSizes),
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
