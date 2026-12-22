import {
  addDays,
  crossAccountMatches,
  merchantKey,
  sameInstitution,
  type CrossAccountMatch,
} from '@lume/core';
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
import { useCallback, useMemo } from 'react';
import { statementNames, useSettings } from './settings';
import { useLiveQuery, useStore } from './store';

export type PreparedImport = {
  fileName: string;
  fileHash: string;
  parser: Pick<StatementParser, 'id' | 'label' | 'accountKind'>;
  institution: string | null;
  guessedInstitution: string | null;
  sketch: CsvSketch | null;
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

const parserBankKey = (parserId: string) => `import.bank.${parserId}`;

function fitsKind(account: Account, kind: StatementParser['accountKind']): boolean {
  return (account.kind === 'credit_card') === (kind === 'credit_card');
}

function fitsBank(account: Account, institution: string | null): boolean {
  return !institution || !account.institution || sameInstitution(account.institution, institution);
}

export function pickAccount(
  accounts: readonly Account[],
  kind: StatementParser['accountKind'],
  lastAccountId: string | undefined,
  institution: string | null = null,
): string | null {
  const active = accounts.filter((account) => !account.archivedAt);
  const usual = active.filter(
    (account) =>
      account.includeInTotal && fitsKind(account, kind) && fitsBank(account, institution),
  );
  return (
    active.find(
      (account) =>
        account.id === lastAccountId && fitsKind(account, kind) && fitsBank(account, institution),
    )?.id ??
    (institution
      ? active.find(
          (account) => fitsKind(account, kind) && sameInstitution(account.institution, institution),
        )?.id
      : undefined) ??
    usual.find((account) => account.kind === kind)?.id ??
    usual[0]?.id ??
    null
  );
}

export function useStatementImport() {
  const store = useStore();
  const { settings } = useSettings();
  const ownNames = useMemo(() => statementNames(settings.profile), [settings.profile]);

  const prepare = useCallback(
    async (name: string, bytes: Uint8Array): Promise<PrepareResult> => {
      const input = toFileInput(name, bytes);
      if (!input.text.trim()) {
        return { ok: false, reason: 'empty' };
      }
      const formats = (await store.settings.get<CustomCsvFormat[]>(customFormatsKey)) ?? [];
      const parser = detectParser(
        input,
        formats.map(customCsvParser),
        formats.filter((format) => format.replaces).map(customCsvParser),
      );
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
      const guess =
        result.statement?.institution ??
        (await store.settings.get<string>(parserBankKey(parser.id))) ??
        parser.institution ??
        null;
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
          institution: guess,
          guessedInstitution: guess,
          sketch: parser.id === 'ofx' ? null : sketchCsv(input.text),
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
        prepared.institution,
      ),
    [store],
  );

  const rememberFormatBank = useCallback(
    async (prepared: PreparedImport, accountId: string) => {
      if (!prepared.parser.id.startsWith('custom:') || prepared.institution) {
        return;
      }
      const account = (await store.accounts.list()).find((item) => item.id === accountId);
      if (!account?.institution) {
        return;
      }
      const formats = (await store.settings.get<CustomCsvFormat[]>(customFormatsKey)) ?? [];
      const id = prepared.parser.id.slice('custom:'.length);
      await store.settings.set(
        customFormatsKey,
        formats.map((format) =>
          format.id === id ? { ...format, institution: account.institution ?? undefined } : format,
        ),
      );
    },
    [store],
  );

  const stage = useCallback(
    async (prepared: PreparedImport, accountId: string, joinsTotal = false): Promise<string> => {
      const batchId = await store.imports.stage({
        accountId,
        parserId: prepared.parser.id,
        fileName: prepared.fileName,
        fileHash: prepared.fileHash,
        lines: prepared.result.transactions,
        issues: prepared.result.issues.filter((issue) => issue.reason !== 'broken-text'),
        ...(prepared.result.statement ? { statement: prepared.result.statement } : {}),
        ownNames,
        joinsTotal,
      });
      await store.settings.set(
        lastAccountKey(prepared.parser.id, prepared.parser.accountKind),
        accountId,
      );
      await rememberFormatBank(prepared, accountId);
      if (prepared.institution) {
        if (prepared.institution !== prepared.guessedInstitution) {
          await store.settings.set(parserBankKey(prepared.parser.id), prepared.institution);
        }
        const account = (await store.accounts.list()).find((item) => item.id === accountId);
        if (account && !account.institution) {
          await store.accounts.update(accountId, { institution: prepared.institution });
        }
      }
      return batchId;
    },
    [ownNames, rememberFormatBank, store],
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

export function useCrossAccountMatch(
  prepared: PreparedImport,
  accountId: string,
): CrossAccountMatch | null {
  const lines = prepared.result.transactions;
  const dates = lines.map((line) => line.occurredOn).sort();
  const start = dates[0];
  const last = dates.at(-1);
  const { data } = useLiveQuery(`import:cross:${prepared.fileHash}:${accountId}`, async (s) => {
    if (!start || !last) {
      return null;
    }
    const existing = await s.imports.fingerprints({ start, end: addDays(last, 1) });
    return crossAccountMatches(
      lines.map((line) => ({
        occurredOn: line.occurredOn,
        amountCents: line.amountCents,
        merchantKey: merchantKey(line.rawDescription),
        externalId: line.externalId,
      })),
      existing,
      accountId,
    );
  });
  return data ?? null;
}
