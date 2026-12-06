import type { Cents, DateRange, IsoDate } from '@lume/core';

export type FileInput = {
  name: string;
  bytes: Uint8Array;
  text: string;
};

export type RawTransaction = {
  line: number;
  occurredOn: IsoDate;
  amountCents: Cents;
  rawDescription: string;
  externalId: string | null;
};

export type ParseIssueReason =
  | 'invalid-date'
  | 'invalid-amount'
  | 'broken-text'
  | 'missing-description'
  | 'missing-columns'
  | 'empty-file';

export type ParseIssue = {
  line: number;
  reason: ParseIssueReason;
  content: string;
  fix?: RawTransaction;
};

export type StatementInfo = {
  accountKind?: 'checking' | 'credit_card';
  period: DateRange | null;
  balance: { cents: Cents; on: IsoDate } | null;
  openingCents: Cents | null;
  institution?: string | null;
};

export type ParseResult = {
  transactions: RawTransaction[];
  issues: ParseIssue[];
  statement?: StatementInfo;
};

export interface StatementParser {
  id: string;
  label: string;
  accountKind: 'checking' | 'credit_card';
  institution?: string;
  detect(input: FileInput): boolean;
  parse(input: FileInput): ParseResult;
}
