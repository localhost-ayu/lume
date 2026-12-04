import { backupKeepKey } from '@lume/db';
import { defaultBackupKeep, type BackupEntry } from '@lume/core';
import { useCallback } from 'react';
import { useLiveQuery, useStore } from './store';

type Undo = () => Promise<void>;

export function useBackups() {
  const store = useStore();
  const entries = useLiveQuery('backups:list', (s) => s.backups.list());
  const keep = useLiveQuery(`settings:${backupKeepKey}`, (s) =>
    s.settings.get<number>(backupKeepKey),
  );
  const current = useLiveQuery('backups:current', async (s) => {
    const [transactions, rules] = await Promise.all([s.transactions.list(), s.rules.list()]);
    return { transactions: transactions.length, rules: rules.length };
  });

  const backupNow = useCallback(() => store.backups.take('manual'), [store]);

  const restore = useCallback(
    async (entry: BackupEntry): Promise<Undo> => {
      const file = await store.backups.read(entry.id);
      if (!file) {
        throw new Error(`Backup ${entry.id} is missing`);
      }
      const previous = await store.data.export();
      await store.data.restore(file);
      return () => store.data.restore(previous);
    },
    [store],
  );

  const remove = useCallback((entry: BackupEntry) => store.backups.remove(entry.id), [store]);
  const setKeep = useCallback((count: number) => store.backups.setKeep(count), [store]);

  return {
    available: store.backups.available,
    entries: entries.data ?? [],
    keep: keep.data ?? defaultBackupKeep,
    current: current.data ?? null,
    loading: entries.loading,
    error: entries.error,
    backupNow,
    restore,
    remove,
    setKeep,
  };
}
