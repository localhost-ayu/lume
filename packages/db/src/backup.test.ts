import { createUlid } from '@lume/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { backupFormat, currentSchemaVersion, parseBackup } from './backup';
import type { SqlDriver } from './driver';
import { migrate } from './migrations';
import { createSnapshots, memorySnapshotFiles } from './snapshots';
import { createStore, ensureDeviceId, type LumeStore } from './store';
import { createNodeDriver } from './testing/nodeDriver';

let clock: number;
const open: (SqlDriver & { close(): void })[] = [];

async function freshStore(deviceName: string) {
  const driver = createNodeDriver();
  open.push(driver);
  await migrate(driver);
  const deviceId = await ensureDeviceId(driver, () => deviceName);
  const now = () => new Date(clock++).toISOString();
  const store = createStore(
    driver,
    { deviceId, now, newId: () => createUlid(clock++) },
    { snapshots: createSnapshots(driver, memorySnapshotFiles(), now) },
  );
  await store.categories.seedDefaults({});
  return { driver, store };
}

async function addSpending(store: LumeStore) {
  const accountId = await store.accounts.create({ name: 'Conta', kind: 'checking' });
  const [category] = await store.categories.list();
  const transactionId = await store.transactions.create({
    accountId,
    categoryId: category!.id,
    occurredOn: '2026-11-02',
    amountCents: -3290,
    description: 'iFood',
  });
  await store.rules.remember('ifood', category!.id);
  await store.settings.set('locale', 'en');
  return { accountId, categoryId: category!.id, transactionId };
}

beforeEach(() => {
  clock = Date.UTC(2026, 11, 3, 12);
});

afterEach(() => {
  for (const driver of open.splice(0)) {
    driver.close();
  }
});

describe('export and restore', () => {
  it('round-trips data into another database', async () => {
    const source = await freshStore('device-a');
    const { transactionId } = await addSpending(source.store);
    const file = await source.store.data.export();

    const target = await freshStore('device-b');
    const parsed = parseBackup(JSON.stringify(file));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    await target.store.data.restore(parsed.backup);

    expect((await target.store.backups.list()).map((entry) => entry.reason)).toEqual(['restore']);
    const [transaction] = await target.store.transactions.list();
    expect(transaction).toMatchObject({
      id: transactionId,
      description: 'iFood',
      amountCents: -3290,
    });
    expect(await target.store.accounts.list()).toHaveLength(1);
    expect(await target.store.rules.memory()).toHaveLength(1);
    expect(await target.store.settings.get('locale')).toBe('en');
    const sourceCategories = await source.store.categories.list();
    expect((await target.store.categories.list()).map((c) => c.id)).toEqual(
      sourceCategories.map((c) => c.id),
    );
  });

  it('soft-deletes local rows that are not in the backup and logs every change', async () => {
    const source = await freshStore('device-a');
    await addSpending(source.store);
    const file = await source.store.data.export();

    const target = await freshStore('device-b');
    const local = await addSpending(target.store);
    await target.store.data.restore(file);

    const transactions = await target.store.transactions.list();
    expect(transactions.map((t) => t.id)).not.toContain(local.transactionId);
    const [deleted] = await target.driver.select<{ deleted_at: string | null }>(
      'SELECT deleted_at FROM transactions WHERE id = ?',
      [local.transactionId],
    );
    expect(deleted?.deleted_at).not.toBeNull();
    const logged = await target.driver.select<{ entity: string; op: string; device_id: string }>(
      `SELECT entity, op, device_id FROM changes WHERE entity_id = ? ORDER BY seq`,
      [local.transactionId],
    );
    expect(logged.at(-1)).toEqual({ entity: 'transactions', op: 'delete', device_id: 'device-b' });
  });

  it('restoring the same backup twice is stable', async () => {
    const { store } = await freshStore('device-a');
    await addSpending(store);
    const file = await store.data.export();
    await store.data.restore(file);
    await store.data.restore(file);
    expect(await store.transactions.list()).toHaveLength(1);
    expect(await store.categories.list()).toHaveLength(file.tables.categories!.length);
  });

  it('backs up before committing an import', async () => {
    const { store } = await freshStore('device-a');
    const accountId = await store.accounts.create({ name: 'Conta', kind: 'checking' });
    const batchId = await store.imports.stage({
      accountId,
      parserId: 'nubank-account-csv',
      fileName: 'extrato.csv',
      fileHash: 'abc',
      issues: [],
      lines: [
        {
          line: 2,
          occurredOn: '2026-11-02',
          amountCents: -3290,
          rawDescription: 'IFOOD',
          externalId: null,
        },
      ],
    });
    await store.imports.commit(batchId);
    expect(await store.backups.list()).toMatchObject([
      { reason: 'import', detail: 'extrato.csv', transactions: 0 },
    ]);
  });
});

describe('parseBackup', () => {
  const valid = {
    format: backupFormat,
    formatVersion: 1,
    schemaVersion: 1,
    exportedAt: '2026-12-03T12:00:00.000Z',
    tables: { accounts: [{ id: 'a', name: 'Conta' }] },
  };

  it('accepts older schemas and fills missing tables', () => {
    const parsed = parseBackup(JSON.stringify(valid));
    expect(parsed.ok && parsed.backup.tables.transactions).toEqual([]);
  });

  it.each([
    ['not json', '{'],
    ['another format', JSON.stringify({ ...valid, format: 'other' })],
    ['rows without id', JSON.stringify({ ...valid, tables: { accounts: [{ name: 'x' }] } })],
    ['nested values', JSON.stringify({ ...valid, tables: { accounts: [{ id: 'a', x: {} }] } })],
    ['table not a list', JSON.stringify({ ...valid, tables: { accounts: {} } })],
  ])('rejects %s', (_, text) => {
    expect(parseBackup(text)).toEqual({ ok: false, problem: 'invalid' });
  });

  it('rejects backups from a newer version', () => {
    const newer = { ...valid, schemaVersion: currentSchemaVersion() + 1 };
    expect(parseBackup(JSON.stringify(newer))).toEqual({ ok: false, problem: 'newer' });
  });
});
