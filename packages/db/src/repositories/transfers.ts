import {
  addDays,
  cardPixFee,
  daysBetween,
  findTransferPairs,
  isAccountFromCard,
  isCardToAccount,
  isBillPayment,
  knownMove,
  merchantKey,
  ownTransferDirection,
  transferPairKey,
  transferWindowDays,
  type IsoDate,
  type KnownMove,
  type TransferPair,
} from '@lume/core';
import type { RepositoryDeps } from '../store';
import type { Statement } from '../driver';
import { defaultOtherOwnName, type NewAccountNames } from './imports';
import { insertRow, restoreRow, softDeleteRow, updateRow } from '../sync';
import { settingsRepository } from './settings';

export type TransferSide = {
  id: string;
  accountId: string;
  occurredOn: IsoDate;
  description: string;
  categoryId: string | null;
};

export type TransferSuggestion = TransferPair & {
  outgoing: TransferSide;
  incoming: TransferSide;
  replacesId: string | null;
};

export type PairOptions = {
  feeCents?: number;
  replacesId?: string | null;
  feeDescription?: string;
};

export type PairResult = {
  pairId: string;
  outgoingId: string;
  incomingId: string;
  feeId: string | null;
  feeCents: number;
  replaced: { id: string; pairId: string } | null;
};

type SideRow = {
  id: string;
  account_id: string;
  occurred_on: string;
  amount_cents: number;
  description: string;
  category_id?: string | null;
};

export type BillPayment = {
  transactionId: string;
  accountId: string;
  occurredOn: IsoDate;
  amountCents: number;
  description: string;
  targetAccountIds: string[];
};

export type KnownMoveRow = {
  transactionId: string;
  accountId: string;
  occurredOn: IsoDate;
  amountCents: number;
  description: string;
  move: KnownMove | 'own';
};

export type AppliedMoves = {
  accountIds: string[];
  counterparts: { transactionId: string; counterpartId: string }[];
  excludedIds: string[];
};

const dismissedKey = 'transfers.dismissedPairs';
export const dismissedMovesKey = 'transfers.dismissedMoves';
const dismissedBillsKey = 'transfers.dismissedBills';
const lookbackDays = 120;
const feeExternalId = (pairId: string) => `fee:${pairId}`;

function toSide(row: SideRow): TransferSide {
  return {
    id: row.id,
    accountId: row.account_id,
    occurredOn: row.occurred_on,
    description: row.description,
    categoryId: row.category_id ?? null,
  };
}

