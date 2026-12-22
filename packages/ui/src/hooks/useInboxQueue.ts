import {
  addDays,
  formatMoney,
  friendlyDescription,
  merchantKey,
  reviewMinutes,
  type DateRange,
} from '@lume/core';
import type { Recurrence, Transaction } from '@lume/db';
import { useMemo } from 'react';
import { useAccountLookup, useCategoryLookup, useTransactions, type CategoryView } from './data';
import { useInbox } from './useInbox';
import { usePendingMonthClose } from './useMonthClose';
import type { Undo } from './useRecurrenceMonth';
import { useSettings } from './settings';
import { useStore } from './store';

export const inboxGroups = [
  'imports',
  'uncategorized',
  'recurrences',
  'transfers',
  'suggestions',
  'alerts',
] as const;

export type InboxGroupId = (typeof inboxGroups)[number];

export type InboxAction = {
  label: string;
  tone: 'primary' | 'chip' | 'ghost';
  color?: string;
  done?: string;
  run: () => Promise<Undo | null>;
};

export type InboxEntry = {
  id: string;
  group: InboxGroupId;
  title: string;
  amountCents: number | null;
  approximate?: boolean;
  amountText?: string;
  sub: string;
  actions: InboxAction[];
  pick?: { categories: CategoryView[]; run: (categoryId: string) => Promise<Undo | null> };
};

type Options = {
  formatDate: (isoDate: string) => string;
  formatMonth: (isoDate: string) => string;
  onReview: (batchId: string) => void;
  onCloseMonth: (range: DateRange) => void;
  onImport: () => void;
  onBalances: (accountIds: string[]) => void;
  onOpenTransaction: (id: string) => void;
};

const chipCategories = 2;
const billTargets = 3;

function opened(open: () => void) {
  return async () => {
    open();
    return null;
  };
}

