export type SqlValue = string | number | null;

export type Statement = {
  sql: string;
  params?: SqlValue[];
};

export type Row = Record<string, SqlValue>;

export interface SqlDriver {
  select<T extends Row = Row>(sql: string, params?: SqlValue[]): Promise<T[]>;
  batch(statements: Statement[]): Promise<void>;
}
