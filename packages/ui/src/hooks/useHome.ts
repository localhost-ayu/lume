import {
  addDays,
  addMonths,
  daysBetween,
  freeUntilPayday,
  isInView,
  viewTotal,
  balanceDaily,
  biggestExpenses,
  categoryReason,
  changeRatio,
  elapsedDays,
  expectedEntries,
  isInRange,
  merchantKey,
  notableMoves,
  projectMonth,
  recurrenceMonth,
  reviewMinutes,
  sameDayDifference,
  shiftFinancialMonth,
  stillToPay,
  suggestForRow,
  toIsoDate,
  type CategoryReason,
  type DateRange,
  type ExpectedEntry,
  type RecurrenceCandidate,
  type RowSuggestion,
} from '@lume/core';
import type { ImportBatch, Recurrence, Transaction } from '@lume/db';
import { useMemo } from 'react';
import {
  useAccountBalances,
  useAccounts,
  useMonthSummary,
  useRecurrences,
  useMonthStart,
} from './data';
import { useCardBills, useCardStatements } from './useCardStatements';
import { useInbox } from './useInbox';
import { usePendingMonthClose } from './useMonthClose';
import { useSettings } from './settings';
import { useLiveQuery } from './store';

const recentLimit = 5;
const upcomingLimit = 4;
const inboxPreviewLimit = 4;

export type HomeInboxItem =
  | { kind: 'batch'; batch: ImportBatch }
  | { kind: 'uncategorized'; count: number; suggested: number }
  | { kind: 'overdue'; recurrence: Recurrence }
  | { kind: 'candidate'; candidate: RecurrenceCandidate }
  | { kind: 'transfers'; count: number }
  | { kind: 'bills'; count: number }
  | { kind: 'alerts'; count: number }
  | { kind: 'monthClose'; range: DateRange };

export type RecentMove = {
  transaction: Transaction;
  reason: CategoryReason | null;
  suggestion: RowSuggestion | null;
};

export type CategoryChange = {
  categoryId: string | null;
  totalCents: number;
  previousCents: number;
  ratio: number | null;
};

export function useCategoryReasons(transactions: readonly Transaction[]): RecentMove[] {
  const context = useLiveQuery('home:reasons', async (s) => {
    const [rules, memory, categories, heuristics] = await Promise.all([
      s.rules.list(),
      s.rules.memory(),
      s.categories.list(),
      s.rules.heuristics(),
    ]);
    return { rules, memory, categories, heuristics };
  });
  return useMemo(() => {
    const data = context.data;
    const kinds = new Map(data?.categories.map((category) => [category.id, category.kind]));
    const keys = new Map(
      data?.categories.flatMap((category) => (category.key ? [[category.key, category.id]] : [])),
    );
    return transactions.map((transaction) => {
      const suggestion = data
        ? suggestForRow(
            {
              description: transaction.description,
              merchantKey: transaction.merchantKey ?? merchantKey(transaction.description),
              amountCents: transaction.amountCents,
            },
            {
              rules: data.rules,
              memory: data.memory,
              heuristics: data.heuristics,
              categoryKind: (id) => kinds.get(id),
              categoryIdByKey: (key) => keys.get(key),
            },
          )
        : null;
      return {
        transaction,
        suggestion,
        reason: categoryReason(transaction.categoryId, transaction.source, suggestion),
      };
    });
  }, [context.data, transactions]);
}