export function useInboxQueue({
  formatDate,
  formatMonth,
  onReview,
  onCloseMonth,
  onImport,
  onBalances,
  onOpenTransaction,
}: Options) {
  const { t, settings } = useSettings();
  const store = useStore();
  const inbox = useInbox();
  const pendingMonth = usePendingMonthClose();
  const accounts = useAccountLookup();
  const { categories, byId } = useCategoryLookup();
  const { data: transactions = [] } = useTransactions();

  const usage = useMemo(() => {
    const counts = new Map<string, number>();
    for (const transaction of transactions) {
      if (transaction.categoryId) {
        counts.set(transaction.categoryId, (counts.get(transaction.categoryId) ?? 0) + 1);
      }
    }
    return counts;
  }, [transactions]);

  const entries = useMemo(() => {
    const accountName = (id: string) => accounts.get(id)?.name ?? '';
    const list: InboxEntry[] = [];

    const categorize = (transaction: Transaction) => async (categoryId: string) => {
      const key = transaction.merchantKey ?? merchantKey(transaction.description);
      await inbox.categorize(transaction, categoryId);
      return async () => {
        await store.transactions.update(transaction.id, { categoryId: null });
        await store.rules.forget(key, categoryId);
      };
    };

    const restoring = (recurrence: Recurrence, change: () => Promise<void>) => async () => {
      await change();
      return () => store.recurrences.restore(recurrence);
    };

    for (const batch of inbox.batches) {
      list.push({
        id: `batch:${batch.id}`,
        group: 'imports',
        title: batch.fileName,
        amountCents: null,
        amountText: t('inbox.rows', { count: batch.rowCount }),
        sub: t('inbox.batchMeta', {
          account: accountName(batch.accountId),
          date: formatDate(batch.createdAt.slice(0, 10)),
        }),
        actions: [
          { label: t('inbox.reviewNow'), tone: 'primary', run: opened(() => onReview(batch.id)) },
          {
            label: t('inbox.discard'),
            tone: 'ghost',
            done: t('inbox.done.discarded'),
            run: async () => {
              await inbox.discardBatch(batch.id);
              return null;
            },
          },
        ],
      });
    }

    for (const { transaction, suggestion } of inbox.uncategorized) {
      const kind = transaction.amountCents < 0 ? 'expense' : 'income';
      const choices = categories.filter((category) => category.kind === kind);
      const suggested = suggestion ? byId.get(suggestion.categoryId) : undefined;
      const popular = choices
        .filter((category) => category.id !== suggested?.id)
        .sort((a, b) => (usage.get(b.id) ?? 0) - (usage.get(a.id) ?? 0))
        .slice(0, suggested ? chipCategories : chipCategories + 1);
      const run = categorize(transaction);
      list.push({
        id: `tx:${transaction.id}`,
        group: 'uncategorized',
        title: transaction.description,
        amountCents: transaction.amountCents,
        sub: `${formatDate(transaction.occurredOn)} · ${accountName(transaction.accountId)}`,
        actions: [...(suggested ? [suggested] : []), ...popular].map((category) => ({
          label: category.name,
          tone: 'chip' as const,
          color: category.color,
          done: t('inbox.done.categorized', {
            description: transaction.description,
            category: category.name,
          }),
          run: () => run(category.id),
        })),
        pick: { categories: choices, run },
      });
    }

    for (const recurrence of inbox.overdue) {
      list.push({
        id: `overdue:${recurrence.id}`,
        group: 'recurrences',
        title: recurrence.description,
        amountCents: recurrence.expectedAmountCents,
        approximate: true,
        sub: t('inbox.overdueMeta', { date: formatDate(recurrence.nextExpectedOn) }),
        actions: [
          {
            label: t('inbox.paidElsewhere'),
            tone: 'ghost',
            done: t('inbox.done.skipped', { name: recurrence.description }),
            run: restoring(recurrence, () => inbox.skipRecurrence(recurrence.id)),
          },
          {
            label: t('inbox.stopWaiting'),
            tone: 'ghost',
            done: t('inbox.done.ended', { name: recurrence.description }),
            run: restoring(recurrence, () => inbox.endRecurrence(recurrence.id)),
          },
        ],
      });
    }

    for (const pair of inbox.transfers) {
      list.push({
        id: `transfer:${pair.outgoingId}|${pair.incomingId}`,
        group: 'transfers',
        title: `${pair.outgoing.description} · ${pair.incoming.description}`,
        amountCents: pair.amountCents,
        sub: t(pair.feeCents > 0 ? 'inbox.transferFeeMeta' : 'inbox.transferMeta', {
          from: accountName(pair.outgoing.accountId),
          to: accountName(pair.incoming.accountId),
          date: formatDate(pair.outgoing.occurredOn),
          fee: formatMoney(pair.feeCents, { locale: settings.locale }),
        }),
        actions: [
          {
            label: t('inbox.pair'),
            tone: 'primary',
            done: t('inbox.paired'),
            run: async () => {
              const result = await inbox.pairTransfer(pair, t('transfers.feeDescription'));
              return () => store.transfers.undoPair(result);
            },
          },
          {
            label: t('inbox.notTransfer'),
            tone: 'ghost',
            done: t('inbox.done.dismissed'),
            run: async () => {
              await inbox.dismissTransfer(pair);
              return () => store.transfers.undismiss(pair);
            },
          },
        ],
      });
    }

    for (const bill of inbox.bills) {
      const toCard = bill.amountCents < 0;
      list.push({
        id: `bill:${bill.transactionId}`,
        group: 'transfers',
        title: toCard ? bill.description : t('inbox.billReceived'),
        amountCents: bill.amountCents,
        sub: t('inbox.billMeta', {
          account: accountName(bill.accountId),
          date: formatDate(bill.occurredOn),
        }),
        actions: [
          ...bill.targetAccountIds.slice(0, billTargets - 1).map((accountId) => ({
            label: t(toCard ? 'inbox.payCard' : 'inbox.paidFrom', {
              account: accountName(accountId),
            }),
            tone: 'chip' as const,
            done: t('inbox.billPaired'),
            run: async () => {
              const match = bill.matches[accountId];
              if (match) {
                const result = await store.transfers.pair(
                  toCard ? bill.transactionId : match,
                  toCard ? match : bill.transactionId,
                );
                return () => store.transfers.undoPair(result);
              }
              const counterpartId = await inbox.payBill(bill.transactionId, accountId);
              return () => inbox.undoBill(bill.transactionId, counterpartId);
            },
          })),
          {
            label: t('inbox.notBill'),
            tone: 'ghost',
            done: t('inbox.done.dismissed'),
            run: async () => {
              await inbox.dismissBill(bill.transactionId);
              return null;
            },
          },
        ],
      });
    }

    if (inbox.moves.length > 0) {
      const ids = inbox.moves.map((row) => row.transactionId);
      const kinds = new Set(inbox.moves.map((row) => row.move));
      list.push({
        id: 'moves',
        group: 'transfers',
        title:
          inbox.moves.length === 1
            ? t('inbox.movesOne')
            : t('inbox.moves', { count: inbox.moves.length }),
        amountCents: null,
        sub: [...kinds].map((kind) => t(`inbox.moves.${kind}`)).join(' · '),
        actions: [
          {
            label: t('inbox.moves.apply'),
            tone: 'primary',
            done:
              ids.length === 1
                ? t('inbox.moves.appliedOne')
                : t('inbox.moves.applied', { count: ids.length }),
            run: async () => {
              const applied = await store.transfers.applyMoves(
                ids,
                {
                  savings: t('account.savingsName'),
                  creditCard: t('account.kind.credit_card'),
                  otherOwn: t('account.otherOwnName'),
                  checking: t('account.kind.checking'),
                },
                inbox.ownNames,
              );
              return () => store.transfers.undoMoves(applied);
            },
          },
          {
            label: t('inbox.moves.no'),
            tone: 'ghost',
            done: t('inbox.done.dismissed'),
            run: async () => {
              await store.transfers.dismissMoves(ids);
              return null;
            },
          },
        ],
      });
    }

    for (const same of inbox.samePurchases) {
      list.push({
        id: `same:${same.rowId}`,
        group: 'suggestions',
        title: same.description,
        amountCents: same.amountCents,
        sub: t('inbox.samePurchase', {
          account: accountName(same.accountId),
          date: formatDate(same.occurredOn),
          description: same.planned.description,
          amount: formatMoney(Math.abs(same.planned.amountCents), { locale: settings.locale }),
          plannedDate: formatDate(same.planned.occurredOn),
        }),
        actions: [
          {
            label: t('inbox.samePurchase.join'),
            tone: 'primary',
            done: t('inbox.samePurchase.joined'),
            run: async () => {
              const joined = await store.imports.joinPurchase(same.rowId);
              return joined ? () => store.imports.undoJoinPurchase(joined) : null;
            },
          },
          {
            label: t('inbox.samePurchase.apart'),
            tone: 'ghost',
            done: t('inbox.done.dismissed'),
            run: async () => {
              await store.imports.keepPurchasesApart(same.rowId);
              return () => store.imports.keepPurchasesApart(same.rowId, false);
            },
          },
        ],
      });
    }

    for (const { account, bank, check } of inbox.mismatches) {
      const money = (cents: number) => formatMoney(cents, { locale: settings.locale });
      const cause = check.causes[0];
      list.push({
        id: `mismatch:${account.id}`,
        group: 'suggestions',
        title: t('inbox.mismatch', { account: account.name }),
        amountCents: check.differenceCents,
        sub:
          cause?.kind === 'missing-period'
            ? t('accounts.check.missing', {
                start: formatDate(cause.range.start),
                end: formatDate(addDays(cause.range.end, -1)),
              })
            : t('accounts.check.differs', {
                bank: money(bank.cents),
                lume: money(bank.cents - check.differenceCents),
                date: formatDate(bank.on),
              }),
        actions:
          cause && cause.kind !== 'missing-period'
            ? [
                {
                  label: t('accounts.check.useBank', {
                    amount: money(bank.cents),
                    date: formatDate(bank.on),
                  }),
                  tone: 'primary',
                  done: t('accounts.check.bankSet', {
                    amount: money(bank.cents),
                    date: formatDate(bank.on),
                  }),
                  run: async () => {
                    const recorded = await store.balanceChecks.record({
                      accountId: account.id,
                      checkedOn: bank.on,
                      amountCents: bank.cents,
                      source: 'statement',
                    });
                    return () => store.balanceChecks.remove(recorded.id);
                  },
                },
              ]
            : [{ label: t('inbox.importNow'), tone: 'primary', run: opened(onImport) }],
      });
    }

    const money = (cents: number) => formatMoney(cents, { locale: settings.locale });
    for (const reminder of inbox.reminders.stale) {
      const { account, latest } = reminder;
      if (!latest) {
        continue;
      }
      list.push({
        id: `recheck:${account.id}`,
        group: 'suggestions',
        title: t('inbox.recheck', { account: account.name }),
        amountCents: reminder.lumeCents,
        sub: t('inbox.recheckMeta', {
          date: formatDate(latest.checkedOn),
          amount: money(latest.amountCents),
          count: reminder.transactionsSince,
          lume: money(reminder.lumeCents),
        }),
        actions: [
          {
            label: t('inbox.recheckMatches'),
            tone: 'primary',
            done: t('inbox.recheckConfirmed'),
            run: () =>
              inbox.reminders.save(
                [{ accountId: account.id, cents: reminder.lumeCents }],
                'confirmed',
              ),
          },
          {
            label: t('inbox.recheckOther'),
            tone: 'chip',
            run: opened(() => onBalances([account.id])),
          },
          {
            label: t('inbox.notNow'),
            tone: 'ghost',
            done: t('inbox.done.dismissed'),
            run: async () => {
              await inbox.reminders.snooze([account.id]);
              return null;
            },
          },
        ],
      });
    }

    const unchecked = inbox.reminders.unchecked.map((reminder) => reminder.accountId);
    if (unchecked.length > 0) {
      list.push({
        id: 'balances:unchecked',
        group: 'suggestions',
        title:
          unchecked.length === 1
            ? t('inbox.uncheckedOne', { account: inbox.reminders.unchecked[0]?.account.name ?? '' })
            : t('inbox.unchecked', { count: unchecked.length }),
        amountCents: null,
        sub: t('inbox.uncheckedMeta'),
        actions: [
          {
            label: t('inbox.uncheckedOpen'),
            tone: 'primary',
            run: opened(() => onBalances(unchecked)),
          },
          {
            label: t('inbox.notNow'),
            tone: 'ghost',
            done: t('inbox.done.dismissed'),
            run: async () => {
              await inbox.reminders.snooze(unchecked);
              return null;
            },
          },
        ],
      });
    }

    if (pendingMonth) {
      list.push({
        id: `close:${pendingMonth.start}`,
        group: 'suggestions',
        title: t('inbox.monthClose', { month: formatMonth(pendingMonth.start) }),
        amountCents: null,
        sub: t('inbox.monthCloseMeta'),
        actions: [
          {
            label: t('inbox.monthCloseOpen'),
            tone: 'primary',
            run: opened(() => onCloseMonth(pendingMonth)),
          },
        ],
      });
    }

    for (const proposal of inbox.proposals) {
      const category = byId.get(proposal.categoryId)?.name ?? '';
      list.push({
        id: `proposal:${proposal.merchantKey}|${proposal.categoryId}`,
        group: 'suggestions',
        title: t('inbox.proposal', {
          category,
          merchant: friendlyDescription(proposal.merchantKey),
        }),
        amountCents: null,
        sub: t('inbox.proposalBody', { count: proposal.corrections }),
        actions: [
          {
            label: t('inbox.createRule'),
            tone: 'primary',
            done: t('inbox.ruleCreated'),
            run: async () => {
              const ruleId = await inbox.acceptProposal(proposal);
              return () => store.rules.remove(ruleId);
            },
          },
          {
            label: t('inbox.notNow'),
            tone: 'ghost',
            done: t('inbox.done.dismissed'),
            run: async () => {
              await inbox.dismissProposal(proposal);
              return null;
            },
          },
        ],
      });
    }

    for (const candidate of inbox.candidates) {
      const meta = {
        cadence: t(`cadence.${candidate.cadence}`),
        count: candidate.transactionIds.length,
        date: formatDate(candidate.nextExpectedOn),
      };
      list.push({
        id: `candidate:${candidate.key}`,
        group: 'suggestions',
        title: t(candidate.subscription ? 'inbox.looksSubscription' : 'inbox.looksRecurring', {
          name: candidate.description,
        }),
        amountCents: candidate.expectedAmountCents,
        sub:
          candidate.subscription && candidate.transactionIds.length === 1
            ? t('inbox.subscriptionMeta', meta)
            : t('inbox.recurrenceMeta', meta),
        actions: [
          {
            label: t('inbox.track'),
            tone: 'primary',
            done: t('inbox.tracked'),
            run: async () => {
              await inbox.trackRecurrence(candidate);
              return null;
            },
          },
          {
            label: t('inbox.notIt'),
            tone: 'ghost',
            done: t('inbox.done.dismissed'),
            run: async () => {
              await inbox.dismissRecurrence(candidate);
              return null;
            },
          },
        ],
      });
    }

    for (const alert of inbox.alerts) {
      list.push({
        id: `alert:${alert.id}`,
        group: 'alerts',
        title: t(`inbox.alert.${alert.kind}`, { name: alert.description, count: alert.count }),
        amountCents: alert.amountCents,
        sub: t(`inbox.alert.${alert.kind}Meta`, {
          date: formatDate(alert.occurredOn),
          usual: money(Math.abs(alert.usualCents)),
          amount: money(Math.abs(alert.amountCents)),
          count: alert.count,
        }),
        actions: [
          {
            label: t('inbox.alert.open'),
            tone: 'primary',
            run: opened(() => onOpenTransaction(alert.transactionId)),
          },
          {
            label: t('inbox.alert.fine'),
            tone: 'ghost',
            done: t('inbox.done.alert'),
            run: async () => {
              await store.alerts.dismiss(alert.id);
              return () => store.alerts.undismiss(alert.id);
            },
          },
        ],
      });
    }

    return list;
  }, [
    accounts,
    byId,
    categories,
    formatDate,
    formatMonth,
    inbox,
    onCloseMonth,
    onBalances,
    onImport,
    onOpenTransaction,
    onReview,
    pendingMonth,
    settings.locale,
    store,
    t,
    usage,
  ]);

  const batchRows = inbox.batches.reduce((total, batch) => total + batch.rowCount, 0);

  return {
    loading: inbox.loading,
    error: inbox.error,
    entries,
    groups: inboxGroups
      .map((id) => ({ id, entries: entries.filter((entry) => entry.group === id) }))
      .filter((group) => group.entries.length > 0),
    minutes: reviewMinutes(entries.length - inbox.batches.length + batchRows),
  };
}
