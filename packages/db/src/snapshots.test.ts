import { createUlid } from '@lume/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SqlDriver } from './driver';
import { migrate } from './migrations';
import {
  createSnapshots,
  memorySnapshotFiles,
  snapshotFileName,
  type SnapshotFiles,
} from './snapshots';
import { createStore, ensureDeviceId, type LumeStore } from './store';
import { createNodeDriver } from './testing/nodeDriver';

let driver: SqlDriver & { close(): void };
let files: SnapshotFiles;
let store: LumeStore;
let clock: number;

beforeEach(async () => {
  driver = createNodeDriver();
  await migrate(driver);
  clock = Date.UTC(2026, 11, 3, 12);
  const now = () => new Date((clock += 1000)).toISOString();
  files = memorySnapshotFiles();
  const deviceId = await ensureDeviceId(driver, () => 'device-a');
  store = createStore(
    driver,
    { deviceId, now, newId: () => createUlid(clock++) },
    { snapshots: createSnapshots(driver, files, now) },
  );
});

afterEach(() => driver.close());

describe('snapshots', () => {
  it('takes, lists, reads and removes snapshots with counts', async () => {
    const accountId = await store.accounts.create({ name: 'Conta', kind: 'checking' });
    await store.transactions.create({
      accountId,
      categoryId: null,
      occurredOn: '2026-12-01',
      amountCents: -100,
      description: 'pão',
    });
    const entry = await store.backups.take('manual', 'antes de mexer');
    expect(entry).toMatchObject({ reason: 'manual', detail: 'antes de mexer', transactions: 1 });
    expect(entry!.bytes).toBeGreaterThan(0);
    expect((await store.backups.read(entry!.id))?.tables.transactions).toHaveLength(1);

    await store.backups.remove(entry!.id);
    expect(await store.backups.list()).toEqual([]);
    expect(await files.read(snapshotFileName(entry!.id))).toBeNull();
  });

  it('keeps only the newest automatic snapshots and every manual one', async () => {
    await store.backups.setKeep(2);
    const manual = await store.backups.take('manual');
    for (let index = 0; index < 4; index++) {
      await store.backups.take('daily');
    }
    const list = await store.backups.list();
    expect(list.map((entry) => entry.reason)).toEqual(['daily', 'daily', 'manual']);
    expect(list.at(-1)?.id).toBe(manual!.id);

    await store.backups.setKeep(1);
    expect((await store.backups.list()).map((entry) => entry.reason)).toEqual(['daily', 'manual']);
  });

  it('skips a snapshot before the first migration', async () => {
    const empty = createNodeDriver();
    const snapshots = createSnapshots(
      empty,
      memorySnapshotFiles(),
      () => '2026-12-03T12:00:00.000Z',
    );
    expect(await snapshots.take('update')).toBeNull();
    empty.close();
  });
});
