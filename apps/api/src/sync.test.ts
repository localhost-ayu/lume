import { createUlid } from '../../../packages/core/src/index';
import {
  createStore,
  ensureDeviceId,
  migrate,
  type LumeStore,
} from '../../../packages/db/src/index';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from './app';
import type { D1Database } from './d1';
import { createTestD1 } from './testing/d1';
import { createNodeDriver } from '../../../packages/db/src/testing/nodeDriver';
import {
  createInvite,
  createSpace,
  joinSpace,
  listDevices,
  redeemInvite,
  removeDevice,
  serverUrl,
  splitChanges,
  syncOnce,
  SyncError,
  type Fetcher,
} from '../../../packages/ui/src/sync/client';

const base = 'https://sync.test';
let clock: number;
let db: D1Database;
const drivers: { close(): void }[] = [];
const app = createApp();

const fetcher: Fetcher = (url, init) =>
  Promise.resolve(app.request(url.slice(base.length), init, { DB: db }));

async function device(name: string) {
  const driver = createNodeDriver();
  drivers.push(driver);
  await migrate(driver);
  const deviceId = await ensureDeviceId(driver, () => name);
  const store = createStore(driver, {
    deviceId,
    now: () => new Date(clock++).toISOString(),
    newId: () => createUlid(clock++),
  });
  await store.categories.seedDefaults({});
  return store;
}

async function pair() {
  const pc = await device('device-pc');
  await pc.accounts.create({ name: 'Conta', kind: 'checking' });
  const pcConfig = await createSpace(fetcher, base, 'PC');
  await pc.sync.saveConfig(pcConfig);
  await syncOnce(fetcher, pc, pcConfig);

  const phone = await device('device-phone');
  const { code } = await createInvite(fetcher, pcConfig);
  await joinSpace(fetcher, phone, await redeemInvite(fetcher, base, code, 'Celular'));
  return { pc, phone };
}

async function again(store: LumeStore) {
  const config = await store.sync.config();
  return syncOnce(fetcher, store, config!);
}

beforeEach(() => {
  clock = Date.UTC(2026, 11, 5, 12);
  db = createTestD1();
});

afterEach(() => {
  for (const driver of drivers.splice(0)) {
    driver.close();
  }
});

describe('sync through the server', () => {
  it('pairs a second device with an invite and hands it the whole state', async () => {
    const { pc, phone } = await pair();
    expect((await phone.accounts.list()).map((account) => account.name)).toEqual(['Conta']);
    expect((await phone.categories.list()).length).toBe((await pc.categories.list()).length);
    const config = await phone.sync.config();
    expect(config?.key).toBe((await pc.sync.config())?.key);
    expect(config?.lastSyncAt).not.toBeNull();
  });

  it('carries edits both ways and stores only sealed batches', async () => {
    const { pc, phone } = await pair();
    const [account] = await phone.accounts.list();
    await phone.transactions.create({
      accountId: account!.id,
      categoryId: null,
      occurredOn: '2026-12-04',
      amountCents: -1500,
      description: 'Padaria',
    });
    expect(await again(phone)).toMatchObject({ pushed: 1 });
    expect(await again(pc)).toMatchObject({ applied: 1 });
    expect((await pc.transactions.list()).map((t) => t.description)).toEqual(['Padaria']);

    const blobs = await db.prepare('SELECT blob FROM batches').all<{ blob: string }>();
    expect(blobs.results.some((row) => row.blob.includes('Padaria'))).toBe(false);
    expect(await again(pc)).toEqual({ pushed: 0, applied: 0 });
  });

  it('refuses a wrong or used invite', async () => {
    const pc = await device('device-pc');
    const config = await createSpace(fetcher, base, 'PC');
    const { code } = await createInvite(fetcher, config);
    await expect(redeemInvite(fetcher, base, 'ABCDE-FGHJK', 'X')).rejects.toEqual(
      new SyncError('invite'),
    );
    await redeemInvite(fetcher, base, code, 'Celular');
    await expect(redeemInvite(fetcher, base, code, 'Outro')).rejects.toEqual(
      new SyncError('invite'),
    );
    expect(pc.deviceId).toBe('device-pc');
  });

  it('lists devices and turns one off', async () => {
    const { pc, phone } = await pair();
    const pcConfig = (await pc.sync.config())!;
    const devices = await listDevices(fetcher, pcConfig);
    expect(devices.map((entry) => [entry.name, entry.current])).toEqual([
      ['PC', true],
      ['Celular', false],
    ]);
    await removeDevice(fetcher, pcConfig, devices[1]!.id);
    await expect(again(phone)).rejects.toEqual(new SyncError('auth'));
  });

  it('reports an unreachable server', async () => {
    const offline: Fetcher = () => Promise.reject(new TypeError('offline'));
    await expect(createSpace(offline, base, 'PC')).rejects.toEqual(new SyncError('network'));
  });
});

describe('serverUrl', () => {
  it('accepts https addresses and local http only', () => {
    expect(serverUrl('lume-sync.ana.workers.dev/')).toBe('https://lume-sync.ana.workers.dev');
    expect(serverUrl('http://localhost:8787')).toBe('http://localhost:8787');
    expect(serverUrl('http://example.com')).toBeNull();
    expect(serverUrl('   ')).toBeNull();
  });
});

describe('splitChanges', () => {
  it('keeps every batch under the size limit without splitting a change', () => {
    const change = (seq: number) => ({
      seq,
      entity: 'transactions',
      entityId: String(seq),
      op: 'insert' as const,
      payload: { description: 'x'.repeat(40) },
      changedAt: '2026-12-05',
    });
    const changes = Array.from({ length: 10 }, (_, index) => change(index + 1));
    const size = JSON.stringify(changes[0]).length;
    const chunks = splitChanges(changes, size * 3);
    expect(chunks.map((chunk) => chunk.length)).toEqual([3, 3, 3, 1]);
    expect(chunks.flat()).toEqual(changes);
  });
});
