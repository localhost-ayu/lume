import { createUlid } from '@lume/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SqlDriver } from './driver';
import { migrate } from './migrations';
import { createStore, ensureDeviceId, type LumeStore } from './store';
import { createNodeDriver } from './testing/nodeDriver';

let driver: SqlDriver & { close(): void };
let store: LumeStore;
let clock: number;
let accountId: string;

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
  accountId = await store.accounts.create({ name: 'Cartão', kind: 'credit_card' });
});

afterEach(() => driver.close());

async function spend(occurredOn: string, amountCents = -5590, description = 'Netflix') {
  return store.transactions.create({
    accountId,
    categoryId: null,
    occurredOn,
    amountCents,
    description,
  });
}

async function recurrenceOf(transactionId: string) {
  const [row] = await driver.select<{ recurrence_id: string | null }>(
    'SELECT recurrence_id FROM transactions WHERE id = ?',
    [transactionId],
  );
  return row?.recurrence_id ?? null;
}

describe('recurrences', () => {
  it('suggests a monthly recurrence and links its transactions when accepted', async () => {
    const ids = [await spend('2026-09-05'), await spend('2026-10-05'), await spend('2026-11-05')];
    await spend('2026-11-20', -1200, 'Padaria');
    const [candidate, ...rest] = await store.recurrences.candidates('2026-12-01');
    expect(rest).toEqual([]);
    expect(candidate).toMatchObject({
      merchantKey: 'netflix',
      cadence: 'monthly',
      nextExpectedOn: '2026-12-05',
    });

    const recurrenceId = await store.recurrences.accept(candidate!);
    expect(await Promise.all(ids.map(recurrenceOf))).toEqual([
      recurrenceId,
      recurrenceId,
      recurrenceId,
    ]);
    expect(await store.recurrences.candidates('2026-12-01')).toEqual([]);
    expect((await store.recurrences.list())[0]).toMatchObject({ status: 'active' });
  });

  it('does not suggest again after dismissing', async () => {
    await spend('2026-09-05');
    await spend('2026-10-05');
    await spend('2026-11-05');
    const [candidate] = await store.recurrences.candidates('2026-12-01');
    await store.recurrences.dismiss(candidate!);
    expect(await store.recurrences.candidates('2026-12-01')).toEqual([]);
    expect(await store.recurrences.list()).toEqual([]);
  });

  it('skips candidates that stopped a long time ago', async () => {
    await spend('2026-01-05');
    await spend('2026-02-05');
    await spend('2026-03-05');
    expect(await store.recurrences.candidates('2026-12-01')).toEqual([]);
  });

  it('links a new matching transaction and moves the expectation forward', async () => {
    await spend('2026-09-05');
    await spend('2026-10-05');
    await spend('2026-11-05');
    const [candidate] = await store.recurrences.candidates('2026-12-01');
    const recurrenceId = await store.recurrences.accept(candidate!);

    const december = await spend('2026-12-07', -5990);
    expect(await recurrenceOf(december)).toBe(recurrenceId);
    expect((await store.recurrences.list())[0]?.nextExpectedOn).toBe('2027-01-07');
    expect(await recurrenceOf(await spend('2026-12-08', -5990, 'Spotify'))).toBeNull();
  });

  it('reports overdue expectations, skips a period and pauses', async () => {
    await spend('2026-09-05');
    await spend('2026-10-05');
    await spend('2026-11-05');
    const [candidate] = await store.recurrences.candidates('2026-12-01');
    const id = await store.recurrences.accept(candidate!);

    expect(await store.recurrences.overdue('2026-12-12')).toEqual([]);
    expect((await store.recurrences.overdue('2026-12-13')).map((r) => r.id)).toEqual([id]);

    await store.recurrences.skip(id);
    expect(await store.recurrences.overdue('2026-12-13')).toEqual([]);

    await store.recurrences.setStatus(id, 'paused', '2027-03-20');
    expect(await store.recurrences.overdue('2027-03-20')).toEqual([]);
    await store.recurrences.setStatus(id, 'active', '2027-03-20');
    const [active] = await store.recurrences.list();
    expect(active?.nextExpectedOn).toBe('2027-04-05');
  });

  it('logs recurrence writes in the change log', async () => {
    await spend('2026-09-05');
    await spend('2026-10-05');
    await spend('2026-11-05');
    const [candidate] = await store.recurrences.candidates('2026-12-01');
    await store.recurrences.accept(candidate!);
    const changes = await driver.select<{ entity: string }>(
      "SELECT entity FROM changes WHERE entity = 'recurrences'",
    );
    expect(changes).toHaveLength(1);
  });
});

