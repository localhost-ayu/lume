import {
  buildPlan,
  buildReport,
  changePlan,
  comingRecurrences,
  countsInTotals,
  financialMonth,
  guessedIncome,
  isInRange,
  planFor,
  shiftFinancialMonth,
  spanOf,
  suggestedAmount,
  summarizeMonth,
  toIsoDate,
  type Cents,
  type ComingEntry,
  type DateRange,
  type PlanChange,
  type PlanMonths,
  type PlanRow,
} from '@lume/core';
import type { LumeStore } from '@lume/db';
import { useMemo } from 'react';
import {
  useCategoryLookup,
  useMonthStart,
  useRecurrences,
  useTransactions,
  type CategoryView,
} from './data';
import { useLiveQuery, useStore } from './store';
import { useOpenInstallments } from './useInstallments';

const planKey = 'plan.months';
const averageMonths = 3;

export type PlanEnvelope = PlanRow & { category: CategoryView; suggestedCents: Cents };

function totalsOf(entries: readonly { categoryId: string | null; cents: Cents }[]) {
  const totals = new Map<string | null, Cents>();
  for (const { categoryId, cents } of entries) {
    totals.set(categoryId, (totals.get(categoryId) ?? 0) + cents);
  }
  return totals;
}

export function planEditor(settings: Pick<LumeStore['settings'], 'get' | 'set'>) {
  let last: Promise<unknown> = Promise.resolve();
  // shortcut: one record holds every month, so two devices editing at once keep the last; split per month if that hurts.
  function edit<T>(change: (months: PlanMonths) => { months: PlanMonths; result: T }): Promise<T> {
    const done = last.then(async () => {
      const { months, result } = change((await settings.get<PlanMonths>(planKey)) ?? {});
      await settings.set(planKey, months);
      return result;
    });
    last = done.catch(() => undefined);
    return done;
  }
  return (start: string, change: PlanChange): Promise<() => Promise<void>> =>
    edit((months) => {
      const { months: changed, undo } = changePlan(months, start, change);
      return {
        months: changed,
        result: () => edit((latest) => ({ months: undo(latest), result: undefined })),
      };
    });
}

export function useMonthPlan(range: DateRange, today: string = toIsoDate(new Date())) {
  const store = useStore();
  const monthStart = useMonthStart();
  const { byId } = useCategoryLookup();
  const { data: recurrences = [] } = useRecurrences();
  const purchases = useOpenInstallments(today);
  const saved = useLiveQuery(`settings:${planKey}`, (s) => s.settings.get<PlanMonths>(planKey));

  const pastRanges = useMemo(() => {
    const current = financialMonth(today, monthStart);
    const before = range.start < current.start ? range : current;
    return Array.from({ length: averageMonths }, (_, index) =>
      shiftFinancialMonth(before, index - averageMonths, monthStart),
    );
  }, [monthStart, range, today]);
  const month = useTransactions(range);
  const past = useTransactions(spanOf(pastRanges) ?? range);

  const plan = useMemo(() => planFor(saved.data ?? {}, range.start), [range.start, saved.data]);

  const view = useMemo(() => {
    const known = (id: string | null) => (id !== null && byId.has(id) ? id : null);
    const transactions = (month.data ?? []).filter(countsInTotals);
    const done = summarizeMonth(
      transactions.filter((transaction) => transaction.occurredOn <= today),
      range,
    );
    const entries: ComingEntry[] = [
      ...comingRecurrences(
        recurrences.filter((recurrence) => recurrence.status === 'active'),
        range,
        today,
      ),
      ...transactions
        .filter((transaction) => transaction.occurredOn > today)
        .flatMap((transaction) =>
          (transaction.splits.length > 0 ? transaction.splits : [transaction]).map((part) => ({
            on: transaction.occurredOn,
            amountCents: part.amountCents,
            categoryId: part.categoryId,
            description: transaction.description,
          })),
        ),
      ...purchases.flatMap((purchase) =>
        purchase.upcoming
          .filter((on) => isInRange(on, range))
          .map((on) => ({
            on,
            amountCents: -purchase.installmentCents,
            categoryId: purchase.categoryId ?? null,
            description: purchase.description,
          })),
      ),
    ].sort((a, b) => a.on.localeCompare(b.on));

    const report = buildReport(past.data ?? [], pastRanges, today);
    const activeMonths = Math.max(
      1,
      report.months.filter((item) => item.expenseCents + item.incomeCents > 0).length,
    );
    const expectedIncomeCents =
      done.incomeCents + entries.reduce((sum, entry) => sum + Math.max(0, entry.amountCents), 0);
    const usualIncomeCents = Math.round(report.incomeCents / activeMonths);
    const incomeCents =
      plan.incomeCents ?? guessedIncome(expectedIncomeCents, usualIncomeCents, range.end <= today);

    const result = buildPlan({
      amounts: Object.fromEntries(
        Object.entries(plan.amounts).filter(([categoryId]) => byId.has(categoryId)),
      ),
      spent: totalsOf(
        done.expensesByCategory.map((total) => ({
          categoryId: known(total.categoryId),
          cents: total.totalCents,
        })),
      ),
      coming: totalsOf(
        entries
          .filter((entry) => entry.amountCents < 0)
          .map((entry) => ({ categoryId: known(entry.categoryId), cents: -entry.amountCents })),
      ),
      averages: totalsOf(
        report.categories.map((category) => ({
          categoryId: known(category.categoryId),
          cents: Math.round(category.totalCents / activeMonths),
        })),
      ),
      incomeCents,
    });
    const envelopes: PlanEnvelope[] = result.rows.flatMap((row) => {
      const category = byId.get(row.categoryId);
      return category ? [{ ...row, category, suggestedCents: suggestedAmount(row) }] : [];
    });
    return {
      ...result,
      incomeCents,
      isIncomeGuessed: plan.incomeCents === null,
      planned: envelopes.filter((row) => row.plannedCents !== null),
      others: envelopes.filter((row) => row.plannedCents === null && row.suggestedCents > 0),
      coming: entries.filter((entry) => entry.amountCents < 0),
    };
  }, [byId, month.data, past.data, pastRanges, plan, purchases, range, recurrences, today]);

  const { start } = range;
  const editor = useMemo(() => planEditor(store.settings), [store]);

  return {
    ...view,
    inheritedFrom: plan.inheritedFrom,
    setAmount: (categoryId: string, cents: Cents | null) =>
      editor(start, { amounts: { [categoryId]: cents } }),
    setIncome: (incomeCents: Cents | null) => editor(start, { incomeCents }),
    acceptSuggestions: () =>
      editor(start, {
        amounts: Object.fromEntries(view.others.map((row) => [row.categoryId, row.suggestedCents])),
      }),
    loading: month.loading || past.loading || saved.loading,
    error: month.error ?? past.error ?? saved.error,
  };
}

export type MonthPlanView = ReturnType<typeof useMonthPlan>;
