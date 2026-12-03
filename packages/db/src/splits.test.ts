import { createUlid } from '@lume/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SqlDriver } from './driver';
import { migrate } from './migrations';
import { createStore, ensureDeviceId, type LumeStore } from './store';
import { createNodeDriver } from './testing/nodeDriver';

let driver: SqlDriver & { close(): void };
let store: LumeStore;
let clock: number;
let transactionId: string;
let food: string;
let home: string;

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
  await store.categories.seedDefaults({});
  const categories = await store.categories.list();
  food = categories.find((category) => category.key === 'food')!.id;
  home = categories.find((category) => category.key === 'housing')!.id;
  const accountId = await store.accounts.create({ name: 'Conta', kind: 'checking' });
  transactionId = await store.transactions.create({
    accountId,
    categoryId: food,
    occurredOn: '2026-11-02',
    amountCents: -10000,
    description: 'Mercado',
  });
});

afterEach(() => driver.close());

async function only() {
  const [transaction] = await store.transactions.list();
  return transaction!;
}

const parts = () => [
  { categoryId: food, amountCents: -6000 },
  { categoryId: home, amountCents: -4000 },
];

describe('transaction splits', () => {
  it('stores the parts, clears the single category and logs changes', async () => {
    await store.transactions.setSplits(transactionId, parts());
    const transaction = await only();
    expect(transaction.categoryId).toBeNull();
    expect(transaction.splits.map((split) => [split.categoryId, split.amountCents])).toEqual([
      [food, -6000],
      [home, -4000],
    ]);
    const logged = await driver.select<{ n: number }>(
      "SELECT COUNT(*) AS n FROM changes WHERE entity = 'transaction_splits'",
    );
    expect(logged[0]?.n).toBe(2);
  });

  it('is not uncategorized once split', async () => {
    await store.transactions.update(transactionId, { categoryId: null });
    expect(await store.transactions.listUncategorized()).toHaveLength(1);
    await store.transactions.setSplits(transactionId, parts());
    expect(await store.transactions.listUncategorized()).toHaveLength(0);
  });

  it('rejects parts that do not add up', async () => {
    await expect(
      store.transactions.setSplits(transactionId, [
        { categoryId: food, amountCents: -6000 },
        { categoryId: home, amountCents: -1000 },
      ]),
    ).rejects.toThrow('mismatch');
  });

  it('replaces and removes splits', async () => {
    await store.transactions.setSplits(transactionId, parts());
    await store.transactions.setSplits(transactionId, [
      { categoryId: food, amountCents: -5000 },
      { categoryId: home, amountCents: -5000 },
    ]);
    expect((await only()).splits.map((split) => split.amountCents)).toEqual([-5000, -5000]);
    await store.transactions.setSplits(transactionId, []);
    expect((await only()).splits).toEqual([]);
  });

  it('drops splits when the amount changes or a single category is chosen', async () => {
    await store.transactions.setSplits(transactionId, parts());
    await store.transactions.update(transactionId, { description: 'Feira' });
    expect((await only()).splits).toHaveLength(2);
    await store.transactions.update(transactionId, { amountCents: -12000 });
    expect((await only()).splits).toEqual([]);

    await store.transactions.update(transactionId, { amountCents: -10000 });
    await store.transactions.setSplits(transactionId, parts());
    await store.transactions.update(transactionId, { categoryId: home });
    expect(await only()).toMatchObject({ categoryId: home, splits: [] });
  });

  it('round-trips through a backup', async () => {
    await store.transactions.setSplits(transactionId, parts());
    const file = await store.data.export();
    await store.transactions.setSplits(transactionId, []);
    await store.data.restore(file);
    expect((await only()).splits).toHaveLength(2);
  });
});