describe('subscriptions', () => {
  it('suggests a known subscription from its first charge', async () => {
    const id = await spend('2026-11-20', -2190, 'Spotify P1A2B3');
    const [candidate, ...rest] = await store.recurrences.candidates('2026-12-01');
    expect(rest).toEqual([]);
    expect(candidate).toMatchObject({
      description: 'Spotify',
      subscription: 'Spotify',
      cadence: 'monthly',
      nextExpectedOn: '2026-12-20',
      transactionIds: [id],
    });
  });

  it('recognizes subscriptions you add and forgets them when removed', async () => {
    await spend('2026-11-20', -3990, 'PAG*CLUBE DO CAFE 12');
    expect(await store.recurrences.candidates('2026-12-01')).toEqual([]);
    expect(await store.recurrences.addCustomSubscription(' Clube do Café ', 'monthly')).toBe(true);
    expect(await store.recurrences.addCustomSubscription('clube do café', 'monthly')).toBe(false);
    expect(await store.recurrences.addCustomSubscription('***', 'monthly')).toBe(false);
    const [candidate] = await store.recurrences.candidates('2026-12-01');
    expect(candidate).toMatchObject({
      subscription: 'Clube do Café',
      nextExpectedOn: '2026-12-20',
    });
    await store.recurrences.removeCustomSubscription('Clube do Café');
    expect(await store.recurrences.customSubscriptions()).toEqual([]);
  });

  it('keeps every letter of the name you add', async () => {
    await store.recurrences.addCustomSubscription('Passe  Livros', 'monthly');
    expect(await store.recurrences.customSubscriptions()).toEqual([
      { name: 'Passe Livros', cadence: 'monthly' },
    ]);
  });

  it('labels a regular recurrence that is a known subscription', async () => {
    await spend('2026-09-05');
    await spend('2026-10-05');
    await spend('2026-11-05');
    const candidates = await store.recurrences.candidates('2026-12-01');
    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toMatchObject({ description: 'Netflix', subscription: 'Netflix' });
    expect(candidates[0]?.transactionIds).toHaveLength(3);
  });

  it('moves the next charge to the chosen date', async () => {
    await spend('2026-11-20', -2190, 'Spotify P1A2B3');
    const [candidate] = await store.recurrences.candidates('2026-12-01');
    const id = await store.recurrences.accept(candidate!);
    await store.recurrences.setNextDate(id, '2026-12-15');
    const [recurrence] = await store.recurrences.list();
    expect(recurrence?.nextExpectedOn).toBe('2026-12-15');
  });

  it('reports payments and charges whose amount changed, and resolves them with undo', async () => {
    await spend('2026-09-05', -3990);
    await spend('2026-10-05', -3990);
    await spend('2026-11-05', -3990);
    const [candidate] = await store.recurrences.candidates('2026-12-01');
    const id = await store.recurrences.accept(candidate!);
    const raised = await spend('2026-12-05', -5590);

    const activity = await store.recurrences.activity('2026-07-01', '2026-12-01');
    expect(activity.payments).toHaveLength(3);
    expect(activity.loose.map((item) => item.id)).toEqual([raised]);

    const [before] = await store.recurrences.list();
    await store.recurrences.resolveWith(id, raised, true);
    expect(await recurrenceOf(raised)).toBe(id);
    expect((await store.recurrences.list())[0]).toMatchObject({
      expectedAmountCents: -5590,
      nextExpectedOn: '2027-01-05',
    });

    await store.recurrences.restore(before!, raised);
    expect(await recurrenceOf(raised)).toBeNull();
    expect((await store.recurrences.list())[0]).toMatchObject({
      expectedAmountCents: -3990,
      nextExpectedOn: '2026-12-05',
    });
  });

  it('changes the expected amount', async () => {
    await spend('2026-09-05');
    await spend('2026-10-05');
    await spend('2026-11-05');
    const [candidate] = await store.recurrences.candidates('2026-12-01');
    const id = await store.recurrences.accept(candidate!);
    await store.recurrences.setAmount(id, -6000);
    expect((await store.recurrences.list())[0]).toMatchObject({
      expectedAmountCents: -6000,
      toleranceCents: 600,
    });
  });

  it('renames a recurrence and restores the old name', async () => {
    await spend('2026-09-05');
    await spend('2026-10-05');
    await spend('2026-11-05');
    const [candidate] = await store.recurrences.candidates('2026-12-01');
    const id = await store.recurrences.accept(candidate!);
    const [before] = await store.recurrences.list();

    await store.recurrences.rename(id, '  Claude Code Pro  ');
    expect((await store.recurrences.list())[0]?.description).toBe('Claude Code Pro');

    await store.recurrences.rename(id, '   ');
    expect((await store.recurrences.list())[0]?.description).toBe('Claude Code Pro');

    await store.recurrences.restore(before!);
    expect((await store.recurrences.list())[0]?.description).toBe(before!.description);
  });
});