export function useHome(range: DateRange, today: string = toIsoDate(new Date())) {
  const monthStart = useMonthStart();
  const previousRange = useMemo(
    () => shiftFinancialMonth(range, -1, monthStart),
    [range, monthStart],
  );
  const current = useMonthSummary(range);
  const previous = useMonthSummary(previousRange);
  const { data: recurrences = [] } = useRecurrences();
  const inbox = useInbox(today);
  const pendingMonth = usePendingMonthClose(today);

  const isCurrent = isInRange(today, range);
  const dayCount = elapsedDays(range, today);
  const totalDays = current.summary.daily.length;
  const active = useMemo(
    () => recurrences.filter((recurrence) => recurrence.status === 'active'),
    [recurrences],
  );

  const { settings } = useSettings();
  const view = settings.homeBalance;
  const { data: accounts = [] } = useAccounts();
  const viewAccounts = useMemo(
    () => accounts.filter((account) => isInView(account, view)),
    [accounts, view],
  );
  const availableIds = useMemo(
    () => new Set(viewAccounts.map((account) => account.id)),
    [viewAccounts],
  );
  const balanceDay = isCurrent || range.start > today ? today : addDays(range.end, -1);
  const { data: balancesNow } = useAccountBalances(balanceDay);
  const { data: balancesBefore } = useAccountBalances(addDays(range.start, -1));
  const available = balancesNow ? viewTotal(accounts, balancesNow, view) : 0;
  const startCents = balancesBefore ? viewTotal(accounts, balancesBefore, view) : 0;
  const bills = useCardBills(today);
  const statements = useCardStatements(today);
  const hasSavings = accounts.some((account) => isInView(account, 'saved'));
  const hasAccounts = accounts.some((account) => isInView(account, 'account'));
  const parts =
    balancesNow && hasSavings && hasAccounts
      ? {
          accountCents: viewTotal(accounts, balancesNow, 'account'),
          savedCents: viewTotal(accounts, balancesNow, 'saved'),
        }
      : null;
  const { data: sources } = useLiveQuery(`home:sources:${balanceDay}`, async (store) => {
    const [states, checks] = await Promise.all([
      store.balanceChecks.states(balanceDay),
      store.balanceChecks.list(),
    ]);
    const latest = new Map<string, string>();
    for (const check of checks) {
      if (check.checkedOn <= balanceDay) {
        latest.set(check.accountId, check.checkedOn);
      }
    }
    return { states, latest };
  });
  const balanceSource = useMemo(() => {
    if (!sources) {
      return null;
    }
    const partial = viewAccounts.filter((account) => !sources.states.get(account.id)?.anchored);
    const checkedOn =
      viewAccounts
        .map((account) => sources.latest.get(account.id))
        .filter((date): date is string => date !== undefined)
        .sort()[0] ?? null;
    return { partial, checkedOn };
  }, [sources, viewAccounts]);
  const openBills = useMemo(
    () =>
      accounts.flatMap((account) => {
        const statement = statements.get(account.id);
        return statement && statement.totalCents > 0
          ? [{ accountId: account.id, name: account.name, ...statement }]
          : [];
      }),
    [accounts, statements],
  );
  const { data: activity } = useLiveQuery(`home:recurrences:${range.start}`, (store) =>
    store.recurrences.activity(range.start, range.start),
  );
  const free = useMemo(() => {
    if (view === 'saved' || !isCurrent || !activity) {
      return null;
    }
    const waiting = recurrenceMonth(active, activity.payments, activity.loose, [range], today)
      .filter((entry) => entry.state !== 'changed' && availableIds.has(entry.recurrence.accountId))
      .map((entry) => entry.recurrence);
    const toPay = stillToPay(waiting, today, range.end);
    if (bills.length + openBills.length + toPay.length === 0) {
      return null;
    }
    const cents = freeUntilPayday(available, bills, toPay);
    return {
      cents,
      toPay,
      until: addDays(range.end, -1),
      perDayCents: Math.floor(cents / daysBetween(today, range.end)),
    };
  }, [active, activity, available, availableIds, bills, isCurrent, openBills, range, today, view]);

  const daily = useMemo(
    () => balanceDaily(startCents, current.transactions, range, availableIds),
    [availableIds, current.transactions, range, startCents],
  );

  const projection = useMemo(() => {
    if (!isCurrent) {
      return null;
    }
    const expected = [
      ...expectedEntries(
        active.filter((recurrence) => availableIds.has(recurrence.accountId)),
        today,
        range.end,
      ),
      ...bills
        .filter((bill) => bill.dueOn && bill.dueOn > today && bill.dueOn < range.end)
        .map((bill) => ({ date: bill.dueOn ?? today, amountCents: -bill.owedCents, source: bill })),
    ];
    return projectMonth(daily, today, expected);
  }, [active, availableIds, bills, daily, isCurrent, range.end, today]);

  const upcoming: ExpectedEntry<Recurrence>[] = useMemo(() => {
    if (!isCurrent && range.start < today) {
      return [];
    }
    const after = isCurrent ? today : addDays(range.start, -1);
    return expectedEntries(active, after, addMonths(range.end, 1)).slice(0, upcomingLimit);
  }, [active, isCurrent, range.end, range.start, today]);

  const nextInMonth = upcoming.find((entry) => entry.date < range.end) ?? null;

  const sameDay =
    previous.summary.transactionCount > 0 && dayCount > 0
      ? sameDayDifference(current.summary.daily, previous.summary.daily, dayCount)
      : null;

  const notable = useMemo(
    () =>
      notableMoves(
        current.transactions.filter((transaction) => availableIds.has(transaction.accountId)),
        isCurrent ? today : range.end,
      ),
    [availableIds, current.transactions, isCurrent, range.end, today],
  );

  const categoryChanges: CategoryChange[] = useMemo(() => {
    const before = new Map(
      previous.summary.expensesByCategory.map((total) => [total.categoryId, total.totalCents]),
    );
    return current.summary.expensesByCategory.map((total) => ({
      categoryId: total.categoryId,
      totalCents: total.totalCents,
      previousCents: before.get(total.categoryId) ?? 0,
      ratio:
        previous.summary.transactionCount > 0
          ? changeRatio(total.totalCents, before.get(total.categoryId) ?? 0)
          : null,
    }));
  }, [current.summary.expensesByCategory, previous.summary]);

  const biggest = useMemo(() => biggestExpenses(current.transactions), [current.transactions]);

  const recentTransactions = useMemo(
    () => current.transactions.slice(0, recentLimit),
    [current.transactions],
  );
  const recent = useCategoryReasons(recentTransactions);

  const inboxItems: HomeInboxItem[] = useMemo(() => {
    const items: HomeInboxItem[] = [
      ...inbox.batches.map((batch) => ({ kind: 'batch' as const, batch })),
    ];
    if (inbox.uncategorized.length > 0) {
      items.push({
        kind: 'uncategorized',
        count: inbox.uncategorized.length,
        suggested: inbox.uncategorized.filter((item) => item.suggestion).length,
      });
    }
    items.push(...inbox.overdue.map((recurrence) => ({ kind: 'overdue' as const, recurrence })));
    items.push(...inbox.candidates.map((candidate) => ({ kind: 'candidate' as const, candidate })));
    if (inbox.transfers.length > 0) {
      items.push({ kind: 'transfers', count: inbox.transfers.length });
    }
    if (inbox.bills.length > 0) {
      items.push({ kind: 'bills', count: inbox.bills.length });
    }
    if (inbox.alerts.length > 0) {
      items.push({ kind: 'alerts', count: inbox.alerts.length });
    }
    if (pendingMonth) {
      items.push({ kind: 'monthClose', range: pendingMonth });
    }
    return items;
  }, [inbox, pendingMonth]);

  const proposal = [...inbox.proposals].sort((a, b) => b.corrections - a.corrections)[0] ?? null;
  const inboxCount = inbox.count + (pendingMonth ? 1 : 0);

  return {
    today,
    isCurrent,
    dayCount,
    totalDays,
    previousRange,
    summary: current.summary,
    available,
    view,
    parts,
    balanceSource,
    free,
    openBills,
    startCents,
    daily,
    bills,
    transactions: current.transactions,
    loading: current.loading,
    error: current.error,
    projection,
    nextInMonth,
    upcoming,
    sameDay,
    notable,
    categoryChanges,
    biggest,
    recent,
    inbox: {
      count: inboxCount,
      minutes: reviewMinutes(inboxCount),
      items: inboxItems.slice(0, inboxPreviewLimit),
      proposal,
      acceptProposal: inbox.acceptProposal,
      dismissProposal: inbox.dismissProposal,
    },
  };
}
