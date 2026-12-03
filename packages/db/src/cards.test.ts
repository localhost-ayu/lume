import { createUlid } from '@lume/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SqlDriver } from './driver';
import { migrate } from './migrations';
import { createStore, ensureDeviceId, type LumeStore } from './store';
import { createNodeDriver } from './testing/nodeDriver';

let driver: SqlDriver & { close(): void };
let store: LumeStore;
let clock: number;

beforeEach(async () => {
  driver = createNodeDriver();
  await migrate(driver);
  clock = Date.UTC(2026, 11, 3, 12);
  const deviceId = await ensureDeviceId(driver, () => 'device-a');
  store = createStore(driver, {
    deviceId,
    now: () => new Date(clock++).toISOString(),
    newId: () => createUlid(clock++),
  });
});

afterEach(() => driver.close());

describe('credit card details', () => {
  it('starts empty and stores limit, closing and due days with a change log', async () => {
    const id = await store.accounts.create({ name: 'Cartão roxo', kind: 'credit_card' });
    const [created] = await store.accounts.list();
    expect(created).toMatchObject({ creditLimitCents: null, closingDay: null, dueDay: null });

    await store.accounts.setCardDetails(id, {
      creditLimitCents: 500_000,
      closingDay: 3,
      dueDay: 10,
    });
    const [updated] = await store.accounts.list();
    expect(updated).toMatchObject({ creditLimitCents: 500_000, closingDay: 3, dueDay: 10 });

    const changes = await driver.select<{ op: string }>(
      "SELECT op FROM changes WHERE entity = 'accounts' ORDER BY seq",
    );
    expect(changes.map((change) => change.op)).toEqual(['insert', 'update']);
  });

  it('drops invalid days and limits instead of storing them', async () => {
    const id = await store.accounts.create({ name: 'Cartão', kind: 'credit_card' });
    await store.accounts.setCardDetails(id, { creditLimitCents: -10, closingDay: 0, dueDay: 32 });
    const [account] = await store.accounts.list();
    expect(account).toMatchObject({ creditLimitCents: null, closingDay: null, dueDay: null });
  });
});

describe('partial card updates', () => {
  it('changes only the fields given', async () => {
    const id = await store.accounts.create({ name: 'Cartão', kind: 'credit_card' });
    await store.accounts.setCardDetails(id, { closingDay: 1 });
    await store.accounts.setCardDetails(id, { dueDay: 10 });
    await store.accounts.setCardDetails(id, { creditLimitCents: 100_000 });
    const [account] = await store.accounts.list();
    expect(account).toMatchObject({ creditLimitCents: 100_000, closingDay: 1, dueDay: 10 });
  });
});
