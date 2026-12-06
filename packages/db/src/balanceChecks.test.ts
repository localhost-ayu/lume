import { createUlid } from '@lume/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SqlDriver } from './driver';
import { migrate, migrations } from './migrations';
import { createStore, ensureDeviceId, type LumeStore } from './store';
import { createNodeDriver } from './testing/nodeDriver';

let driver: SqlDriver & { close(): void };
let store: LumeStore;
let clock: number;
let accountId: string;

beforeEach(async () => {
  driver = createNodeDriver();
  await migrate(driver);
  clock = Date.UTC(2026, 11, 6, 12);
  const deviceId = await ensureDeviceId(driver, () => 'device-a');
  store = createStore(driver, {
    deviceId,
    now: () => new Date(clock++).toISOString(),
    newId: () => createUlid(clock++),
  });
  accountId = await store.accounts.create({ name: 'Conta', kind: 'checking' });
});

afterEach(() => driver.close());

function add(occurredOn: string, amountCents: number) {
  return store.transactions.create({
    accountId,
    categoryId: null,
    occurredOn,
    amountCents,
    description: 'x',
  });
}

describe('balance checks', () => {
  it('anchors the balance on the latest check and records the gap', async () => {
    await add('2026-12-01', 100000);
    await add('2026-12-04', -20000);
    const first = await store.balanceChecks.record({
      accountId,
      checkedOn: '2026-12-04',
      amountCents: 120000,
      source: 'user',
    });
    expect(first).toMatchObject({ computedCents: 80000, differenceCents: 40000, since: null });
    await add('2026-12-05', -1000);
    expect((await store.accounts.balances('2026-12-06')).get(accountId)).toBe(119000);
    expect((await store.balanceChecks.states('2026-12-06')).get(accountId)).toEqual({
      cents: 119000,
      anchored: true,
    });

    const second = await store.balanceChecks.record({
      accountId,
      checkedOn: '2026-12-06',
      amountCents: 119000,
      source: 'confirmed',
    });
    expect(second).toMatchObject({
      differenceCents: 0,
      since: '2026-12-04',
      transactionCount: 1,
    });
    expect((await store.balanceChecks.list(accountId)).map((check) => check.source)).toEqual([
      'user',
      'confirmed',
    ]);
  });

  it('keeps today when an older month comes in later', async () => {
    await add('2026-12-02', -5000);
    await store.balanceChecks.record({
      accountId,
      checkedOn: '2026-12-06',
      amountCents: 50000,
      source: 'user',
    });
    await add('2026-11-10', -30000);
    await add('2026-11-05', 300000);
    const balances = await store.accounts.balances('2026-12-06');
    expect(balances.get(accountId)).toBe(50000);
    expect((await store.accounts.balances('2026-11-30')).get(accountId)).toBe(55000);
  });

  it('is partial without checks and undoes a check', async () => {
    await add('2026-12-02', -5000);
    expect((await store.balanceChecks.states('2026-12-06')).get(accountId)).toEqual({
      cents: -5000,
      anchored: false,
    });
    const check = await store.balanceChecks.record({
      accountId,
      checkedOn: '2026-12-06',
      amountCents: 1000,
      source: 'user',
    });
    await store.balanceChecks.remove(check.id);
    expect((await store.accounts.balances('2026-12-06')).get(accountId)).toBe(-5000);
    const logged = await driver.select<{ entity: string; op: string }>(
      "SELECT entity, op FROM changes WHERE entity = 'balance_checks' ORDER BY seq",
    );
    expect(logged.map((row) => row.op)).toEqual(['insert', 'delete']);
  });

  it('stores how much an account yields', async () => {
    await store.accounts.update(accountId, { yieldCdiPercent: 115, yieldProduct: ' turbo ' });
    expect((await store.accounts.list())[0]).toMatchObject({
      yieldCdiPercent: 115,
      yieldProduct: 'turbo',
    });
    await store.accounts.update(accountId, { yieldCdiPercent: -3 });
    expect((await store.accounts.list())[0]?.yieldCdiPercent).toBeNull();
  });
});

