import { createUlid } from '@lume/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SqlDriver } from './driver';
import { migrate } from './migrations';
import { createSnapshots, memorySnapshotFiles } from './snapshots';
import { createStore, ensureDeviceId, type LumeStore } from './store';
import { isNewer, parseChangePackage, type ChangePackage } from './syncEngine';
import { createNodeDriver } from './testing/nodeDriver';

let clock: number;
const open: (SqlDriver & { close(): void })[] = [];

async function device(name: string, seed = true) {
  const driver = createNodeDriver();
  open.push(driver);
  await migrate(driver);
  const deviceId = await ensureDeviceId(driver, () => name);
  const now = () => new Date(clock++).toISOString();
  const store = createStore(
    driver,
    { deviceId, now, newId: () => createUlid(clock++) },
    { snapshots: createSnapshots(driver, memorySnapshotFiles(), now) },
  );
  if (seed) {
    await store.categories.seedDefaults({});
  }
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

async function send(from: LumeStore, to: LumeStore) {
  const parsed = parseChangePackage(
    JSON.parse(JSON.stringify(await from.sync.ownPackage())),
    to.deviceId,
  );
  if (!parsed.ok) {
    throw new Error(parsed.problem);
  }
  return to.sync.apply(parsed.package);
}

beforeEach(() => {
  clock = Date.UTC(2026, 11, 5, 12);
});

afterEach(() => {
  for (const driver of open.splice(0)) {
    driver.close();
  }
});

describe('change packages', () => {
  it('gives a joining device the whole state through the baseline', async () => {
    const a = await device('device-a');
    const { transactionId } = await addSpending(a.store);
    const b = await device('device-b');
    await addSpending(b.store);
    await b.store.sync.join();

    const result = await send(a.store, b.store);

    expect(result.applied).toBeGreaterThan(0);
    expect((await b.store.transactions.list()).map((t) => t.id)).toEqual([transactionId]);
    expect((await b.store.categories.list()).map((c) => c.id)).toEqual(
      (await a.store.categories.list()).map((c) => c.id),
    );
    expect(await b.store.rules.memory()).toEqual(await a.store.rules.memory());
    expect(await b.store.settings.get('locale')).toBe('en');
    expect((await b.store.backups.list()).map((entry) => entry.reason)).toContain('sync');
  });

  it('ignores a package it already applied', async () => {
    const a = await device('device-a');
    await addSpending(a.store);
    const b = await device('device-b', false);
    await b.store.sync.join();
    await send(a.store, b.store);
    const again = await send(a.store, b.store);

    expect(again.applied).toBe(0);
    expect(again.repeated).toBeGreaterThan(0);
    const [memory] = await b.store.rules.memory();
    expect(memory?.count).toBe(1);
  });

  it('does not send the history from before the baseline twice', async () => {
    const a = await device('device-a');
    await addSpending(a.store);
    await a.store.rules.remember('ifood', (await a.store.categories.list())[0]!.id);
    const pkg = await a.store.sync.ownPackage();
    const memory = pkg.changes.filter((change) => change.entity === 'merchant_memory');
    expect(memory).toHaveLength(1);
    expect(memory[0]?.payload.delta).toBe(2);
  });

  it('keeps the latest edit on both devices', async () => {
    const a = await device('device-a');
    const { transactionId } = await addSpending(a.store);
    const b = await device('device-b', false);
    await b.store.sync.join();
    await send(a.store, b.store);

    await a.store.transactions.update(transactionId, { description: 'from a' });
    await b.store.transactions.update(transactionId, { description: 'from b' });
    await send(a.store, b.store);
    await send(b.store, a.store);

    const [onA] = await a.store.transactions.list();
    const [onB] = await b.store.transactions.list();
    expect(onA?.description).toBe('from b');
    expect(onB?.description).toBe('from b');
  });

  it('sends new rows and deletions both ways without echoing them back', async () => {
    const a = await device('device-a');
    const { accountId, transactionId } = await addSpending(a.store);
    const b = await device('device-b', false);
    await b.store.sync.join();
    await send(a.store, b.store);

    const created = await b.store.transactions.create({
      accountId,
      categoryId: null,
      occurredOn: '2026-11-03',
      amountCents: -1500,
      description: 'Padaria',
    });
    await b.store.transactions.remove(transactionId);
    await send(b.store, a.store);

    expect((await a.store.transactions.list()).map((t) => t.id)).toEqual([created]);
    const echoes = await a.driver.select("SELECT seq FROM changes WHERE device_id = 'device-b'");
    expect(echoes).toEqual([]);
  });

  it('carries merchant memory as deltas after a restore', async () => {
    const a = await device('device-a');
    const { categoryId } = await addSpending(a.store);
    const b = await device('device-b', false);
    await b.store.sync.join();
    await send(a.store, b.store);

    const file = await a.store.data.export();
    await a.store.rules.remember('ifood', categoryId);
    await a.store.rules.remember('uber', categoryId);
    await a.store.data.restore(file);
    await send(a.store, b.store);

    expect(await b.store.rules.memory()).toEqual(await a.store.rules.memory());
  });

  it('refuses invalid, newer and own packages', async () => {
    const a = await device('device-a');
    const pkg: ChangePackage = await a.store.sync.ownPackage();
    expect(parseChangePackage({ ...pkg, changes: [{ seq: 'x' }] })).toEqual({
      ok: false,
      problem: 'invalid',
    });
    expect(parseChangePackage({ ...pkg, schemaVersion: 999 })).toEqual({
      ok: false,
      problem: 'newer',
    });
    expect(parseChangePackage(pkg, 'device-a')).toEqual({ ok: false, problem: 'own' });
    expect(parseChangePackage(pkg, 'device-b').ok).toBe(true);
  });

  it('skips changes for unknown tables and rows it never had', async () => {
    const b = await device('device-b', false);
    const result = await b.store.sync.apply({
      format: 'lume-changes',
      formatVersion: 1,
      schemaVersion: 1,
      deviceId: 'device-a',
      changes: [
        { seq: 1, entity: 'secrets', entityId: 'x', op: 'insert', payload: {}, changedAt: 'z' },
        {
          seq: 2,
          entity: 'accounts',
          entityId: 'missing',
          op: 'update',
          payload: { name: 'Nope' },
          changedAt: '2026-12-05T12:00:00.000Z',
        },
      ],
    });
    expect(result).toEqual({ applied: 0, skipped: 2, repeated: 0 });
    const [peer] = await b.driver.select<{ last_seq: number }>('SELECT last_seq FROM sync_peers');
    expect(peer?.last_seq).toBe(2);
  });
});

describe('isNewer', () => {
  it('compares the time first and the device as a tie-break', () => {
    expect(isNewer({ updatedAt: 'b', deviceId: 'a' }, { updatedAt: 'a', deviceId: 'z' })).toBe(
      true,
    );
    expect(isNewer({ updatedAt: 'a', deviceId: 'b' }, { updatedAt: 'a', deviceId: 'a' })).toBe(
      true,
    );
    expect(isNewer({ updatedAt: 'a', deviceId: 'a' }, { updatedAt: 'a', deviceId: 'a' })).toBe(
      false,
    );
  });
});
