import { createUlid } from '@lume/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SqlDriver } from './driver';
import { migrate, migrations, pendingMigrations } from './migrations';
import { createStore, ensureDeviceId, type LumeStore } from './store';
import { createNodeDriver } from './testing/nodeDriver';

let driver: SqlDriver & { close(): void };
let store: LumeStore;
let clock: number;

const names = {
  food: 'Alimentação',
  transport: 'Transporte',
  salary: 'Salário',
};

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

async function changes() {
  return driver.select<{ entity: string; op: string; entity_id: string; device_id: string }>(
    'SELECT entity, op, entity_id, device_id FROM changes ORDER BY seq',
  );
}

describe('migrate', () => {
  it('applies every migration once', async () => {
    expect(await pendingMigrations(driver)).toEqual([]);
    expect(await migrate(driver)).toEqual([]);
    const applied = await driver.select<{ version: number }>(
      'SELECT version FROM schema_migrations',
    );
    expect(applied.map((row) => row.version)).toEqual(migrations.map((m) => m.version));
  });

  it('runs the backup hook only when something is pending', async () => {
    const fresh = createNodeDriver();
    let backups = 0;
    await migrate(fresh, { beforeMigrate: async () => void backups++ });
    await migrate(fresh, { beforeMigrate: async () => void backups++ });
    expect(backups).toBe(1);
    fresh.close();
  });

  it('rolls back a failing migration entirely', async () => {
    const fresh = createNodeDriver();
    const broken = [{ version: 1, name: 'broken', statements: ['CREATE TABLE a (id)', 'NOPE'] }];
    await expect(migrate(fresh, { available: broken })).rejects.toThrow();
    expect(await fresh.select("SELECT name FROM sqlite_master WHERE name = 'a'")).toEqual([]);
    fresh.close();
  });
});

describe('ensureDeviceId', () => {
  it('keeps the first generated id', async () => {
    expect(await ensureDeviceId(driver, () => 'device-b')).toBe('device-a');
  });
});

describe('accounts', () => {
  it('updates kind, color, icon and whether it counts in the total', async () => {
    const id = await store.accounts.create({ name: 'Reserva', kind: 'checking' });
    expect((await store.accounts.list())[0]?.includeInTotal).toBe(true);
    await store.accounts.update(id, {
      kind: 'savings',
      color: '3',
      icon: 'trending-up',
      includeInTotal: false,
      name: '  ',
    });
    expect((await store.accounts.list())[0]).toMatchObject({
      name: 'Reserva',
      kind: 'savings',
      color: '3',
      icon: 'trending-up',
      includeInTotal: false,
    });
  });

  it('keeps the bank of each account', async () => {
    const id = await store.accounts.create({
      name: 'Conta',
      kind: 'checking',
      institution: ' Nubank ',
    });
    expect((await store.accounts.list())[0]?.institution).toBe('Nubank');
    await store.accounts.update(id, { institution: 'Santander' });
    expect((await store.accounts.list())[0]?.institution).toBe('Santander');
    await store.accounts.update(id, { institution: null });
    expect((await store.accounts.list())[0]?.institution).toBeNull();
  });

  it('creates, renames and archives accounts', async () => {
    const id = await store.accounts.create({ name: ' Conta corrente ', kind: 'checking' });
    await store.accounts.rename(id, 'Nubank');
    expect(await store.accounts.list()).toMatchObject([
      { id, name: 'Nubank', kind: 'checking', currency: 'BRL' },
    ]);
    await store.accounts.setArchived(id, true);
    expect(await store.accounts.list()).toEqual([]);
    expect(await store.accounts.list({ includeArchived: true })).toHaveLength(1);
    expect((await changes()).map((c) => c.op)).toEqual(['insert', 'update', 'update']);
  });
});

