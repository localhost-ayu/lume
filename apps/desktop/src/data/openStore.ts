import { createUlid } from '@lume/core';
import { createStore, ensureDeviceId, migrate, type LumeStore, type SqlDriver } from '@lume/db';
import { invoke } from '@tauri-apps/api/core';

const tauriDriver: SqlDriver = {
  select: (sql, params = []) => invoke('db_select', { sql, params }),
  batch: (statements) => invoke('db_batch', { statements }),
};

export async function openStore(): Promise<LumeStore> {
  await migrate(tauriDriver, {
    beforeMigrate: async () => {
      await invoke<string>('db_backup');
    },
  });
  const deviceId = await ensureDeviceId(tauriDriver, () => createUlid());
  return createStore(tauriDriver, {
    deviceId,
    now: () => new Date().toISOString(),
    newId: () => createUlid(),
  });
}
