import type { SqlDriver, Statement } from './driver';
import { accountsRepository } from './repositories/accounts';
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
import type { WriteContext } from './sync';

export type RepositoryDeps = {
  driver: SqlDriver;
  context: WriteContext;
  write: (statements: Statement[]) => Promise<void>;
  backup: () => Promise<void>;
};

export type StoreOptions = {
  backup?: () => Promise<void>;
};

export function createStore(driver: SqlDriver, context: WriteContext, options: StoreOptions = {}) {
  const listeners = new Set<() => void>();

  async function write(statements: Statement[]) {
    await driver.batch(statements);
    for (const listener of listeners) {
      listener();
    }
  }

  const deps: RepositoryDeps = {
    driver,
    context,
    write,
    backup: options.backup ?? (async () => {}),
  };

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
    categories: categoriesRepository(deps),
    transactions: transactionsRepository(deps),
    settings: settingsRepository(deps),
    rules: rulesRepository(deps),
    imports: importsRepository(deps),
    recurrences: recurrencesRepository(deps),
    transfers: transfersRepository(deps),
    data: dataRepository(deps),
    customFields: customFieldsRepository(deps),
    tags: tagsRepository(deps),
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
