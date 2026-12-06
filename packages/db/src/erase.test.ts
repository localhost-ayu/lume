import { createUlid } from '@lume/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SqlDriver } from './driver';
import { keepEverythingElse } from './erase';
import { migrate } from './migrations';
import { createSnapshots, memorySnapshotFiles } from './snapshots';
import { createStore, ensureDeviceId, type LumeStore } from './store';
import { createNodeDriver } from './testing/nodeDriver';

let driver: SqlDriver & { close(): void };
let store: LumeStore;
let clock: number;
let accountId: string;
let categoryId: string;

beforeEach(async () => {
  driver = createNodeDriver();
  await migrate(driver);
  clock = Date.UTC(2026, 11, 6, 12);
  const now = () => new Date(clock++).toISOString();
  const deviceId = await ensureDeviceId(driver, () => 'device-a');
  store = createStore(
    driver,
    { deviceId, now, newId: () => createUlid(clock++) },
    { snapshots: createSnapshots(driver, memorySnapshotFiles(), now) },
  );
  await store.categories.seedDefaults({});
  accountId = await store.accounts.create({ name: 'Conta', kind: 'checking' });
  const [category] = await store.categories.list();
  categoryId = category!.id;

  const transactionId = await store.transactions.create({
    accountId,
    categoryId,
    occurredOn: '2026-12-01',
    amountCents: -3290,
    description: 'Padaria',
  });
  const tagId = await store.tags.create('viagem');
  await store.tags.setForTransaction(transactionId, [tagId!]);
  await store.rules.create({
    categoryId,
    matchField: 'merchant_key',
    matchType: 'contains',
    pattern: 'padaria',
  });
  await driver.batch([
    {
      sql: `INSERT INTO import_batches (id, account_id, parser_id, file_name, file_hash, status, created_at)
            VALUES ('batch-1', ?, 'ofx', 'extrato.ofx', 'hash-1', 'committed', '2026-12-01T00:00:00Z')`,
      params: [accountId],
    },
    {
      sql: `INSERT INTO merchant_memory (merchant_key, category_id, count, last_used_at)
            VALUES ('padaria', ?, 3, '2026-12-01T00:00:00Z')`,
      params: [categoryId],
    },
  ]);
});

afterEach(() => driver.close());

const live = async (table: string) => {
  const [row] = await driver.select<{ total: number }>(
    `SELECT COUNT(*) AS total FROM ${table} WHERE deleted_at IS NULL`,
  );
  return row?.total ?? 0;
};

describe('erasing data', () => {
  it('counts what there is to erase', async () => {
    expect(await store.data.counts()).toEqual({
      transactions: 1,
      imports: 1,
      rules: 1,
      recurrences: 0,
      tags: 1,
      customFields: 0,
    });
  });

  it('erases transactions and imports and keeps the rest', async () => {
    await store.data.erase(keepEverythingElse);

    expect(await live('transactions')).toBe(0);
    expect(await live('transaction_tags')).toBe(0);
    expect(await driver.select('SELECT id FROM import_batches')).toEqual([]);
    expect(await live('accounts')).toBe(1);
    expect(await live('category_rules')).toBe(1);
    expect(await live('tags')).toBe(1);
    expect(await driver.select('SELECT count FROM merchant_memory')).toEqual([{ count: 3 }]);
  });

  it('logs every deletion so other devices erase too', async () => {
    await store.data.erase(keepEverythingElse);

    const deletes = await driver.select<{ entity: string }>(
      "SELECT entity FROM changes WHERE op = 'delete' ORDER BY entity",
    );
    expect(deletes.map((row) => row.entity)).toEqual(['transaction_tags', 'transactions']);
  });

  it('erases rules, learned categories and tags when asked', async () => {
    await store.data.erase({ ...keepEverythingElse, rules: true, tags: true });

    expect(await live('category_rules')).toBe(0);
    expect(await live('tags')).toBe(0);
    expect(await driver.select('SELECT * FROM merchant_memory')).toEqual([]);
    expect(await live('categories')).toBeGreaterThan(0);
  });

  it('can be undone by restoring the backup taken before', async () => {
    const entry = await store.backups.take('erase');
    await store.data.erase({ ...keepEverythingElse, rules: true, tags: true });

    await store.data.restore((await store.backups.read(entry!.id))!);

    expect(await live('transactions')).toBe(1);
    expect(await live('transaction_tags')).toBe(1);
    expect(await live('category_rules')).toBe(1);
    expect(await driver.select('SELECT count FROM merchant_memory')).toEqual([{ count: 3 }]);
  });

  it('clears every backup', async () => {
    await store.backups.take('manual');
    await store.backups.clear();
    expect(await store.backups.list()).toEqual([]);
  });
});