export function transfersRepository(deps: RepositoryDeps) {
  const { driver, context, write } = deps;
  const settings = settingsRepository(deps);

  async function feeCategoryId(): Promise<string | null> {
    const rows = await driver.select<{ id: string; key: string }>(
      `SELECT id, key FROM categories WHERE deleted_at IS NULL AND key IN ('fees', 'other-expense')`,
    );
    return (rows.find((row) => row.key === 'fees') ?? rows[0])?.id ?? null;
  }

  const repository = {
    async suggestions(today: IsoDate): Promise<TransferSuggestion[]> {
      const since = addDays(today, -lookbackDays);
      const [rows, provisional, dismissed] = await Promise.all([
        driver.select<SideRow>(
          `SELECT id, account_id, occurred_on, amount_cents, description, category_id FROM transactions
           WHERE deleted_at IS NULL AND transfer_pair_id IS NULL AND occurred_on >= ?`,
          [since],
        ),
        driver.select<SideRow & { pair_id: string; partner_id: string; partner_amount: number }>(
          `SELECT p.id, p.account_id, p.occurred_on, p.amount_cents, p.description, p.category_id,
                  p.transfer_pair_id AS pair_id, o.id AS partner_id, o.amount_cents AS partner_amount
           FROM transactions p
           JOIN transactions o ON o.transfer_pair_id = p.transfer_pair_id AND o.id <> p.id
             AND o.deleted_at IS NULL
           WHERE p.deleted_at IS NULL AND p.source = 'manual' AND p.amount_cents < 0
             AND p.occurred_on >= ?`,
          [since],
        ),
        settings.get<string[]>(dismissedKey),
      ]);
      const ignored = new Set(dismissed ?? []);
      const byId = new Map(rows.map((row) => [row.id, row]));
      const sample = (row: SideRow) => ({
        id: row.id,
        accountId: row.account_id,
        occurredOn: row.occurred_on,
        amountCents: row.amount_cents,
        description: row.description,
      });
      const pairs: TransferSuggestion[] = findTransferPairs(rows.map(sample), ignored).flatMap(
        (pair) => {
          const outgoing = byId.get(pair.outgoingId);
          const incoming = byId.get(pair.incomingId);
          return outgoing && incoming
            ? [
                {
                  ...pair,
                  outgoing: toSide(outgoing),
                  incoming: toSide(incoming),
                  replacesId: null,
                },
              ]
            : [];
        },
      );
      const used = new Set(pairs.flatMap((pair) => [pair.outgoingId, pair.incomingId]));
      const partners = await driver.select<SideRow>(
        `SELECT id, account_id, occurred_on, amount_cents, description, category_id
         FROM transactions WHERE id IN (${provisional.map(() => '?').join(', ') || "''"})`,
        provisional.map((row) => row.partner_id),
      );
      const partnerById = new Map(partners.map((row) => [row.id, row]));
      for (const stand of provisional) {
        const partner = partnerById.get(stand.partner_id);
        if (!partner || !isAccountFromCard(partner.description)) {
          continue;
        }
        const real = rows.find(
          (row) =>
            !used.has(row.id) &&
            row.account_id === stand.account_id &&
            isCardToAccount(row.description) &&
            !ignored.has(transferPairKey({ outgoingId: row.id, incomingId: partner.id })) &&
            cardPixFee(sample(row), sample(partner)) !== null,
        );
        if (!real) {
          continue;
        }
        used.add(real.id);
        pairs.push({
          outgoingId: real.id,
          incomingId: partner.id,
          amountCents: partner.amount_cents,
          daysApart: Math.abs(daysBetween(real.occurred_on, partner.occurred_on)),
          feeCents: -real.amount_cents - partner.amount_cents,
          outgoing: toSide(real),
          incoming: toSide(partner),
          replacesId: stand.id,
        });
      }
      return pairs;
    },

    async pair(
      outgoingId: string,
      incomingId: string,
      options: PairOptions = {},
    ): Promise<PairResult> {
      const pairId = context.newId();
      const feeCents = options.feeCents ?? 0;
      const statements: Statement[] = [];
      let replaced: PairResult['replaced'] = null;
      if (options.replacesId) {
        const [stand] = await driver.select<{ transfer_pair_id: string | null }>(
          'SELECT transfer_pair_id FROM transactions WHERE id = ?',
          [options.replacesId],
        );
        replaced = { id: options.replacesId, pairId: stand?.transfer_pair_id ?? '' };
        statements.push(...softDeleteRow('transactions', options.replacesId, context));
      }
      let feeId: string | null = null;
      let outgoingAmount: number | null = null;
      if (feeCents > 0) {
        const [outgoing] = await driver.select<{
          account_id: string;
          occurred_on: string;
          amount_cents: number;
        }>('SELECT account_id, occurred_on, amount_cents FROM transactions WHERE id = ?', [
          outgoingId,
        ]);
        if (outgoing) {
          outgoingAmount = outgoing.amount_cents + feeCents;
          feeId = context.newId();
          statements.push(
            ...insertRow(
              'transactions',
              {
                id: feeId,
                account_id: outgoing.account_id,
                category_id: await feeCategoryId(),
                occurred_on: outgoing.occurred_on,
                amount_cents: -feeCents,
                description: options.feeDescription ?? 'Tarifa',
                source: 'manual',
                external_id: feeExternalId(pairId),
              },
              context,
            ),
          );
        }
      }
      statements.push(
        ...updateRow(
          'transactions',
          outgoingId,
          outgoingAmount !== null
            ? { transfer_pair_id: pairId, category_id: null, amount_cents: outgoingAmount }
            : { transfer_pair_id: pairId, category_id: null },
          context,
        ),
        ...updateRow(
          'transactions',
          incomingId,
          { transfer_pair_id: pairId, category_id: null },
          context,
        ),
      );
      await write(statements);
      return { pairId, outgoingId, incomingId, feeId, feeCents: feeId ? feeCents : 0, replaced };
    },

    async undoPair(result: PairResult): Promise<void> {
      await repository.unpair(result.outgoingId);
      if (result.replaced) {
        await write([
          ...restoreRow('transactions', result.replaced.id, context),
          ...updateRow(
            'transactions',
            result.incomingId,
            { transfer_pair_id: result.replaced.pairId },
            context,
          ),
        ]);
      }
    },

    async unpair(transactionId: string): Promise<void> {
      const rows = await driver.select<{ id: string; transfer_pair_id: string }>(
        `SELECT id, transfer_pair_id FROM transactions WHERE transfer_pair_id = (
           SELECT transfer_pair_id FROM transactions WHERE id = ?
         )`,
        [transactionId],
      );
      const pairId = rows[0]?.transfer_pair_id;
      const [fee] = pairId
        ? await driver.select<{ id: string; account_id: string; amount_cents: number }>(
            `SELECT id, account_id, amount_cents FROM transactions
             WHERE external_id = ? AND deleted_at IS NULL`,
            [feeExternalId(pairId)],
          )
        : [];
      const statements: Statement[] = rows.flatMap((row) =>
        updateRow('transactions', row.id, { transfer_pair_id: null }, context),
      );
      if (fee) {
        const [charged] = await driver.select<{ id: string; amount_cents: number }>(
          `SELECT id, amount_cents FROM transactions WHERE transfer_pair_id = ? AND account_id = ?
             AND amount_cents < 0`,
          [pairId ?? '', fee.account_id],
        );
        statements.push(...softDeleteRow('transactions', fee.id, context));
        if (charged) {
          statements.push(
            ...updateRow(
              'transactions',
              charged.id,
              { amount_cents: charged.amount_cents + fee.amount_cents },
              context,
            ),
          );
        }
      }
      await write(statements);
    },

    async counterpart(transactionId: string): Promise<{ id: string; accountId: string } | null> {
      const [row] = await driver.select<{ id: string; account_id: string }>(
        `SELECT other.id, other.account_id FROM transactions this
         JOIN transactions other ON other.transfer_pair_id = this.transfer_pair_id
           AND other.id <> this.id AND other.deleted_at IS NULL
         WHERE this.id = ?`,
        [transactionId],
      );
      return row ? { id: row.id, accountId: row.account_id } : null;
    },

    async dismiss(pair: Pick<TransferPair, 'outgoingId' | 'incomingId'>): Promise<void> {
      const dismissed = (await settings.get<string[]>(dismissedKey)) ?? [];
      await settings.set(dismissedKey, [...dismissed, transferPairKey(pair)]);
    },

    async undismiss(pair: Pick<TransferPair, 'outgoingId' | 'incomingId'>): Promise<void> {
      const dismissed = (await settings.get<string[]>(dismissedKey)) ?? [];
      const key = transferPairKey(pair);
      await settings.set(
        dismissedKey,
        dismissed.filter((item) => item !== key),
      );
    },

    async billPayments(today: IsoDate): Promise<BillPayment[]> {
      const [rows, accounts, pairs, dismissed] = await Promise.all([
        driver.select<SideRow>(
          `SELECT t.id, t.account_id, t.occurred_on, t.amount_cents, t.description
           FROM transactions t
           WHERE t.deleted_at IS NULL AND t.transfer_pair_id IS NULL AND t.category_id IS NULL
             AND t.occurred_on >= ?
             AND NOT EXISTS (SELECT 1 FROM transaction_splits s
                             WHERE s.transaction_id = t.id AND s.deleted_at IS NULL)
           ORDER BY t.occurred_on DESC, t.id`,
          [addDays(today, -lookbackDays)],
        ),
        driver.select<{ id: string; kind: string }>(
          'SELECT id, kind FROM accounts WHERE deleted_at IS NULL AND archived_at IS NULL ORDER BY name',
        ),
        repository.suggestions(today),
        settings.get<string[]>(dismissedBillsKey),
      ]);
      const paired = new Set(pairs.flatMap((pair) => [pair.outgoingId, pair.incomingId]));
      const skipped = new Set(dismissed ?? []);
      const kinds = new Map(accounts.map((account) => [account.id, account.kind]));
      return rows.flatMap((row) => {
        if (paired.has(row.id) || skipped.has(row.id) || !isBillPayment(row.description)) {
          return [];
        }
        const fromCard = kinds.get(row.account_id) === 'credit_card';
        const targetAccountIds = accounts
          .filter((account) => account.id !== row.account_id)
          .filter((account) => (account.kind === 'credit_card') !== fromCard)
          .map((account) => account.id);
        return targetAccountIds.length > 0
          ? [
              {
                transactionId: row.id,
                accountId: row.account_id,
                occurredOn: row.occurred_on,
                amountCents: row.amount_cents,
                description: row.description,
                targetAccountIds,
              },
            ]
          : [];
      });
    },

    async payBill(transactionId: string, targetAccountId: string): Promise<string> {
      const [row] = await driver.select<SideRow>(
        `SELECT id, account_id, occurred_on, amount_cents, description FROM transactions
         WHERE id = ? AND deleted_at IS NULL AND transfer_pair_id IS NULL`,
        [transactionId],
      );
      if (!row) {
        throw new Error(`Transaction ${transactionId} cannot be paired`);
      }
      const counterpartId = context.newId();
      const pairId = context.newId();
      await write([
        ...insertRow(
          'transactions',
          {
            id: counterpartId,
            account_id: targetAccountId,
            category_id: null,
            occurred_on: row.occurred_on,
            amount_cents: -row.amount_cents,
            description: row.description,
            merchant_key: merchantKey(row.description) || null,
            source: 'manual',
            transfer_pair_id: pairId,
          },
          context,
        ),
        ...updateRow(
          'transactions',
          row.id,
          { transfer_pair_id: pairId, category_id: null },
          context,
        ),
      ]);
      return counterpartId;
    },

    async undoBill(transactionId: string, counterpartId: string): Promise<void> {
      await write([
        ...updateRow('transactions', transactionId, { transfer_pair_id: null }, context),
        ...softDeleteRow('transactions', counterpartId, context),
      ]);
    },

    async knownMoves(ownNames: readonly string[] = []): Promise<KnownMoveRow[]> {
      const [rows, dismissed] = await Promise.all([
        driver.select<SideRow>(
          `SELECT t.id, t.account_id, t.occurred_on, t.amount_cents, t.description
           FROM transactions t
           WHERE t.deleted_at IS NULL AND t.transfer_pair_id IS NULL AND t.excluded = 0
             AND NOT EXISTS (SELECT 1 FROM import_rows r
                             WHERE r.transaction_id = t.id AND r.suggested_move IS NOT NULL)
           ORDER BY t.occurred_on DESC, t.id`,
        ),
        settings.get<string[]>(dismissedMovesKey),
      ]);
      const skipped = new Set(dismissed ?? []);
      const byAmount = new Map<number, SideRow[]>();
      for (const row of rows) {
        byAmount.set(row.amount_cents, [...(byAmount.get(row.amount_cents) ?? []), row]);
      }
      const hasCounterpart = (row: SideRow) =>
        (byAmount.get(-row.amount_cents) ?? []).some(
          (other) =>
            other.account_id !== row.account_id &&
            Math.abs(daysBetween(other.occurred_on, row.occurred_on)) <= transferWindowDays,
        );
      const moveOf = (row: SideRow): KnownMove | 'own' | null => {
        const move = knownMove(row.description);
        if (move) {
          return move;
        }
        return ownTransferDirection(row.description, ownNames) && !hasCounterpart(row)
          ? 'own'
          : null;
      };
      return rows.flatMap((row) => {
        const move = skipped.has(row.id) ? null : moveOf(row);
        return move
          ? [
              {
                transactionId: row.id,
                accountId: row.account_id,
                occurredOn: row.occurred_on,
                amountCents: row.amount_cents,
                description: row.description,
                move,
              },
            ]
          : [];
      });
    },

    async applyMoves(
      transactionIds: string[],
      names: NewAccountNames,
      ownNames: readonly string[] = [],
    ): Promise<AppliedMoves> {
      const wanted = new Set(transactionIds);
      const moves = (await repository.knownMoves(ownNames)).filter((row) =>
        wanted.has(row.transactionId),
      );
      const accounts = await driver.select<{ id: string; kind: string; include_in_total: number }>(
        `SELECT id, kind, include_in_total FROM accounts
         WHERE deleted_at IS NULL AND archived_at IS NULL
         ORDER BY created_at`,
      );
      const applied: AppliedMoves = { accountIds: [], counterparts: [], excludedIds: [] };
      const statements: Statement[] = [];
      const created = new Map<string, string>();
      const accountOfKind = (
        kind: 'savings' | 'credit_card' | 'other',
        besides: string,
      ): string => {
        const existing = accounts.find(
          (account) =>
            account.id !== besides &&
            (kind === 'other'
              ? account.kind === 'checking' && account.include_in_total === 0
              : account.kind === kind),
        );
        if (existing) {
          return existing.id;
        }
        const made = created.get(kind);
        if (made) {
          return made;
        }
        const id = context.newId();
        created.set(kind, id);
        applied.accountIds.push(id);
        statements.push(
          ...insertRow(
            'accounts',
            {
              id,
              name:
                kind === 'savings'
                  ? names.savings
                  : kind === 'credit_card'
                    ? names.creditCard
                    : (names.otherOwn ?? defaultOtherOwnName),
              kind: kind === 'other' ? 'checking' : kind,
              currency: 'BRL',
              color: null,
              icon: null,
              include_in_total: kind === 'other' ? 0 : 1,
            },
            context,
          ),
        );
        return id;
      };
      for (const row of moves) {
        if (row.move === 'loan') {
          applied.excludedIds.push(row.transactionId);
          statements.push(
            ...updateRow('transactions', row.transactionId, { excluded: 1 }, context),
          );
          continue;
        }
        const target = accountOfKind(
          row.move === 'own' ? 'other' : row.move === 'savings' ? 'savings' : 'credit_card',
          row.accountId,
        );
        const counterpartId = context.newId();
        const pairId = context.newId();
        applied.counterparts.push({ transactionId: row.transactionId, counterpartId });
        statements.push(
          ...insertRow(
            'transactions',
            {
              id: counterpartId,
              account_id: target,
              category_id: null,
              occurred_on: row.occurredOn,
              amount_cents: -row.amountCents,
              description: row.description,
              merchant_key: merchantKey(row.description) || null,
              source: 'manual',
              transfer_pair_id: pairId,
            },
            context,
          ),
          ...updateRow(
            'transactions',
            row.transactionId,
            { transfer_pair_id: pairId, category_id: null },
            context,
          ),
        );
      }
      if (statements.length > 0) {
        await write(statements);
      }
      return applied;
    },

    async undoMoves(applied: AppliedMoves): Promise<void> {
      const statements: Statement[] = [
        ...applied.counterparts.flatMap(({ transactionId, counterpartId }) => [
          ...updateRow('transactions', transactionId, { transfer_pair_id: null }, context),
          ...softDeleteRow('transactions', counterpartId, context),
        ]),
        ...applied.excludedIds.flatMap((id) =>
          updateRow('transactions', id, { excluded: 0 }, context),
        ),
        ...applied.accountIds.flatMap((id) => softDeleteRow('accounts', id, context)),
      ];
      if (statements.length > 0) {
        await write(statements);
      }
    },

    async dismissMoves(transactionIds: string[]): Promise<void> {
      const dismissed = (await settings.get<string[]>(dismissedMovesKey)) ?? [];
      await settings.set(dismissedMovesKey, [...dismissed, ...transactionIds]);
    },

    async dismissBill(transactionId: string): Promise<void> {
      const dismissed = (await settings.get<string[]>(dismissedBillsKey)) ?? [];
      await settings.set(dismissedBillsKey, [...dismissed, transactionId]);
    },
  };
  return repository;
}