describe('yield estimates', () => {
  it('estimates from the last check for accounts that yield', async () => {
    const other = await store.accounts.create({ name: 'Outra', kind: 'checking' });
    await store.accounts.update(accountId, { yieldCdiPercent: 100 });
    await store.balanceChecks.record({
      accountId,
      checkedOn: '2026-12-01',
      amountCents: 5000000,
      source: 'user',
    });
    await store.balanceChecks.record({
      accountId,
      checkedOn: '2026-12-04',
      amountCents: 10000000,
      source: 'user',
    });
    await store.balanceChecks.record({
      accountId: other,
      checkedOn: '2026-12-04',
      amountCents: 10000000,
      source: 'user',
    });
    const estimates = await store.balanceChecks.yieldEstimates('2026-12-07', 13.65);
    expect(estimates.get(accountId)).toEqual({ sinceOn: '2026-12-04', cents: 5079 });
    expect(estimates.has(other)).toBe(false);
  });
});

describe('reminders', () => {
  it('asks about accounts never checked or checked over 30 days ago', async () => {
    const savings = await store.accounts.create({ name: 'Guardado', kind: 'savings' });
    const fresh = await store.accounts.create({ name: 'Nova', kind: 'checking' });
    await add('2026-11-10', 30000);
    await add('2026-11-20', -1000);
    await store.balanceChecks.record({
      accountId,
      checkedOn: '2026-11-01',
      amountCents: 5000,
      source: 'user',
    });
    await store.balanceChecks.record({
      accountId: fresh,
      checkedOn: '2026-11-20',
      amountCents: 0,
      source: 'user',
    });
    expect(await store.balanceChecks.reminders('2026-12-06')).toEqual([
      {
        accountId,
        latest: expect.objectContaining({ checkedOn: '2026-11-01' }),
        lumeCents: 34000,
        transactionsSince: 2,
      },
      { accountId: savings, latest: null, lumeCents: 0, transactionsSince: 0 },
    ]);
  });
});

describe('history', () => {
  it('lists checks newest first with the gap and the yield estimate', async () => {
    await store.accounts.update(accountId, { yieldCdiPercent: 100 });
    await store.balanceChecks.record({
      accountId,
      checkedOn: '2026-12-04',
      amountCents: 10000000,
      source: 'user',
    });
    const latest = await store.balanceChecks.record({
      accountId,
      checkedOn: '2026-12-07',
      amountCents: 10006000,
      source: 'user',
    });
    const [newest, oldest] = await store.balanceChecks.history(accountId, 13.65);
    expect(newest).toMatchObject({
      id: latest.id,
      differenceCents: 6000,
      previousOn: '2026-12-04',
      estimatedYieldCents: 5079,
    });
    expect(oldest).toMatchObject({ previousOn: null, estimatedYieldCents: null });

    await store.balanceChecks.explain(latest.id, 5079);
    expect((await store.balanceChecks.history(accountId, 13.65))[0]?.differenceCents).toBe(921);
  });
});

describe('migration of opening balances', () => {
  it('turns a non-zero opening balance into a check on the last transaction day', async () => {
    const old = createNodeDriver();
    await migrate(old, { available: migrations.filter((migration) => migration.version < 16) });
    const sync = `'2026-11-01T10:00:00.000Z', '2026-11-01T10:00:00.000Z', 'device-a'`;
    await old.batch([
      {
        sql: `INSERT INTO accounts (id, name, kind, currency, opening_balance_cents, created_at, updated_at, device_id)
       VALUES ('a1', 'Conta', 'checking', 'BRL', 10000, ${sync}),
              ('a2', 'Outra', 'checking', 'BRL', 0, ${sync}),
              ('a3', 'Guardado', 'savings', 'BRL', 7000, ${sync})`,
      },
    ]);
    await old.batch([
      {
        sql: `INSERT INTO transactions (id, account_id, occurred_on, amount_cents, description, source, created_at, updated_at, device_id)
       VALUES ('t1', 'a1', '2026-11-20', -2500, 'x', 'manual', ${sync}),
              ('t2', 'a1', '2026-12-03', 500, 'y', 'manual', ${sync})`,
      },
    ]);
    await migrate(old);
    const checks = await old.select<{
      id: string;
      account_id: string;
      checked_on: string;
      amount_cents: number;
    }>('SELECT id, account_id, checked_on, amount_cents FROM balance_checks ORDER BY id');
    expect(checks).toEqual([
      { id: 'opening-a1', account_id: 'a1', checked_on: '2026-12-03', amount_cents: 8000 },
      { id: 'opening-a3', account_id: 'a3', checked_on: '2026-11-01', amount_cents: 7000 },
    ]);
    const migrated = createStore(old, {
      deviceId: 'device-a',
      now: () => new Date(clock++).toISOString(),
      newId: () => createUlid(clock++),
    });
    expect((await migrated.accounts.balances('2026-12-06')).get('a1')).toBe(8000);
    old.close();
  });
});
