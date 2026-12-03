import type { Account, ImportBatch } from '@lume/db';
import {
  detectParser,
  hashFile,
  parsers,
  toFileInput,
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

export type PrepareResult =
  { ok: true; prepared: PreparedImport } | { ok: false; reason: 'unknown-format' | 'empty' };

export const acceptedFormats = parsers.map((parser) => parser.label);

const lastAccountKey = (parserId: string) => `import.lastAccount.${parserId}`;

export function pickAccount(
  accounts: readonly Account[],
  kind: StatementParser['accountKind'],
  lastAccountId: string | undefined,
): string | null {
  const active = accounts.filter((account) => !account.archivedAt);
  return (
    active.find((account) => account.id === lastAccountId)?.id ??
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
      const parser = detectParser(input);
      if (!parser) {
        return { ok: false, reason: 'unknown-format' };
      }
      const fileHash = await hashFile(bytes);
      return {
        ok: true,
        prepared: {
          fileName: name,
          fileHash,
          parser: { id: parser.id, label: parser.label, accountKind: parser.accountKind },
          result: parser.parse(input),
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
        await store.settings.get<string>(lastAccountKey(prepared.parser.id)),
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
        issues: prepared.result.issues,
      });
      await store.settings.set(lastAccountKey(prepared.parser.id), accountId);
      return batchId;
    },
    [store],
  );

  return { prepare, suggestedAccount, stage };
}
