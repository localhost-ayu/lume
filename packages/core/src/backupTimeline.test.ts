import { describe, expect, it } from 'vitest';
import {
  backupDiff,
  backupsToDrop,
  needsDailyBackup,
  newestFirst,
  type BackupEntry,
  type BackupReason,
} from './backupTimeline';

const entry = (id: string, createdAt: string, reason: BackupReason): BackupEntry => ({
  id,
  createdAt,
  reason,
  detail: null,
  transactions: 0,
  rules: 0,
  bytes: 0,
});

const entries = [
  entry('a', '2026-12-01T10:00:00.000Z', 'daily'),
  entry('b', '2026-12-02T10:00:00.000Z', 'manual'),
  entry('c', '2026-12-03T10:00:00.000Z', 'import'),
  entry('d', '2026-12-04T10:00:00.000Z', 'daily'),
];

describe('backup timeline', () => {
  it('sorts newest first', () => {
    expect(newestFirst(entries).map((item) => item.id)).toEqual(['d', 'c', 'b', 'a']);
  });

  it('drops the oldest automatic backups and keeps manual ones', () => {
    expect(backupsToDrop(entries, 2).map((item) => item.id)).toEqual(['a']);
    expect(backupsToDrop(entries, 1).map((item) => item.id)).toEqual(['c', 'a']);
    expect(backupsToDrop(entries, 10)).toEqual([]);
  });

  it('asks for a daily backup once per local day', () => {
    const noon = new Date(2026, 11, 4, 12).toISOString();
    expect(needsDailyBackup([entry('x', noon, 'import')], '2026-12-04')).toBe(false);
    expect(needsDailyBackup([entry('x', noon, 'import')], '2026-12-05')).toBe(true);
    expect(needsDailyBackup([], '2026-12-05')).toBe(true);
  });

  it('tells what came after a backup', () => {
    expect(
      backupDiff({ transactions: 1284, rules: 41 }, { transactions: 1231, rules: 40 }),
    ).toEqual({ transactions: 53, rules: 1 });
  });
});
