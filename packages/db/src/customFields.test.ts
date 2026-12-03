import { createUlid } from '@lume/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SqlDriver } from './driver';
import { migrate } from './migrations';
import { InvalidCustomValueError } from './repositories/customFields';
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

describe('custom fields', () => {
  it('creates fields in order with clean options', async () => {
    await store.customFields.create({ entity: 'transaction', name: ' Projeto ', type: 'text' });
    await store.customFields.create({
      entity: 'transaction',
      name: 'Quem pagou',
      type: 'select',
      options: ['Eu', ' Ela ', 'Eu', ''],
    });
    const fields = await store.customFields.list('transaction');
    expect(fields.map((field) => [field.name, field.type, field.options])).toEqual([
      ['Projeto', 'text', []],
      ['Quem pagou', 'select', ['Eu', 'Ela']],
    ]);
  });

  it('sets, updates and clears values with a change log', async () => {
    const id = await store.customFields.create({
      entity: 'transaction',
      name: 'Km',
      type: 'number',
    });
    await store.customFields.setValues('tx-1', { [id]: '1.234,5' });
    expect(await store.customFields.values('tx-1')).toEqual({ [id]: '1234.5' });
    await store.customFields.setValues('tx-1', { [id]: '10' });
    expect(await store.customFields.values('tx-1')).toEqual({ [id]: '10' });
    await store.customFields.setValues('tx-1', { [id]: '' });
    expect(await store.customFields.values('tx-1')).toEqual({});
    const ops = await driver.select<{ op: string }>(
      "SELECT op FROM changes WHERE entity = 'custom_field_values' ORDER BY seq",
    );
    expect(ops.map((row) => row.op)).toEqual(['insert', 'update', 'delete']);
  });

  it('refuses invalid values and writes nothing', async () => {
    const id = await store.customFields.create({
      entity: 'transaction',
      name: 'Quando',
      type: 'date',
    });
    await expect(store.customFields.setValues('tx-1', { [id]: 'ontem' })).rejects.toBeInstanceOf(
      InvalidCustomValueError,
    );
    expect(await store.customFields.values('tx-1')).toEqual({});
  });

  it('hides values of removed fields', async () => {
    const id = await store.customFields.create({
      entity: 'transaction',
      name: 'Projeto',
      type: 'text',
    });
    await store.customFields.setValues('tx-1', { [id]: 'Casa' });
    await store.customFields.remove(id);
    expect(await store.customFields.values('tx-1')).toEqual({});
    await store.customFields.restore(id);
    expect(await store.customFields.values('tx-1')).toEqual({ [id]: 'Casa' });
  });

  it('groups every live value by transaction', async () => {
    const project = await store.customFields.create({
      entity: 'transaction',
      name: 'Projeto',
      type: 'text',
    });
    const hours = await store.customFields.create({
      entity: 'transaction',
      name: 'Horas',
      type: 'number',
    });
    await store.customFields.setValues('tx-1', { [project]: 'Casa', [hours]: '2' });
    await store.customFields.setValues('tx-2', { [project]: 'Viagem' });
    await store.customFields.remove(hours);
    expect(await store.customFields.valuesByEntity('transaction')).toEqual(
      new Map([
        ['tx-1', { [project]: 'Casa' }],
        ['tx-2', { [project]: 'Viagem' }],
      ]),
    );
  });
});
