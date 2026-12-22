import { createUlid, openInstallments } from '@lume/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SqlDriver } from './driver';
import { migrate } from './migrations';
import { createStore, ensureDeviceId, type LumeStore } from './store';
import { createNodeDriver } from './testing/nodeDriver';

let driver: SqlDriver & { close(): void };
let store: LumeStore;
let accountId: string;

beforeEach(async () => {
  driver = createNodeDriver();
  await migrate(driver);
  let clock = Date.UTC(2026, 11, 3, 12);
  store = createStore(driver, {
    deviceId: await ensureDeviceId(driver, () => 'device-a'),
    now: () => new Date(clock++).toISOString(),
    newId: () => createUlid(clock++),
  });
  accountId = await store.accounts.create({ name: 'Cartão', kind: 'credit_card' });
});

afterEach(() => driver.close());

function spend(occurredOn: string, amountCents: number, description: string) {
  return store.transactions.create({
    accountId,
    categoryId: null,
    occurredOn,
    amountCents,
    description,
  });
}

describe('alerts', () => {
  it('lists a repeated charge until it is dismissed, and brings it back on undo', async () => {
    await spend('2026-12-01', -4000, 'Livraria Exemplo');
    await spend('2026-12-01', -4000, 'Livraria Exemplo');
    const [alert, ...rest] = await store.alerts.list('2026-12-03');
    expect(rest).toEqual([]);
    expect(alert).toMatchObject({ kind: 'repeated', count: 2 });

    await store.alerts.dismiss(alert!.id);
    expect(await store.alerts.list('2026-12-03')).toEqual([]);
    await store.alerts.undismiss(alert!.id);
    expect(await store.alerts.list('2026-12-03')).toHaveLength(1);
  });

  it('reads installments without a label only on cards', async () => {
    const later = 'Livraria Exemplo 05/12';
    await spend('2026-12-01', -4000, later);
    await spend('2026-12-01', -4000, later);
    expect(await store.alerts.list('2026-12-03')).toEqual([]);
    accountId = await store.accounts.create({ name: 'Conta', kind: 'checking' });
    await spend('2026-12-01', -4000, later);
    await spend('2026-12-01', -4000, later);
    expect(await store.alerts.list('2026-12-03')).toHaveLength(1);
  });

  it('ignores card bill payments', async () => {
    await spend('2026-12-01', -40000, 'Pagamento de fatura');
    await spend('2026-12-01', -40000, 'Pagamento de fatura');
    expect(await store.alerts.list('2026-12-03')).toEqual([]);
  });
});

describe('card lines', () => {
  it('reads installments from the original statement line', async () => {
    const batchId = await store.imports.stage({
      accountId,
      parserId: 'nubank-card-csv',
      fileName: 'fatura.csv',
      fileHash: 'hash',
      issues: [],
      lines: [
        {
          line: 1,
          occurredOn: '2026-12-01',
          amountCents: -12000,
          rawDescription: 'Lojas Exemplo - Parcela 2/10',
          externalId: null,
        },
      ],
    });
    await store.imports.commit(batchId);
    const { lines, latest } = await store.transactions.cardLines();
    expect(latest.get(accountId)).toBe('2026-12-01');
    expect(openInstallments(lines, latest, '2026-12-03')).toMatchObject([
      { current: 2, total: 10, installmentCents: 12000 },
    ]);
  });
});
