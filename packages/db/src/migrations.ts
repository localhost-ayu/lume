import type { SqlDriver } from './driver';

export type Migration = {
  version: number;
  name: string;
  statements: string[];
};

const syncColumns = `
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  device_id TEXT NOT NULL`;

export const migrations: readonly Migration[] = [
  {
    version: 1,
    name: 'base schema',
    statements: [
      `CREATE TABLE accounts (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('checking', 'credit_card', 'cash', 'savings')),
        currency TEXT NOT NULL DEFAULT 'BRL',
        color TEXT,
        icon TEXT,
        archived_at TEXT,
        ${syncColumns}
      )`,
      `CREATE TABLE categories (
        id TEXT PRIMARY KEY,
        parent_id TEXT REFERENCES categories(id),
        key TEXT,
        name TEXT NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('expense', 'income', 'transfer')),
        color TEXT,
        icon TEXT,
        sort_order INTEGER NOT NULL DEFAULT 0,
        ${syncColumns}
      )`,
      `CREATE TABLE transactions (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL REFERENCES accounts(id),
        category_id TEXT REFERENCES categories(id),
        occurred_on TEXT NOT NULL,
        amount_cents INTEGER NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        raw_description TEXT,
        merchant_key TEXT,
        notes TEXT,
        source TEXT NOT NULL CHECK (source IN ('manual', 'import', 'recurring')),
        import_batch_id TEXT,
        external_id TEXT,
        dedupe_hash TEXT,
        transfer_pair_id TEXT,
        ${syncColumns}
      )`,
      `CREATE INDEX transactions_occurred_on ON transactions (occurred_on)`,
      `CREATE INDEX transactions_account ON transactions (account_id)`,
      `CREATE TABLE tags (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        color TEXT,
        ${syncColumns}
      )`,
      `CREATE TABLE transaction_tags (
        id TEXT PRIMARY KEY,
        transaction_id TEXT NOT NULL REFERENCES transactions(id),
        tag_id TEXT NOT NULL REFERENCES tags(id),
        ${syncColumns}
      )`,
      `CREATE TABLE settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        device_id TEXT NOT NULL
      )`,
      `CREATE TABLE changes (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        entity TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        op TEXT NOT NULL CHECK (op IN ('insert', 'update', 'delete')),
        payload_json TEXT NOT NULL,
        changed_at TEXT NOT NULL,
        device_id TEXT NOT NULL,
        synced_at TEXT
      )`,
      `CREATE TABLE local_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      )`,
    ],
  },
];

const migrationsTable = `CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  applied_at TEXT NOT NULL
)`;

export async function pendingMigrations(
  driver: SqlDriver,
  available: readonly Migration[] = migrations,
): Promise<Migration[]> {
  await driver.batch([{ sql: migrationsTable }]);
  const [row] = await driver.select<{ version: number | null }>(
    'SELECT MAX(version) AS version FROM schema_migrations',
  );
  const current = row?.version ?? 0;
  return available.filter((migration) => migration.version > current);
}

export async function migrate(
  driver: SqlDriver,
  options: {
    available?: readonly Migration[];
    beforeMigrate?: () => Promise<void>;
    now?: () => string;
  } = {},
): Promise<Migration[]> {
  const pending = await pendingMigrations(driver, options.available);
  if (pending.length === 0) {
    return [];
  }
  await options.beforeMigrate?.();
  const now = options.now ?? (() => new Date().toISOString());
  for (const migration of pending) {
    await driver.batch([
      ...migration.statements.map((sql) => ({ sql })),
      {
        sql: 'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
        params: [migration.version, migration.name, now()],
      },
    ]);
  }
  return pending;
}
