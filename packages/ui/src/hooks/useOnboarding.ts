import { fixedDayRule } from '@lume/core';
import type { AccountKind, ImportRow } from '@lume/db';
import { useEffect, useState } from 'react';
import { defaultCategoryNames } from '../i18n/translate';
import { useSettings } from './settings';
import { useStore } from './store';
import { useStatementImport } from './useStatementImport';

export function useMissingDefaultCategories() {
  const store = useStore();
  const { settings } = useSettings();
  const locale = settings.locale;

  useEffect(() => {
    void store.categories.seedMissing(defaultCategoryNames(locale));
  }, [store, locale]);
}

export const onboardingSteps = ['theme', 'account', 'statement', 'review'] as const;
export type OnboardingStep = (typeof onboardingSteps)[number];

export const onboardingAccountKinds: AccountKind[] = ['checking', 'credit_card', 'savings', 'cash'];
export const onboardingStartDays = [1, 5, 10, 15];

export type StatementSummary = {
  batchId: string;
  parserLabel: string;
  fileName: string;
  isCard: boolean;
  from: string;
  to: string;
  categorized: number;
  needYou: number;
  duplicates: number;
  netCents: number;
  rows: ImportRow[];
};

export type StatementState =
  | { state: 'idle' }
  | { state: 'reading'; fileName: string }
  | { state: 'failed'; reason: 'empty' | 'unknown-format' | 'error' }
  | ({ state: 'done' } & StatementSummary);

export function summarizeStagedRows(rows: readonly ImportRow[]) {
  const fresh = rows.filter((row) => row.status === 'new');
  const dates = rows.map((row) => row.occurredOn).sort();
  return {
    from: dates[0] ?? '',
    to: dates[dates.length - 1] ?? '',
    categorized: fresh.filter((row) => row.categoryId ?? row.suggestion).length,
    needYou: fresh.filter((row) => !(row.categoryId ?? row.suggestion)).length,
    duplicates: rows.filter((row) => row.status === 'duplicate').length,
    netCents: fresh.reduce((sum, row) => sum + row.amountCents, 0),
  };
}

export function useOnboarding() {
  const { t, settings, update } = useSettings();
  const store = useStore();
  const { prepare, stage } = useStatementImport();
  const [step, setStep] = useState<OnboardingStep>('theme');
  const [accountName, setAccountName] = useState(t('account.kind.checking'));
  const [accountKind, setAccountKind] = useState<AccountKind>('checking');
  const [accountId, setAccountId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [statement, setStatement] = useState<StatementState>({ state: 'idle' });
  const index = onboardingSteps.indexOf(step);

  async function createAccount() {
    setSaving(true);
    setFailed(false);
    try {
      const existing = await store.accounts.list();
      const id =
        existing[0]?.id ??
        (await store.accounts.create({
          name: accountName.trim() || t('account.kind.checking'),
          kind: accountKind,
        }));
      await store.categories.seedDefaults(defaultCategoryNames(settings.locale));
      setAccountId(id);
      setStep('statement');
    } catch (error) {
      console.error(error);
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  async function importStatement(fileName: string, bytes: Uint8Array) {
    if (!accountId) {
      return;
    }
    setStatement({ state: 'reading', fileName });
    try {
      const result = await prepare(fileName, bytes);
      if (!result.ok) {
        setStatement({ state: 'failed', reason: result.reason });
        return;
      }
      const isCard = result.prepared.parser.accountKind === 'credit_card';
      const card = isCard
        ? (await store.accounts.list()).find((account) => account.kind === 'credit_card')
        : undefined;
      const target = !isCard
        ? accountId
        : (card?.id ??
          (await store.accounts.create({
            name: t('account.kind.credit_card'),
            kind: 'credit_card',
          })));
      const batchId = await stage(result.prepared, target);
      const rows = await store.imports.listRows(batchId);
      setStatement({
        state: 'done',
        batchId,
        parserLabel: result.prepared.parser.label,
        fileName,
        isCard: isCard && accountKind !== 'credit_card',
        rows,
        ...summarizeStagedRows(rows),
      });
    } catch (error) {
      console.error(error);
      setStatement({ state: 'failed', reason: 'error' });
    }
  }

  async function next() {
    if (step === 'theme') {
      setStep('account');
    } else if (step === 'account') {
      await createAccount();
    } else if (step === 'statement') {
      setStep('review');
    }
  }

  return {
    step,
    index,
    next,
    back: () => setStep(onboardingSteps[Math.max(index - 1, 0)] ?? 'theme'),
    skipStatement: () => setStep('review'),
    canNext:
      step === 'theme' ||
      (step === 'account' && !saving) ||
      (step === 'statement' && statement.state === 'done'),
    accountName,
    setAccountName,
    accountKind,
    setAccountKind,
    startDay: settings.monthStart.kind === 'day' ? settings.monthStart.day : null,
    setStartDay: (day: number) => void update('monthStart', fixedDayRule(day)),
    saving,
    failed,
    statement,
    importStatement,
    resetStatement: () => setStatement({ state: 'idle' }),
    finish: () => update('onboardedAt', new Date().toISOString()),
  };
}
