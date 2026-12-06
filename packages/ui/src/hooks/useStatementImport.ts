import type { Account, ImportBatch } from '@lume/db';
import {
  customCsvParser,
  detectParser,
  hashFile,
  parsers,
  sketchCsv,
  toFileInput,
  type CsvSketch,
  type CustomCsvFormat,
  type ParseResult,
  type StatementParser,
} from '@lume/importers';
import { useCallback } from 'react';
import { useStore } from './store';

export type PreparedImport = {
  fileName: string;
  fileHash: string;
  parser: Pick<StatementParser, 'id' | 'label' | 'accountKind'>;
  result: ParseResult;
  alreadyImported: ImportBatch | null;
};

export {
  nextRole,
  rolesComplete,
  type ColumnRole,
  type CsvSketch,
  type ParseIssue,
} from '@lume/importers';

export type TriedParser = { label: string; kind: 'header' | 'ofx' };

export type PrepareResult =
  | { ok: true; prepared: PreparedImport }
  | { ok: false; reason: 'empty' }
  | { ok: false; reason: 'unknown-format'; sketch: CsvSketch | null; tried: TriedParser[] };

export const customFormatsKey = 'import.customFormats';

export function fixableLines(result: ParseResult): number[] {
  return result.issues.flatMap((issue) => (issue.fix ? [issue.line] : []));
}

export function applyIssueFixes(result: ParseResult, fixedLines: ReadonlySet<number>): ParseResult {
  const fixes = result.issues.flatMap((issue) =>
    issue.fix && fixedLines.has(issue.line) ? [issue.fix] : [],
  );
  const replaced = new Set(fixes.map((fix) => fix.line));
  return {
    ...result,
    transactions: [
      ...result.transactions.filter((transaction) => !replaced.has(transaction.line)),
      ...fixes,
    ].sort((a, b) => a.line - b.line),
    issues: result.issues.filter((issue) => !(issue.fix && fixedLines.has(issue.line))),
  };
}

export const acceptedFormats = parsers.map((parser) => parser.label);

const lastAccountKey = (parserId: string, kind: StatementParser['accountKind']) =>
  kind === 'credit_card'
    ? `import.lastAccount.${parserId}.credit_card`
    : `import.lastAccount.${parserId}`;

function fitsKind(account: Account, kind: StatementParser['accountKind']): boolean {
  return (account.kind === 'credit_card') === (kind === 'credit_card');
}

export function pickAccount(
  accounts: readonly Account[],
  kind: StatementParser['accountKind'],
  lastAccountId: string | undefined,
): string | null {
  const active = accounts.filter((account) => !account.archivedAt);
  return (
    active.find((account) => account.id === lastAccountId && fitsKind(account, kind))?.id ??
    active.find((account) => account.kind === kind)?.id ??
    (kind === 'credit_card' ? null : active[0]?.id) ??
    null
  );
}

export function useStatementImport() {
  const store = useStore();

  const prepare = useCallback(
    async (name: string, bytes: Uint8Array): Promise<PrepareResult> => {
      const input = toFileInput(name, bytes);
      if (!input.text.trim()) {
        return { ok: false, reason: 'empty' };
      }
      const formats = (await store.settings.get<CustomCsvFormat[]>(customFormatsKey)) ?? [];
      const parser = detectParser(input, formats.map(customCsvParser));
      if (!parser) {
        return {
          ok: false,
          reason: 'unknown-format',
          sketch: sketchCsv(input.text),
          tried: parsers.map((item) => ({
            label: item.label,
            kind: item.id === 'ofx' ? 'ofx' : 'header',
          })),
        };
      }
      const fileHash = await hashFile(bytes);
      const result = parser.parse(input);
      return {
        ok: true,
        prepared: {
          fileName: name,
          fileHash,
          parser: {
            id: parser.id,
            label: parser.label,
            accountKind: result.statement?.accountKind ?? parser.accountKind,
          },
          result,
          alreadyImported: await store.imports.findCommittedByHash(fileHash),
        },
      };
    },
    [store],
  );

  const suggestedAccount = useCallback(
    async (prepared: PreparedImport, accounts: readonly Account[]) =>
      pickAccount(
        accounts,
        prepared.parser.accountKind,
        await store.settings.get<string>(
          lastAccountKey(prepared.parser.id, prepared.parser.accountKind),
        ),
      ),
    [store],
  );

  const stage = useCallback(
    async (prepared: PreparedImport, accountId: string): Promise<string> => {
      const batchId = await store.imports.stage({
        accountId,
        parserId: prepared.parser.id,
        fileName: prepared.fileName,
        fileHash: prepared.fileHash,
        lines: prepared.result.transactions,
        issues: prepared.result.issues.filter((issue) => issue.reason !== 'broken-text'),
        ...(prepared.result.statement ? { statement: prepared.result.statement } : {}),
      });
      await store.settings.set(
        lastAccountKey(prepared.parser.id, prepared.parser.accountKind),
        accountId,
      );
      return batchId;
    },
    [store],
  );

  const teach = useCallback(
    async (format: CustomCsvFormat) => {
      const formats = (await store.settings.get<CustomCsvFormat[]>(customFormatsKey)) ?? [];
      await store.settings.set(customFormatsKey, [
        ...formats.filter((item) => item.header !== format.header),
        format,
      ]);
    },
    [store],
  );

  return { prepare, suggestedAccount, stage, teach };
}
