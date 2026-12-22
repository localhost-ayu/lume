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
  {
    version: 2,
    name: 'statement import',
    statements: [
      `CREATE TABLE category_rules (
        id TEXT PRIMARY KEY,
        category_id TEXT NOT NULL REFERENCES categories(id),
        match_field TEXT NOT NULL CHECK (match_field IN ('merchant_key', 'description', 'amount')),
        match_type TEXT NOT NULL
          CHECK (match_type IN ('equals', 'contains', 'starts_with', 'regex', 'range')),
        pattern TEXT NOT NULL,
        priority INTEGER NOT NULL DEFAULT 0,
        origin TEXT NOT NULL CHECK (origin IN ('user', 'learned')),
        hits INTEGER NOT NULL DEFAULT 0,
        last_hit_at TEXT,
        enabled INTEGER NOT NULL DEFAULT 1,
        ${syncColumns}
      )`,
      `CREATE TABLE merchant_memory (
        merchant_key TEXT NOT NULL,
        category_id TEXT NOT NULL,
        count INTEGER NOT NULL,
        last_used_at TEXT NOT NULL,
        PRIMARY KEY (merchant_key, category_id)
      )`,
      `CREATE TABLE import_batches (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL REFERENCES accounts(id),
        parser_id TEXT NOT NULL,
        file_name TEXT NOT NULL,
        file_hash TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('staged', 'committed', 'discarded')),
        issues_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        committed_at TEXT
      )`,
      `CREATE INDEX import_batches_file_hash ON import_batches (file_hash)`,
      `CREATE TABLE import_rows (
        id TEXT PRIMARY KEY,
        batch_id TEXT NOT NULL REFERENCES import_batches(id),
        line INTEGER NOT NULL,
        occurred_on TEXT NOT NULL,
        amount_cents INTEGER NOT NULL,
        raw_description TEXT NOT NULL,
        merchant_key TEXT NOT NULL,
        external_id TEXT,
        dedupe_hash TEXT NOT NULL,
        duplicate_of TEXT,
        suggested_category_id TEXT,
        suggestion_source TEXT,
        suggestion_detail TEXT,
        suggested_rule_id TEXT,
        final_category_id TEXT,
        final_description TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('new', 'duplicate', 'ignored')),
        transaction_id TEXT
      )`,
      `CREATE INDEX import_rows_batch ON import_rows (batch_id)`,
      `CREATE INDEX transactions_dedupe_hash ON transactions (dedupe_hash)`,
      `CREATE INDEX transactions_external_id ON transactions (account_id, external_id)`,
      `CREATE INDEX transactions_import_batch ON transactions (import_batch_id)`,
    ],
  },
  {
    version: 3,
    name: 'recurrences',
    statements: [
      `CREATE TABLE recurrences (
        id TEXT PRIMARY KEY,
        description TEXT NOT NULL,
        merchant_key TEXT NOT NULL,
        account_id TEXT NOT NULL REFERENCES accounts(id),
        category_id TEXT REFERENCES categories(id),
        expected_amount_cents INTEGER NOT NULL,
        tolerance_cents INTEGER NOT NULL,
        cadence TEXT NOT NULL CHECK (cadence IN ('weekly', 'monthly', 'yearly')),
        next_expected_on TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('active', 'paused', 'ended', 'dismissed')),
        ${syncColumns}
      )`,
      `ALTER TABLE transactions ADD COLUMN recurrence_id TEXT REFERENCES recurrences(id)`,
      `CREATE INDEX transactions_recurrence ON transactions (recurrence_id)`,
      `CREATE INDEX transactions_merchant ON transactions (account_id, merchant_key)`,
    ],
  },
  {
    version: 4,
    name: 'transaction splits',
    statements: [
      `CREATE TABLE transaction_splits (
        id TEXT PRIMARY KEY,
        transaction_id TEXT NOT NULL REFERENCES transactions(id),
        category_id TEXT REFERENCES categories(id),
        amount_cents INTEGER NOT NULL,
        ${syncColumns}
      )`,
      `CREATE INDEX transaction_splits_transaction ON transaction_splits (transaction_id)`,
    ],
  },
  {
    version: 5,
    name: 'custom fields',
    statements: [
      `CREATE TABLE custom_fields (
        id TEXT PRIMARY KEY,
        entity TEXT NOT NULL CHECK (entity IN ('transaction')),
        name TEXT NOT NULL,
        type TEXT NOT NULL CHECK (type IN ('text', 'number', 'date', 'select')),
        options_json TEXT NOT NULL DEFAULT '[]',
        sort_order INTEGER NOT NULL DEFAULT 0,
        ${syncColumns}
      )`,
      `CREATE TABLE custom_field_values (
        id TEXT PRIMARY KEY,
        field_id TEXT NOT NULL REFERENCES custom_fields(id),
        entity_id TEXT NOT NULL,
        value TEXT NOT NULL,
        ${syncColumns}
      )`,
      `CREATE INDEX custom_field_values_entity ON custom_field_values (entity_id)`,
      `CREATE INDEX custom_field_values_field ON custom_field_values (field_id, entity_id)`,
    ],
  },
  {
    version: 6,
    name: 'credit card details',
    statements: [
      `ALTER TABLE accounts ADD COLUMN credit_limit_cents INTEGER NULL`,
      `ALTER TABLE accounts ADD COLUMN closing_day INTEGER NULL CHECK (closing_day BETWEEN 1 AND 31)`,
      `ALTER TABLE accounts ADD COLUMN due_day INTEGER NULL CHECK (due_day BETWEEN 1 AND 31)`,
    ],
  },
  {
    version: 7,
    name: 'import row splits',
    statements: [`ALTER TABLE import_rows ADD COLUMN final_splits_json TEXT NULL`],
  },
  {
    version: 8,
    name: 'import row tags',
    statements: [`ALTER TABLE import_rows ADD COLUMN final_tag_ids_json TEXT NULL`],
  },
  {
    version: 9,
    name: 'account opening balance',
    statements: [
      `ALTER TABLE accounts ADD COLUMN opening_balance_cents INTEGER NOT NULL DEFAULT 0`,
    ],
  },
  {
    version: 10,
    name: 'account include in total',
    statements: [`ALTER TABLE accounts ADD COLUMN include_in_total INTEGER NOT NULL DEFAULT 1`],
  },
  {
    version: 11,
    name: 'transaction excluded from totals',
    statements: [`ALTER TABLE transactions ADD COLUMN excluded INTEGER NOT NULL DEFAULT 0`],
  },
  {
    version: 12,
    name: 'import row account',
    statements: [`ALTER TABLE import_rows ADD COLUMN final_account_id TEXT NULL`],
  },
  {
    version: 13,
    name: 'sync peers',
    statements: [
      `CREATE TABLE sync_peers (
        device_id TEXT PRIMARY KEY,
        last_seq INTEGER NOT NULL,
        updated_at TEXT NOT NULL
      )`,
    ],
  },
  {
    version: 14,
    name: 'statement balance and one-sided moves',
    statements: [
      `ALTER TABLE import_batches ADD COLUMN period_start TEXT NULL`,
      `ALTER TABLE import_batches ADD COLUMN period_end TEXT NULL`,
      `ALTER TABLE import_batches ADD COLUMN bank_balance_cents INTEGER NULL`,
      `ALTER TABLE import_batches ADD COLUMN bank_balance_on TEXT NULL`,
      `ALTER TABLE import_batches ADD COLUMN statement_opening_cents INTEGER NULL`,
      `ALTER TABLE import_rows ADD COLUMN suggested_move TEXT NULL`,
      `ALTER TABLE import_rows ADD COLUMN final_transfer_account_id TEXT NULL`,
      `ALTER TABLE import_rows ADD COLUMN final_excluded INTEGER NOT NULL DEFAULT 0`,
    ],
  },
  {
    version: 15,
    name: 'account institution and own transfers',
    statements: [
      `ALTER TABLE accounts ADD COLUMN institution TEXT NULL`,
      `ALTER TABLE import_rows ADD COLUMN suggested_own_transfer TEXT NULL`,
    ],
  },
  {
    version: 16,
    name: 'balance checks and yield',
    statements: [
      `CREATE TABLE balance_checks (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL REFERENCES accounts(id),
        checked_on TEXT NOT NULL,
        amount_cents INTEGER NOT NULL,
        computed_cents INTEGER NOT NULL,
        source TEXT NOT NULL,
        note TEXT,
        ${syncColumns}
      )`,
      `CREATE INDEX balance_checks_account ON balance_checks (account_id, checked_on)`,
      `ALTER TABLE accounts ADD COLUMN yield_cdi_percent REAL NULL`,
      `ALTER TABLE accounts ADD COLUMN yield_product TEXT NULL`,
      `INSERT INTO balance_checks (id, account_id, checked_on, amount_cents, computed_cents,
         source, note, created_at, updated_at, deleted_at, device_id)
       SELECT 'opening-' || a.id, a.id, day, total, total, 'user', NULL,
              a.updated_at, a.updated_at, NULL, a.device_id
       FROM (
         SELECT a.*,
           COALESCE(
             (SELECT MAX(t.occurred_on) FROM transactions t
              WHERE t.account_id = a.id AND t.deleted_at IS NULL),
             substr(a.created_at, 1, 10)) AS day,
           a.opening_balance_cents + COALESCE(
             (SELECT SUM(t.amount_cents) FROM transactions t
              WHERE t.account_id = a.id AND t.deleted_at IS NULL), 0) AS total
         FROM accounts a
         WHERE a.deleted_at IS NULL AND a.opening_balance_cents <> 0
       ) a`,
    ],
  },
  {
    version: 17,
    name: 'planned entries and transfer pairs',
    statements: [
      `ALTER TABLE import_rows ADD COLUMN planned_id TEXT NULL`,
      `ALTER TABLE import_rows ADD COLUMN planned_accepted INTEGER NOT NULL DEFAULT 0`,
      `CREATE INDEX transactions_transfer_pair ON transactions (transfer_pair_id)`,
    ],
  },
  {
    version: 18,
    name: 'account joins the total on import',
    statements: [`ALTER TABLE import_batches ADD COLUMN joins_total INTEGER NOT NULL DEFAULT 0`],
  },
  {
    version: 19,
    name: 'transfer sides brought by another statement',
    statements: [
      `ALTER TABLE import_rows ADD COLUMN brought_by_batch_id TEXT NULL`,
      `ALTER TABLE import_rows ADD COLUMN brought_transfer_account_id TEXT NULL`,
      `CREATE INDEX import_rows_transaction ON import_rows (transaction_id)`,
    ],
  },
  {
    version: 20,
    name: 'line a moved statement had of its own',
    statements: [`ALTER TABLE import_rows ADD COLUMN own_line_id TEXT NULL`],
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
