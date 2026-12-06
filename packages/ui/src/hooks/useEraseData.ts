import type { EraseScope } from '@lume/db';
import { useCallback } from 'react';
import { useLiveQuery, useStore } from './store';

type Undo = () => Promise<void>;

export function useEraseData() {
  const store = useStore();
  const counts = useLiveQuery('erase:counts', (s) => s.data.counts());

  const erase = useCallback(
    async (
      scope: EraseScope,
      { clearBackups }: { clearBackups: boolean },
    ): Promise<Undo | null> => {
      if (clearBackups) {
        await store.data.erase(scope);
        await store.backups.clear();
        return null;
      }
      const entry = await store.backups.take('erase');
      await store.data.erase(scope);
      if (!entry) {
        return null;
      }
      return async () => {
        const file = await store.backups.read(entry.id);
        if (file) {
          await store.data.restore(file);
        }
      };
    },
    [store],
  );

  return { counts: counts.data ?? null, erase };
}
