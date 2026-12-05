import type { Row, SqlDriver, SqlValue, Statement } from './driver';
import { migrations } from './migrations';
import {
  changeStatement,
  settingStatements,
  softDeleteRow,
  syncedEntities,
  type SyncedEntity,
  type WriteContext,
} from './sync';

export const backupFormat = 'lume-backup';
export const backupFormatVersion = 1;

const syncedTables = syncedEntities;

export type BackupFile = {
  format: typeof backupFormat;
  formatVersion: number;
  schemaVersion: number;
  exportedAt: string;
  tables: Record<string, Row[]>;
};

export type BackupProblem = 'invalid' | 'newer';

export type ParsedBackup = { ok: true; backup: BackupFile } | { ok: false; problem: BackupProblem };

export function currentSchemaVersion(): number {
  return migrations.at(-1)?.version ?? 0;
}

export async function exportBackup(driver: SqlDriver, exportedAt: string): Promise<BackupFile> {
  const existing = new Set(
    (
      await driver.select<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'")
    ).map((row) => row.name),
  );
  const selectIf = (table: string, sql: string) =>
    existing.has(table) ? driver.select(sql) : Promise.resolve([]);
  const tables: Record<string, Row[]> = {};
  for (const table of syncedTables) {
    tables[table] = await selectIf(table, `SELECT * FROM ${table} ORDER BY id`);
  }
  tables.merchant_memory = await selectIf(
    'merchant_memory',
    'SELECT * FROM merchant_memory ORDER BY merchant_key, category_id',
  );
  tables.settings = await selectIf('settings', 'SELECT key, value_json FROM settings ORDER BY key');
  return {
    format: backupFormat,
    formatVersion: backupFormatVersion,
    schemaVersion: currentSchemaVersion(),
    exportedAt,
    tables,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSqlValue(value: unknown): value is SqlValue {
  return value === null || typeof value === 'string' || typeof value === 'number';
}

function isRow(value: unknown): value is Row {
  return isRecord(value) && Object.values(value).every(isSqlValue);
}

function hasStringKeys(row: Row, keys: string[]): boolean {
  return keys.every((key) => typeof row[key] === 'string');
}

export function parseBackup(text: string): ParsedBackup {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, problem: 'invalid' };
  }
  if (
    !isRecord(data) ||
    data.format !== backupFormat ||
    typeof data.formatVersion !== 'number' ||
    typeof data.schemaVersion !== 'number' ||
    typeof data.exportedAt !== 'string' ||
    !isRecord(data.tables)
  ) {
    return { ok: false, problem: 'invalid' };
  }
  if (data.formatVersion > backupFormatVersion || data.schemaVersion > currentSchemaVersion()) {
    return { ok: false, problem: 'newer' };
  }
  const tables: Record<string, Row[]> = {};
  const required: Record<string, string[]> = {
    merchant_memory: ['merchant_key', 'category_id'],
    settings: ['key', 'value_json'],
  };
  for (const table of [...syncedTables, 'merchant_memory', 'settings']) {
    const rows = data.tables[table] ?? [];
    if (!Array.isArray(rows) || !rows.every(isRow)) {
      return { ok: false, problem: 'invalid' };
    }
    if (!rows.every((row) => hasStringKeys(row, required[table] ?? ['id']))) {
      return { ok: false, problem: 'invalid' };
    }
    tables[table] = rows;
  }
  return {
    ok: true,
    backup: {
      format: backupFormat,
      formatVersion: data.formatVersion,
      schemaVersion: data.schemaVersion,
      exportedAt: data.exportedAt,
      tables,
    },
  };
}

async function tableColumns(driver: SqlDriver, table: string): Promise<Set<string>> {
  const rows = await driver.select<{ name: string }>(
    `SELECT name FROM pragma_table_info('${table}')`,
  );
  return new Set(rows.map((row) => row.name));
}