describe('categories', () => {
  it('seeds defaults only once, with localized names', async () => {
    expect(await store.categories.seedDefaults(names)).toBe(true);
    expect(await store.categories.seedDefaults(names)).toBe(false);
    const categories = await store.categories.list();
    expect(categories).toHaveLength(12);
    expect(categories.find((c) => c.key === 'food')).toMatchObject({
      name: 'Alimentação',
      kind: 'expense',
      icon: 'utensils',
    });
    expect(categories.find((c) => c.key === 'housing')?.name).toBe('housing');
  });

  it('hides a removed category from its transactions', async () => {
    const accountId = await store.accounts.create({ name: 'Conta', kind: 'checking' });
    const categoryId = await store.categories.create({ name: 'Pets', kind: 'expense' });
    await store.transactions.create({
      accountId,
      categoryId,
      occurredOn: '2026-12-03',
      amountCents: -5000,
      description: 'ração',
    });
    await store.categories.remove(categoryId);
    expect(await store.categories.list()).toEqual([]);
    expect((await store.transactions.list())[0]?.categoryId).toBeNull();
    await store.categories.restore(categoryId);
    expect((await store.transactions.list())[0]?.categoryId).toBe(categoryId);
  });

  it('reorders and colors categories', async () => {
    const pets = await store.categories.create({ name: 'Pets', kind: 'expense' });
    const gym = await store.categories.create({ name: 'Academia', kind: 'expense' });
    await store.categories.reorder([gym, pets]);
    await store.categories.setColor(pets, '3');
    expect(await store.categories.list()).toMatchObject([
      { id: gym, sortOrder: 0, color: null },
      { id: pets, sortOrder: 1, color: '3' },
    ]);
  });
});

describe('transactions', () => {
  let accountId: string;

  beforeEach(async () => {
    accountId = await store.accounts.create({ name: 'Conta', kind: 'checking' });
  });

  async function add(occurredOn: string, amountCents: number, description = 'x') {
    return store.transactions.create({
      accountId,
      categoryId: null,
      occurredOn,
      amountCents,
      description,
    });
  }

  it('lists newest first and filters by range', async () => {
    await add('2026-11-30', -100, 'nov');
    await add('2026-12-02', -200, 'dez a');
    await add('2026-12-02', -300, 'dez b');
    const all = await store.transactions.list();
    expect(all.map((t) => t.description)).toEqual(['dez b', 'dez a', 'nov']);
    const december = await store.transactions.list({ start: '2026-12-01', end: '2027-01-01' });
    expect(december).toHaveLength(2);
  });

  it('updates only the given fields', async () => {
    const id = await add('2026-12-02', -200, 'ifood');
    await store.transactions.update(id, { amountCents: -250, description: ' iFood ' });
    expect((await store.transactions.list())[0]).toMatchObject({
      amountCents: -250,
      description: 'iFood',
      occurredOn: '2026-12-02',
      source: 'manual',
    });
  });

  it('soft deletes and restores', async () => {
    const id = await add('2026-12-02', -200);
    await store.transactions.remove(id);
    expect(await store.transactions.list()).toEqual([]);
    const [row] = await driver.select<{ deleted_at: string | null }>(
      'SELECT deleted_at FROM transactions WHERE id = ?',
      [id],
    );
    expect(row?.deleted_at).not.toBeNull();
    await store.transactions.restore(id);
    expect(await store.transactions.list()).toHaveLength(1);
  });

  it('sets categories of many transactions at once', async () => {
    const food = await store.categories.create({ name: 'Comida', kind: 'expense' });
    const first = await add('2026-12-02', -200, 'padaria');
    const second = await add('2026-12-03', -300, 'padaria doce');
    await store.transactions.setCategories([
      { id: first, categoryId: food },
      { id: second, categoryId: food },
    ]);
    expect((await store.transactions.list()).map((t) => t.categoryId)).toEqual([food, food]);
    await store.transactions.setCategories([{ id: first, categoryId: null }]);
    expect((await store.transactions.list()).map((t) => t.categoryId)).toEqual([food, null]);
  });

  it('reads the change history of a transaction and its tags', async () => {
    const id = await add('2026-12-02', -200, 'ifood');
    await add('2026-12-02', -300, 'other');
    const tag = await store.tags.create('viagem');
    await store.transactions.update(id, { description: 'Jantar' });
    await store.tags.setForTransaction(id, [tag ?? '']);
    const history = await store.transactions.history(id);
    expect(history.map((record) => [record.entity, record.op])).toEqual([
      ['transactions', 'insert'],
      ['transactions', 'update'],
      ['transaction_tags', 'insert'],
    ]);
    expect(history[1]?.payload).toMatchObject({ description: 'Jantar' });
  });

  it('lists the days salary came in', async () => {
    await store.categories.seedDefaults(names);
    const categories = await store.categories.list();
    const salary = categories.find((category) => category.key === 'salary')?.id ?? null;
    const food = categories.find((category) => category.key === 'food')?.id ?? null;
    const income = (occurredOn: string, amountCents: number, categoryId: string | null) =>
      store.transactions.create({
        accountId,
        categoryId,
        occurredOn,
        amountCents,
        description: 'x',
      });
    await income('2026-12-04', 500000, salary);
    await income('2026-11-06', 500000, salary);
    await income('2026-11-06', 20000, salary);
    await income('2026-12-04', -3000, food);
    await income('2026-12-10', 90000, null);
    const excluded = await income('2026-10-05', 500000, salary);
    await store.transactions.setExcluded(excluded, true);
    expect(await store.transactions.paydays()).toEqual(['2026-11-06', '2026-12-04']);
  });

  it('takes a transaction out of the totals and back', async () => {
    const id = await add('2026-12-02', -200);
    expect((await store.transactions.list())[0]?.excluded).toBe(false);
    await store.transactions.setExcluded(id, true);
    expect((await store.transactions.list())[0]?.excluded).toBe(true);
    await store.transactions.setExcluded(id, false);
    expect((await store.transactions.list())[0]?.excluded).toBe(false);
  });

  it('tells where a manual transaction came from', async () => {
    const id = await add('2026-12-02', -200);
    expect(await store.transactions.origin(id)).toEqual({
      rawDescription: null,
      batchId: null,
      parserId: null,
      fileName: null,
    });
    expect(await store.transactions.origin('missing')).toBeNull();
  });

  it('rejects fractional amounts', async () => {
    await expect(add('2026-12-02', -12.5)).rejects.toThrow(RangeError);
  });

  it('logs every write to changes in the same transaction', async () => {
    const id = await add('2026-12-02', -200);
    await store.transactions.update(id, { description: 'y' });
    await store.transactions.remove(id);
    const log = (await changes()).filter((c) => c.entity === 'transactions');
    expect(log.map((c) => c.op)).toEqual(['insert', 'update', 'delete']);
    expect(log.every((c) => c.entity_id === id && c.device_id === 'device-a')).toBe(true);
  });

  it('does not log a change when the write fails', async () => {
    const before = (await changes()).length;
    await expect(
      store.transactions.create({
        accountId: 'missing',
        categoryId: null,
        occurredOn: '2026-12-02',
        amountCents: -1,
        description: '',
      }),
    ).rejects.toThrow();
    expect(await changes()).toHaveLength(before);
  });
});

