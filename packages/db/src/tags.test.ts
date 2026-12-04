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
  const accountId = await store.accounts.create({ name: 'Conta', kind: 'checking' });
  transactionId = await store.transactions.create({
    accountId,
    categoryId: null,
    occurredOn: '2026-12-01',
    amountCents: -3_290,
    description: 'ifood',
  });
});

afterEach(() => driver.close());

describe('tags', () => {
  it('creates tags once per name, ignoring case and extra spaces', async () => {
    const first = await store.tags.create(' Viagem  Rio ');
    const again = await store.tags.create('viagem rio');
    expect(again).toBe(first);
    expect(await store.tags.create('   ')).toBeNull();
    expect((await store.tags.list()).map((tag) => tag.name)).toEqual(['Viagem Rio']);
  });

  it('links and unlinks tags of a transaction with a change log', async () => {
    const trip = (await store.tags.create('Viagem'))!;
    const work = (await store.tags.create('Trabalho'))!;
    await store.tags.setForTransaction(transactionId, [trip, work]);
    expect(await store.tags.forTransaction(transactionId)).toEqual([work, trip]);

    await store.tags.setForTransaction(transactionId, [trip]);
    expect(await store.tags.forTransaction(transactionId)).toEqual([trip]);
    expect((await store.tags.byTransaction()).get(transactionId)).toEqual([trip]);

    const ops = await driver.select<{ op: string }>(
      "SELECT op FROM changes WHERE entity = 'transaction_tags' ORDER BY seq",
    );
    expect(ops.map((row) => row.op)).toEqual(['insert', 'insert', 'delete']);
  });

  it('hides links of removed tags and brings them back on restore', async () => {
    const trip = (await store.tags.create('Viagem'))!;
    await store.tags.setForTransaction(transactionId, [trip]);
    await store.tags.remove(trip);
    expect(await store.tags.forTransaction(transactionId)).toEqual([]);
    await store.tags.restore(trip);
    expect(await store.tags.forTransaction(transactionId)).toEqual([trip]);
  });

  it('lists tagged transactions and sets a color', async () => {
    const trip = (await store.tags.create('viagem')) as string;
    await store.tags.setForTransaction(transactionId, [trip]);
    await store.tags.setColor(trip, '2');
    expect(await store.tags.list()).toMatchObject([{ id: trip, color: '2' }]);
    expect(await store.tags.tagged()).toEqual([
      {
        tagId: trip,
        transactionId,
        occurredOn: '2026-12-01',
        amountCents: -3_290,
        description: 'ifood',
        categoryId: null,
      },
    ]);
  });

  it('merges one tag into another without duplicating links, and undoes it', async () => {
    const xmas = (await store.tags.create('natal')) as string;
    const gifts = (await store.tags.create('presentes')) as string;
    const [accountId] = (await store.accounts.list()).map((account) => account.id);
    const other = await store.transactions.create({
      accountId: accountId as string,
      categoryId: null,
      occurredOn: '2026-12-02',
      amountCents: -1_000,
      description: 'livraria',
    });
    await store.tags.setForTransaction(transactionId, [xmas, gifts]);
    await store.tags.setForTransaction(other, [xmas]);

    const merge = await store.tags.merge(xmas, gifts);
    expect((await store.tags.list()).map((tag) => tag.id)).toEqual([gifts]);
    expect(await store.tags.forTransaction(transactionId)).toEqual([gifts]);
    expect(await store.tags.forTransaction(other)).toEqual([gifts]);

    await store.tags.undoMerge(merge);
    expect(await store.tags.forTransaction(transactionId)).toEqual([xmas, gifts]);
    expect(await store.tags.forTransaction(other)).toEqual([xmas]);
  });
});
