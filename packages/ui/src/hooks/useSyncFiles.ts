import {
  changePackageFileName,
  parseChangePackage,
  type ApplyResult,
  type ChangePackage,
  type ParsedPackage,
} from '@lume/db';
import { useCallback } from 'react';
import type { ExportedFile } from './useDataExport';
import { useLiveQuery, useStore } from './store';

export function readChangePackage(text: string, ownDeviceId: string): ParsedPackage {
  try {
    return parseChangePackage(JSON.parse(text), ownDeviceId);
  } catch {
    return { ok: false, problem: 'invalid' };
  }
}

export function useSyncFiles() {
  const store = useStore();
  const { data: status, loading } = useLiveQuery('sync-status', (current) => current.sync.status());

  const exportChanges = useCallback(async (): Promise<ExportedFile> => {
    const pkg = await store.sync.ownPackage();
    return {
      fileName: changePackageFileName(new Date().toISOString()),
      mimeType: 'application/json',
      contents: JSON.stringify(pkg),
    };
  }, [store]);

  const read = useCallback((text: string) => readChangePackage(text, store.deviceId), [store]);

  const apply = useCallback(
    async (pkg: ChangePackage, join: boolean): Promise<ApplyResult> => {
      if (join) {
        await store.sync.join();
      }
      return store.sync.apply(pkg);
    },
    [store],
  );

  return {
    deviceId: store.deviceId,
    status,
    loading,
    needsJoin: status ? !status.joined && status.peers.length === 0 : false,
    exportChanges,
    read,
    apply,
  };
}