describe('settings', () => {
  it('stores JSON values and logs changes', async () => {
    expect(await store.settings.get('theme')).toBeUndefined();
    await store.settings.set('theme', { preset: 'aurora' });
    await store.settings.set('theme', { preset: 'grafite' });
    expect(await store.settings.get('theme')).toEqual({ preset: 'grafite' });
    expect(await store.settings.all()).toEqual({ theme: { preset: 'grafite' } });
    expect((await changes()).filter((c) => c.entity === 'settings')).toHaveLength(2);
  });
});

describe('subscribe', () => {
  it('notifies listeners after each write', async () => {
    let calls = 0;
    const unsubscribe = store.subscribe(() => calls++);
    await store.settings.set('a', 1);
    unsubscribe();
    await store.settings.set('a', 2);
    expect(calls).toBe(1);
  });
});

describe('merchant memory', () => {
  it('forgets one use of a category and drops the entry at zero', async () => {
    const categoryId = createUlid(1);
    await store.rules.remember('padaria', categoryId);
    await store.rules.remember('padaria', categoryId);
    await store.rules.forget('padaria', categoryId);
    expect((await store.rules.memory()).map((entry) => entry.count)).toEqual([1]);
    await store.rules.forget('padaria', categoryId);
    expect(await store.rules.memory()).toEqual([]);
  });
});
