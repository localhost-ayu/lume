import { createUlid, needsDailyBackup, toIsoDate } from '@lume/core';
import {
  createSnapshots,
  createStore,
  ensureDeviceId,
  memorySnapshotFiles,
  migrate,
  type LumeStore,
  type SnapshotFiles,
  type SqlDriver,
} from '@lume/db';
import { invoke, isTauri } from '@tauri-apps/api/core';

const tauriDriver: SqlDriver = {
  select: (sql, params = []) => invoke('db_select', { sql, params }),
  batch: (statements) => invoke('db_batch', { statements }),
};

const tauriSnapshotFiles: SnapshotFiles = {
  read: (name) => invoke<string | null>('snapshot_read', { name }),
  write: (name, contents) => invoke('snapshot_write', { name, contents }),
  remove: (name) => invoke('snapshot_remove', { name }),
  clear: () => invoke('snapshot_clear'),
};

async function openDriver(): Promise<{ driver: SqlDriver; files: SnapshotFiles; native: boolean }> {
  if (isTauri()) {
    return { driver: tauriDriver, files: tauriSnapshotFiles, native: true };
  }
  if (import.meta.env.DEV) {
    const { createBrowserDriver } = await import('./browserDriver');
    return { driver: await createBrowserDriver(), files: memorySnapshotFiles(), native: false };
  }
  throw new Error('Lume needs the desktop shell to open its database');
}

export async function openStore(): Promise<LumeStore> {
  const { driver, files, native } = await openDriver();
  const now = () => new Date().toISOString();
  const snapshots = createSnapshots(driver, files, now);
  await migrate(driver, {
    beforeMigrate: async () => {
      if (native) {
        await invoke<string>('db_backup');
      }
      await snapshots.take('update');
    },
  });
  if (needsDailyBackup(await snapshots.list(), toIsoDate(new Date()))) {
    await snapshots.take('daily');
  }
  const deviceId = await ensureDeviceId(driver, () => createUlid());
  return createStore(driver, { deviceId, now, newId: () => createUlid() }, { snapshots });
}
