import type { SqlValue, Statement } from './driver';

export type WriteContext = {
  deviceId: string;
  now: () => string;
  newId: () => string;
};

export type SyncedEntity =
  | 'accounts'
  | 'categories'
  | 'category_rules'
  | 'recurrences'
  | 'transactions'
  | 'transaction_splits'
  | 'custom_fields'
  | 'custom_field_values'
  | 'tags'
  | 'transaction_tags'
  | 'balance_checks';

export const syncedEntities: readonly SyncedEntity[] = [
  'accounts',
  'categories',
  'recurrences',
  'transactions',
  'transaction_splits',
  'custom_fields',
  'custom_field_values',
  'tags',
  'transaction_tags',
  'category_rules',
  'balance_checks',
];

type Values = Record<string, SqlValue>;

export function changeStatement(
  entity: string,
  entityId: string,
  op: 'insert' | 'update' | 'delete',
  payload: Values,
  context: WriteContext,
  changedAt: string,
): Statement {
  return {
    sql: `INSERT INTO changes (entity, entity_id, op, payload_json, changed_at, device_id)
          VALUES (?, ?, ?, ?, ?, ?)`,
    params: [entity, entityId, op, JSON.stringify(payload), changedAt, context.deviceId],
  };
}

export function insertRow(
  entity: SyncedEntity,
  values: Values & { id: string },
  context: WriteContext,
): Statement[] {
  const now = context.now();
  const row: Values = {
    ...values,
    created_at: now,
    updated_at: now,
    device_id: context.deviceId,
  };
  const columns = Object.keys(row);
  return [
    {
      sql: `INSERT INTO ${entity} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
      params: Object.values(row),
    },
    changeStatement(entity, values.id, 'insert', row, context, now),
  ];
}

function patchStatements(
  entity: SyncedEntity,
  id: string,
  patch: Values,
  op: 'update' | 'delete',
  context: WriteContext,
): Statement[] {
  const now = context.now();
  const row: Values = { ...patch, updated_at: now, device_id: context.deviceId };
  const assignments = Object.keys(row).map((column) => `${column} = ?`);
  return [
    {
      sql: `UPDATE ${entity} SET ${assignments.join(', ')} WHERE id = ?`,
      params: [...Object.values(row), id],
    },
    changeStatement(entity, id, op, row, context, now),
  ];
}

export function updateRow(
  entity: SyncedEntity,
  id: string,
  patch: Values,
  context: WriteContext,
): Statement[] {
  return patchStatements(entity, id, patch, 'update', context);
}

export function softDeleteRow(
  entity: SyncedEntity,
  id: string,
  context: WriteContext,
): Statement[] {
  return patchStatements(entity, id, { deleted_at: context.now() }, 'delete', context);
}

export function restoreRow(entity: SyncedEntity, id: string, context: WriteContext): Statement[] {
  return patchStatements(entity, id, { deleted_at: null }, 'update', context);
}

export function settingStatements(key: string, value: unknown, context: WriteContext): Statement[] {
  const now = context.now();
  const valueJson = JSON.stringify(value);
  return [
    {
      sql: `INSERT INTO settings (key, value_json, updated_at, device_id) VALUES (?, ?, ?, ?)
            ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json,
              updated_at = excluded.updated_at, device_id = excluded.device_id`,
      params: [key, valueJson, now, context.deviceId],
    },
    changeStatement('settings', key, 'update', { value_json: valueJson }, context, now),
  ];
}

export function merchantMemoryStatements(
  merchantKey: string,
  categoryId: string,
  delta: number,
  context: WriteContext,
): Statement[] {
  const now = context.now();
  return [
    {
      sql: `INSERT INTO merchant_memory (merchant_key, category_id, count, last_used_at)
            VALUES (?, ?, MAX(?, 0), ?)
            ON CONFLICT (merchant_key, category_id) DO UPDATE SET
              count = MAX(merchant_memory.count + ?, 0),
              last_used_at = excluded.last_used_at`,
      params: [merchantKey, categoryId, delta, now, delta],
    },
    {
      sql: `DELETE FROM merchant_memory WHERE merchant_key = ? AND category_id = ? AND count = 0`,
      params: [merchantKey, categoryId],
    },
    changeStatement(
      'merchant_memory',
      `${merchantKey}|${categoryId}`,
      'update',
      { merchant_key: merchantKey, category_id: categoryId, delta },
      context,
      now,
    ),
  ];
}