function pick(row: Row, columns: Set<string>): Row {
  return Object.fromEntries(Object.entries(row).filter(([column]) => columns.has(column)));
}

function upsertStatements(table: SyncedEntity, row: Row, context: WriteContext, now: string) {
  const values: Row = { ...row, updated_at: now, device_id: context.deviceId };
  const columns = Object.keys(values);
  const updates = columns.filter((column) => column !== 'id');
  return [
    {
      sql: `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})
            ON CONFLICT (id) DO UPDATE SET ${updates.map((column) => `${column} = excluded.${column}`).join(', ')}`,
      params: Object.values(values),
    },
    changeStatement(table, String(row.id), 'insert', values, context, now),
  ];
}

async function merchantMemoryDeltas(
  driver: SqlDriver,
  backup: BackupFile,
  context: WriteContext,
  now: string,
): Promise<Statement[]> {
  const counts = new Map<string, { merchantKey: string; categoryId: string; delta: number }>();
  const add = (merchantKey: string, categoryId: string, delta: number) => {
    const key = `${merchantKey}|${categoryId}`;
    const entry = counts.get(key) ?? { merchantKey, categoryId, delta: 0 };
    entry.delta += delta;
    counts.set(key, entry);
  };
  const local = await driver.select<{ merchant_key: string; category_id: string; count: number }>(
    'SELECT merchant_key, category_id, count FROM merchant_memory',
  );
  for (const row of local) {
    add(row.merchant_key, row.category_id, -row.count);
  }
  for (const row of backup.tables.merchant_memory ?? []) {
    add(
      String(row.merchant_key ?? ''),
      String(row.category_id ?? ''),
      typeof row.count === 'number' ? row.count : 1,
    );
  }
  return [...counts.values()]
    .filter((entry) => entry.delta !== 0)
    .map((entry) =>
      changeStatement(
        'merchant_memory',
        `${entry.merchantKey}|${entry.categoryId}`,
        'update',
        { merchant_key: entry.merchantKey, category_id: entry.categoryId, delta: entry.delta },
        context,
        now,
      ),
    );
}

export async function restoreStatements(
  driver: SqlDriver,
  backup: BackupFile,
  context: WriteContext,
): Promise<Statement[]> {
  const now = context.now();
  const statements: Statement[] = [{ sql: 'PRAGMA defer_foreign_keys = ON' }];

  for (const table of syncedTables) {
    const columns = await tableColumns(driver, table);
    const rows = backup.tables[table] ?? [];
    const restoredIds = new Set(rows.map((row) => String(row.id)));
    for (const row of rows) {
      statements.push(...upsertStatements(table, pick(row, columns), context, now));
    }
    const local = await driver.select<{ id: string }>(
      `SELECT id FROM ${table} WHERE deleted_at IS NULL`,
    );
    for (const { id } of local) {
      if (!restoredIds.has(id)) {
        statements.push(...softDeleteRow(table, id, context));
      }
    }
  }

  statements.push(...(await merchantMemoryDeltas(driver, backup, context, now)));
  statements.push({ sql: 'DELETE FROM merchant_memory' });
  for (const row of backup.tables.merchant_memory ?? []) {
    statements.push({
      sql: `INSERT INTO merchant_memory (merchant_key, category_id, count, last_used_at)
            VALUES (?, ?, ?, ?)`,
      params: [
        row.merchant_key ?? '',
        row.category_id ?? '',
        typeof row.count === 'number' ? row.count : 1,
        typeof row.last_used_at === 'string' ? row.last_used_at : now,
      ],
    });
  }

  for (const row of backup.tables.settings ?? []) {
    let value: unknown;
    try {
      value = JSON.parse(String(row.value_json));
    } catch {
      continue;
    }
    statements.push(...settingStatements(String(row.key), value, context));
  }

  return statements;
}

export function backupFileName(exportedAt: string): string {
  return `lume-backup-${exportedAt.slice(0, 10)}.json`;
}
