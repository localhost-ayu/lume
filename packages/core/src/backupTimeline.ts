import { toIsoDate, type IsoDate } from './dates';

export type BackupReason = 'daily' | 'import' | 'update' | 'manual' | 'restore' | 'sync' | 'erase';

export type BackupEntry = {
  id: string;
  createdAt: string;
  reason: BackupReason;
  detail: string | null;
  transactions: number;
  rules: number;
  bytes: number;
};

export const backupKeepOptions = [5, 10, 20] as const;
export const defaultBackupKeep = 10;

export function isManualBackup(entry: Pick<BackupEntry, 'reason'>): boolean {
  return entry.reason === 'manual';
}

export function newestFirst(entries: readonly BackupEntry[]): BackupEntry[] {
  return [...entries].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function backupsToDrop(entries: readonly BackupEntry[], keep: number): BackupEntry[] {
  return newestFirst(entries)
    .filter((entry) => !isManualBackup(entry))
    .slice(Math.max(0, keep));
}

export function needsDailyBackup(entries: readonly BackupEntry[], today: IsoDate): boolean {
  return !entries.some((entry) => toIsoDate(new Date(entry.createdAt)) === today);
}

export type BackupDiff = { transactions: number; rules: number };

export function backupDiff(
  current: Pick<BackupEntry, 'transactions' | 'rules'>,
  entry: Pick<BackupEntry, 'transactions' | 'rules'>,
): BackupDiff {
  return {
    transactions: current.transactions - entry.transactions,
    rules: current.rules - entry.rules,
  };
}
