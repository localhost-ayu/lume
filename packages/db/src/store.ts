import type { BackupReason } from '@lume/core';
import type { SqlDriver, Statement } from './driver';
import { accountsRepository } from './repositories/accounts';
import { alertsRepository } from './repositories/alerts';
import { balanceChecksRepository } from './repositories/balanceChecks';
import { categoriesRepository } from './repositories/categories';
import { customFieldsRepository } from './repositories/customFields';
import { dataRepository } from './repositories/data';
import { importsRepository } from './repositories/imports';
import { recurrencesRepository } from './repositories/recurrences';
import { rulesRepository } from './repositories/rules';
import { transfersRepository } from './repositories/transfers';
import { settingsRepository } from './repositories/settings';
import { tagsRepository } from './repositories/tags';
import { transactionsRepository } from './repositories/transactions';
import { backupKeepKey, type Snapshots } from './snapshots';
import type { WriteContext } from './sync';
import {
  applyStatements,
  baselineStatements,
  buildChangePackage,
  joinStatements,
  lastSeq,
  ownChanges,
  readSyncConfig,
  syncConfigStatement,
  syncStatus,
  type SyncConfig,
  type ApplyResult,
  type ChangePackage,
} from './syncEngine';

export type RepositoryDeps = {
  driver: SqlDriver;
  context: WriteContext;
  write: (statements: Statement[]) => Promise<void>;
  backup: (reason: BackupReason, detail?: string | null) => Promise<void>;
};

export type StoreOptions = {
  snapshots?: Snapshots;
};

export function createStore(driver: SqlDriver, context: WriteContext, options: StoreOptions = {}) {
  const listeners = new Set<() => void>();

  function notify() {
    for (const listener of listeners) {
      listener();
    }
  }

  async function write(statements: Statement[]) {
    await driver.batch(statements);
    notify();
  }

  const deps: RepositoryDeps = {
    driver,
    context,
    write,
    backup: async (reason, detail = null) => {
      await options.snapshots?.take(reason, detail);
    },
  };
  const settings = settingsRepository(deps);

  return {
    deviceId: context.deviceId,
    write,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    accounts: accountsRepository(deps),
    alerts: alertsRepository(deps),
    balanceChecks: balanceChecksRepository(deps),
    categories: categoriesRepository(deps),
    transactions: transactionsRepository(deps),
    settings,
    backups: {
      available: options.snapshots !== undefined,
      list: async () => (await options.snapshots?.list()) ?? [],
      take: async (reason: BackupReason, detail: string | null = null) => {
        const entry = (await options.snapshots?.take(reason, detail)) ?? null;
        notify();
        return entry;
      },
      read: async (id: string) => (await options.snapshots?.read(id)) ?? null,
      remove: async (id: string) => {
        await options.snapshots?.remove(id);
        notify();
      },
      clear: async () => {
        await options.snapshots?.clear();
        notify();
      },
      async setKeep(count: number) {
        await settings.set(backupKeepKey, count);
        await options.snapshots?.rotate();
        notify();
      },
    },
    rules: rulesRepository(deps),
    imports: importsRepository(deps),
    recurrences: recurrencesRepository(deps),
    transfers: transfersRepository(deps),
    data: dataRepository(deps),
    customFields: customFieldsRepository(deps),
    tags: tagsRepository(deps),
    sync: {
      status: () => syncStatus(driver),
      config: () => readSyncConfig(driver),
      saveConfig: (config: SyncConfig | null) => write([syncConfigStatement(config)]),
      async ownPackage(afterSeq = 0): Promise<ChangePackage> {
        const baseline = await baselineStatements(driver, context);
        if (baseline.length > 0) {
          await write(baseline);
        }
        return buildChangePackage(
          context.deviceId,
          await ownChanges(driver, context.deviceId, afterSeq),
        );
      },
      async pendingPackage(afterSeq: number): Promise<{ pkg: ChangePackage; upTo: number }> {
        const baseline = await baselineStatements(driver, context);
        if (baseline.length > 0) {
          await write(baseline);
        }
        const upTo = await lastSeq(driver);
        const changes = await ownChanges(driver, context.deviceId, afterSeq);
        return {
          pkg: buildChangePackage(
            context.deviceId,
            changes.filter((change) => change.seq <= upTo),
          ),
          upTo,
        };
      },
      async apply(pkg: ChangePackage): Promise<ApplyResult> {
        const { statements, result } = await applyStatements(driver, pkg, context.now());
        if (statements.length > 1) {
          await write(statements);
        }
        return result;
      },
      async join(): Promise<void> {
        await deps.backup('sync');
        await driver.batch(await joinStatements(driver));
      },
    },
  };
}

export type LumeStore = ReturnType<typeof createStore>;

export async function ensureDeviceId(driver: SqlDriver, newId: () => string): Promise<string> {
  const [row] = await driver.select<{ value: string }>(
    "SELECT value FROM local_meta WHERE key = 'device_id'",
  );
  if (row) {
    return row.value;
  }
  const deviceId = newId();
  await driver.batch([
    { sql: "INSERT INTO local_meta (key, value) VALUES ('device_id', ?)", params: [deviceId] },
  ]);
  return deviceId;
}
