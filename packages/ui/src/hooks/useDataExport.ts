import { csvStyles, formatCsvAmount, toCsv, type DateRange } from '@lume/core';
import {
  backupFileName,
  parseBackup,
  type Account,
  type BackupFile,
  type Category,
  type CustomField,
  type Transaction,
} from '@lume/db';
import { useCallback } from 'react';
import type { Locale, Translate } from '../i18n/translate';
import { useSettings } from './settings';
import { useStore } from './store';

const byteOrderMark = String.fromCharCode(0xfeff);

export type ExportedFile = {
  fileName: string;
  mimeType: string;
  contents: string | Uint8Array<ArrayBuffer>;
};

export type BackupSummary = {
  exportedAt: string;
  accounts: number;
  transactions: number;
};

function countLive(backup: BackupFile, table: string): number {
  return (backup.tables[table] ?? []).filter((row) => row.deleted_at == null).length;
}

export function summarizeBackup(backup: BackupFile): BackupSummary {
  return {
    exportedAt: backup.exportedAt,
    accounts: countLive(backup, 'accounts'),
    transactions: countLive(backup, 'transactions'),
  };
}

export type CsvExtras = {
  tagNames?: ReadonlyMap<string, readonly string[]>;
  fields?: readonly CustomField[];
  fieldValues?: ReadonlyMap<string, Record<string, string>>;
};

export function transactionsCsv(
  transactions: readonly Transaction[],
  accounts: readonly Account[],
  categories: readonly Category[],
  locale: Locale,
  t: Translate,
  { tagNames = new Map(), fields = [], fieldValues = new Map() }: CsvExtras = {},
): string {
  const style = csvStyles[locale];
  const accountNames = new Map(accounts.map((account) => [account.id, account.name]));
  const categoryNames = new Map(categories.map((category) => [category.id, category.name]));
  const header = [
    t('csv.date'),
    t('csv.description'),
    t('csv.amount'),
    t('csv.account'),
    t('csv.category'),
    t('csv.tags'),
    t('csv.notes'),
    ...fields.map((field) => field.name),
  ];
  const rows = [...transactions]
    .sort(
      (a, b) => a.occurredOn.localeCompare(b.occurredOn) || a.createdAt.localeCompare(b.createdAt),
    )
    .map((transaction) => [
      transaction.occurredOn,
      transaction.description,
      formatCsvAmount(transaction.amountCents, style.decimal),
      accountNames.get(transaction.accountId) ?? '',
      transaction.isTransfer
        ? t('transfer.label')
        : transaction.splits.length > 0
          ? transaction.splits
              .map((split) => categoryNames.get(split.categoryId ?? '') ?? '')
              .join(' + ')
          : (categoryNames.get(transaction.categoryId ?? '') ?? ''),
      (tagNames.get(transaction.id) ?? []).join(', '),
      transaction.notes ?? '',
      ...fields.map((field) => fieldValues.get(transaction.id)?.[field.id] ?? ''),
    ]);
  return toCsv([header, ...rows], style.separator);
}

export function useDataExport() {
  const store = useStore();
  const { settings, t } = useSettings();

  const exportBackup = useCallback(async (): Promise<ExportedFile> => {
    const backup = await store.data.export();
    return {
      fileName: backupFileName(backup.exportedAt),
      mimeType: 'application/json',
      contents: JSON.stringify(backup, null, 2),
    };
  }, [store]);

  const exportTransactions = useCallback(
    async (range?: DateRange, label?: string): Promise<ExportedFile> => {
      const [transactions, accounts, categories, tags, tagIds, fields, fieldValues] =
        await Promise.all([
          store.transactions.list(range),
          store.accounts.list({ includeArchived: true }),
          store.categories.list(),
          store.tags.list(),
          store.tags.byTransaction(),
          store.customFields.list('transaction'),
          store.customFields.valuesByEntity('transaction'),
        ]);
      const nameById = new Map(tags.map((tag) => [tag.id, tag.name]));
      const tagNames = new Map(
        [...tagIds].map(([transactionId, ids]) => [
          transactionId,
          ids.map((id) => nameById.get(id) ?? ''),
        ]),
      );
      const today = new Date().toISOString().slice(0, 10);
      return {
        fileName: `lume-transacoes-${label ?? today}.csv`,
        mimeType: 'text/csv',
        contents: `${byteOrderMark}${transactionsCsv(transactions, accounts, categories, settings.locale, t, { tagNames, fields, fieldValues })}`,
      };
    },
    [store, settings.locale, t],
  );

  const restore = useCallback(
    async (backup: BackupFile) => {
      const previous = await store.data.export();
      await store.data.restore(backup);
      return () => store.data.restore(previous);
    },
    [store],
  );

  return { exportBackup, exportTransactions, readBackup: parseBackup, restore };
}
