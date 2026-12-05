import { currentSchemaVersion } from './backup';
import type { Row, SqlDriver, SqlValue, Statement } from './driver';
import { changeStatement, syncedEntities, type SyncedEntity, type WriteContext } from './sync';

export const changePackageFormat = 'lume-changes';
export const changePackageVersion = 1;

export type SyncChange = {
  seq: number;
  entity: string;
  entityId: string;
  op: 'insert' | 'update' | 'delete';
  payload: Record<string, SqlValue>;
  changedAt: string;
};

export type ChangePackage = {
  format: typeof changePackageFormat;
  formatVersion: number;
  schemaVersion: number;
  deviceId: string;
  changes: SyncChange[];
};

export type PackageProblem = 'invalid' | 'newer' | 'own';

export type ParsedPackage =
  { ok: true; package: ChangePackage } | { ok: false; problem: PackageProblem };

export type ApplyResult = { applied: number; skipped: number; repeated: number };

const baselineKey = 'sync_baseline_seq';

const ops = new Set(['insert', 'update', 'delete']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSqlValue(value: unknown): value is SqlValue {
  return value === null || typeof value === 'string' || typeof value === 'number';
}

function isChange(value: unknown): value is SyncChange {
  return (
    isRecord(value) &&
    typeof value.seq === 'number' &&
    Number.isInteger(value.seq) &&
    typeof value.entity === 'string' &&
    typeof value.entityId === 'string' &&
    typeof value.op === 'string' &&
    ops.has(value.op) &&
    typeof value.changedAt === 'string' &&
    isRecord(value.payload) &&
    Object.values(value.payload).every(isSqlValue)
  );
}

export function parseChangePackage(data: unknown, ownDeviceId?: string): ParsedPackage {
  if (
    !isRecord(data) ||
    data.format !== changePackageFormat ||
    typeof data.formatVersion !== 'number' ||
    typeof data.schemaVersion !== 'number' ||
    typeof data.deviceId !== 'string' ||
    data.deviceId === '' ||
    !Array.isArray(data.changes) ||
    !data.changes.every(isChange)
  ) {
    return { ok: false, problem: 'invalid' };
  }
  if (data.formatVersion > changePackageVersion || data.schemaVersion > currentSchemaVersion()) {
    return { ok: false, problem: 'newer' };
  }
  if (data.deviceId === ownDeviceId) {
    return { ok: false, problem: 'own' };
  }
  return {
    ok: true,
    package: {
      format: changePackageFormat,
      formatVersion: data.formatVersion,
      schemaVersion: data.schemaVersion,
      deviceId: data.deviceId,
      changes: data.changes,
    },
  };
}

async function readMeta(driver: SqlDriver, key: string): Promise<string | null> {
  const [row] = await driver.select<{ value: string }>(
    'SELECT value FROM local_meta WHERE key = ?',
    [key],
  );
  return row?.value ?? null;
}

function metaStatement(key: string, value: string): Statement {
  return {
    sql: `INSERT INTO local_meta (key, value) VALUES (?, ?)
          ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
    params: [key, value],
  };
}

export async function lastSeq(driver: SqlDriver): Promise<number> {
  const [row] = await driver.select<{ seq: number | null }>('SELECT MAX(seq) AS seq FROM changes');
  return row?.seq ?? 0;
}

export async function baselineStatements(
  driver: SqlDriver,
  context: WriteContext,
): Promise<Statement[]> {
  if ((await readMeta(driver, baselineKey)) !== null) {
    return [];
  }
  const now = context.now();
  const statements: Statement[] = [metaStatement(baselineKey, String((await lastSeq(driver)) + 1))];
  const settings = await driver.select<{ key: string; value_json: string }>(
    'SELECT key, value_json FROM settings ORDER BY key',
  );
  for (const row of settings) {
    statements.push(
      changeStatement('settings', row.key, 'update', { value_json: row.value_json }, context, now),
    );
  }
  for (const entity of syncedEntities) {
    const rows = await driver.select(`SELECT * FROM ${entity} ORDER BY created_at, id`);
    for (const row of rows) {
      statements.push(changeStatement(entity, String(row.id), 'insert', row, context, now));
    }
  }
  const memory = await driver.select<{ merchant_key: string; category_id: string; count: number }>(
    'SELECT merchant_key, category_id, count FROM merchant_memory ORDER BY merchant_key, category_id',
  );
  for (const row of memory) {
    statements.push(
      changeStatement(
        'merchant_memory',
        `${row.merchant_key}|${row.category_id}`,
        'update',
        { merchant_key: row.merchant_key, category_id: row.category_id, delta: row.count },
        context,
        now,
      ),
    );
  }
  return statements;
}

export async function ownChanges(
  driver: SqlDriver,
  deviceId: string,
  afterSeq = 0,
): Promise<SyncChange[]> {
  const baseline = Number((await readMeta(driver, baselineKey)) ?? Number.MAX_SAFE_INTEGER);
  const rows = await driver.select<{
    seq: number;
    entity: string;
    entity_id: string;
    op: SyncChange['op'];
    payload_json: string;
    changed_at: string;
  }>(
    `SELECT seq, entity, entity_id, op, payload_json, changed_at FROM changes
     WHERE device_id = ? AND seq >= ? AND seq > ? ORDER BY seq`,
    [deviceId, baseline, afterSeq],
  );
  return rows.map((row) => ({
    seq: row.seq,
    entity: row.entity,
    entityId: row.entity_id,
    op: row.op,
    payload: JSON.parse(row.payload_json) as Record<string, SqlValue>,
    changedAt: row.changed_at,
  }));
}

export function buildChangePackage(deviceId: string, changes: SyncChange[]): ChangePackage {
  return {
    format: changePackageFormat,
    formatVersion: changePackageVersion,
    schemaVersion: currentSchemaVersion(),
    deviceId,
    changes,
  };
}

type Version = { updatedAt: string; deviceId: string };

export function isNewer(incoming: Version, local: Version): boolean {
  if (incoming.updatedAt !== local.updatedAt) {
    return incoming.updatedAt > local.updatedAt;
  }
  return incoming.deviceId > local.deviceId;
}

function versionOf(values: Record<string, SqlValue>, fallback: Version): Version {
  return {
    updatedAt: typeof values.updated_at === 'string' ? values.updated_at : fallback.updatedAt,
    deviceId: typeof values.device_id === 'string' ? values.device_id : fallback.deviceId,
  };
}

const synced = new Set<string>(syncedEntities);

export async function applyStatements(
  driver: SqlDriver,
  pkg: ChangePackage,
  now: string,
): Promise<{ statements: Statement[]; result: ApplyResult }> {
  const [peer] = await driver.select<{ last_seq: number }>(
    'SELECT last_seq FROM sync_peers WHERE device_id = ?',
    [pkg.deviceId],
  );
  const seen = peer?.last_seq ?? 0;
  const result: ApplyResult = { applied: 0, skipped: 0, repeated: 0 };
  const statements: Statement[] = [{ sql: 'PRAGMA defer_foreign_keys = ON' }];
  const columns = new Map<string, Set<string>>();
  const versions = new Map<string, Version | null>();
  const settingVersions = new Map<string, Version | null>();
  let highest = seen;

  const columnsOf = async (entity: string) => {
    let known = columns.get(entity);
    if (!known) {
      const rows = await driver.select<{ name: string }>(
        `SELECT name FROM pragma_table_info('${entity}')`,
      );
      known = new Set(rows.map((row) => row.name));
      columns.set(entity, known);
    }
    return known;
  };

  const localVersion = async (entity: string, id: string) => {
    const key = `${entity}|${id}`;
    if (!versions.has(key)) {
      const [row] = await driver.select<{ updated_at: string; device_id: string }>(
        `SELECT updated_at, device_id FROM ${entity} WHERE id = ?`,
        [id],
      );
      versions.set(key, row ? { updatedAt: row.updated_at, deviceId: row.device_id } : null);
    }
    return versions.get(key) ?? null;
  };

  const localSetting = async (key: string) => {
    if (!settingVersions.has(key)) {
      const [row] = await driver.select<{ updated_at: string; device_id: string }>(
        'SELECT updated_at, device_id FROM settings WHERE key = ?',
        [key],
      );
      settingVersions.set(key, row ? { updatedAt: row.updated_at, deviceId: row.device_id } : null);
    }
    return settingVersions.get(key) ?? null;
  };

  for (const change of [...pkg.changes].sort((a, b) => a.seq - b.seq)) {
    if (change.seq <= seen) {
      result.repeated += 1;
      continue;
    }
    highest = Math.max(highest, change.seq);
    const planned = await planChange(change);
    if (planned.length === 0) {
      result.skipped += 1;
    } else {
      result.applied += 1;
      statements.push(...planned);
    }
  }

  async function planChange(change: SyncChange): Promise<Statement[]> {
    const fallback = { updatedAt: change.changedAt, deviceId: pkg.deviceId };
    if (change.entity === 'settings') {
      const valueJson = change.payload.value_json;
      if (typeof valueJson !== 'string') {
        return [];
      }
      const local = await localSetting(change.entityId);
      if (local && !isNewer(fallback, local)) {
        return [];
      }
      settingVersions.set(change.entityId, fallback);
      return [
        {
          sql: `INSERT INTO settings (key, value_json, updated_at, device_id) VALUES (?, ?, ?, ?)
                ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json,
                  updated_at = excluded.updated_at, device_id = excluded.device_id`,
          params: [change.entityId, valueJson, fallback.updatedAt, fallback.deviceId],
        },
      ];
    }
    if (change.entity === 'merchant_memory') {
      const { merchant_key: merchantKey, category_id: categoryId, delta } = change.payload;
      if (
        typeof merchantKey !== 'string' ||
        typeof categoryId !== 'string' ||
        typeof delta !== 'number'
      ) {
        return [];
      }
      return [
        {
          sql: `INSERT INTO merchant_memory (merchant_key, category_id, count, last_used_at)
                VALUES (?, ?, MAX(?, 0), ?)
                ON CONFLICT (merchant_key, category_id) DO UPDATE SET
                  count = MAX(merchant_memory.count + ?, 0),
                  last_used_at = MAX(merchant_memory.last_used_at, excluded.last_used_at)`,
          params: [merchantKey, categoryId, delta, change.changedAt, delta],
        },
        {
          sql: 'DELETE FROM merchant_memory WHERE merchant_key = ? AND category_id = ? AND count = 0',
          params: [merchantKey, categoryId],
        },
      ];
    }
    if (!synced.has(change.entity)) {
      return [];
    }
    const entity = change.entity as SyncedEntity;
    const known = await columnsOf(entity);
    const values: Row = Object.fromEntries(
      Object.entries(change.payload).filter(([column]) => known.has(column) && column !== 'id'),
    );
    const incoming = versionOf(values, fallback);
    values.updated_at = incoming.updatedAt;
    values.device_id = incoming.deviceId;
    const local = await localVersion(entity, change.entityId);
    if (!local) {
      if (change.op !== 'insert') {
        return [];
      }
      versions.set(`${entity}|${change.entityId}`, incoming);
      const row: Row = { id: change.entityId, ...values };
      const names = Object.keys(row);
      return [
        {
          sql: `INSERT INTO ${entity} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`,
          params: Object.values(row),
        },
      ];
    }
    if (!isNewer(incoming, local)) {
      return [];
    }
    versions.set(`${entity}|${change.entityId}`, incoming);
    const names = Object.keys(values);
    return [
      {
        sql: `UPDATE ${entity} SET ${names.map((name) => `${name} = ?`).join(', ')} WHERE id = ?`,
        params: [...Object.values(values), change.entityId],
      },
    ];
  }

  if (highest > seen) {
    statements.push({
      sql: `INSERT INTO sync_peers (device_id, last_seq, updated_at) VALUES (?, ?, ?)
            ON CONFLICT (device_id) DO UPDATE SET last_seq = excluded.last_seq,
              updated_at = excluded.updated_at`,
      params: [pkg.deviceId, highest, now],
    });
  }
  return { statements, result };
}

export type SyncPeer = { deviceId: string; lastSeq: number; updatedAt: string };

export type SyncStatus = { joined: boolean; peers: SyncPeer[]; lastSeq: number };

export async function syncStatus(driver: SqlDriver): Promise<SyncStatus> {
  const peers = await driver.select<{ device_id: string; last_seq: number; updated_at: string }>(
    'SELECT device_id, last_seq, updated_at FROM sync_peers ORDER BY updated_at DESC',
  );
  return {
    joined: (await readMeta(driver, baselineKey)) !== null,
    peers: peers.map((row) => ({
      deviceId: row.device_id,
      lastSeq: row.last_seq,
      updatedAt: row.updated_at,
    })),
    lastSeq: await lastSeq(driver),
  };
}

export function changePackageFileName(at: string): string {
  return `lume-mudancas-${at.slice(0, 10)}.lumesync`;
}

export type SyncConfig = {
  url: string;
  spaceId: string;
  serverDeviceId: string;
  token: string;
  key: string;
  cursor: number;
  pushedSeq: number;
  lastSyncAt: string | null;
  lastError: string | null;
};

const configKey = 'sync_config';

export async function readSyncConfig(driver: SqlDriver): Promise<SyncConfig | null> {
  const stored = await readMeta(driver, configKey);
  if (!stored) {
    return null;
  }
  try {
    return JSON.parse(stored) as SyncConfig;
  } catch {
    return null;
  }
}

export function syncConfigStatement(config: SyncConfig | null): Statement {
  return config
    ? metaStatement(configKey, JSON.stringify(config))
    : { sql: 'DELETE FROM local_meta WHERE key = ?', params: [configKey] };
}

export async function joinStatements(driver: SqlDriver): Promise<Statement[]> {
  return [
    { sql: 'PRAGMA defer_foreign_keys = ON' },
    ...[...syncedEntities].reverse().map((entity) => ({ sql: `DELETE FROM ${entity}` })),
    { sql: 'DELETE FROM import_rows' },
    { sql: 'DELETE FROM import_batches' },
    { sql: 'DELETE FROM merchant_memory' },
    { sql: 'DELETE FROM settings' },
    { sql: 'DELETE FROM sync_peers' },
    metaStatement(baselineKey, String((await lastSeq(driver)) + 1)),
  ];
}
