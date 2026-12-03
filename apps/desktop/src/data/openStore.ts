import { createUlid } from '@lume/core';
import { createStore, ensureDeviceId, migrate, type LumeStore, type SqlDriver } from '@lume/db';
import { invoke, isTauri } from '@tauri-apps/api/core';

const tauriDriver: SqlDriver = {
  select: (sql, params = []) => invoke('db_select', { sql, params }),
  batch: (statements) => invoke('db_batch', { statements }),
};

async function backupBeforeMigrate() {
  await invoke<string>('db_backup');
}

async function openDriver(): Promise<{ driver: SqlDriver; backup?: () => Promise<void> }> {
  if (isTauri()) {
    return { driver: tauriDriver, backup: backupBeforeMigrate };
  }
  if (import.meta.env.DEV) {
    const { createBrowserDriver } = await import('./browserDriver');
    return { driver: await createBrowserDriver() };
  }
  throw new Error('Lume needs the desktop shell to open its database');
}

export async function openStore(): Promise<LumeStore> {
  const { driver, backup } = await openDriver();
  await migrate(driver, backup ? { beforeMigrate: backup } : {});
  const deviceId = await ensureDeviceId(driver, () => createUlid());
  return createStore(
    driver,
    {
      deviceId,
      now: () => new Date().toISOString(),
      newId: () => createUlid(),
    },
    backup ? { backup } : {},
  );
}
