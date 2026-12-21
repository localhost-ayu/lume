import {
  daysBetween,
  financialMonth,
  recurrenceCommitment,
  recurrenceMonth,
  shiftFinancialMonth,
  subscriptionList,
  subscriptionRadar,
  toIsoDate,
  withBillingDay,
  type Cents,
  type RecurrenceCandidate,
  type RecurrenceMonthEntry,
} from '@lume/core';
import type { Recurrence } from '@lume/db';
import { useCallback, useMemo } from 'react';
import { useCustomSubscriptions, useRecurrences, useMonthStart } from './data';
import { useLiveQuery, useStore } from './store';

const historyMonths = 6;

export type RecurrenceEntry = RecurrenceMonthEntry<Recurrence>;
export type Undo = () => Promise<void>;

export function useRecurrenceMonth(today: string = toIsoDate(new Date())) {
  const store = useStore();
  const monthStart = useMonthStart();
  const range = useMemo(() => financialMonth(today, monthStart), [today, monthStart]);
  const months = useMemo(
    () =>
      Array.from({ length: historyMonths }, (_, index) =>
        shiftFinancialMonth(range, index - historyMonths + 1, monthStart),
      ),
    [range, monthStart],
  );
  const since = months[0]?.start ?? range.start;

  const { data: recurrences = [], loading: loadingList } = useRecurrences();
  const activity = useLiveQuery(`recurrences:activity:${since}:${range.start}`, (s) =>
    s.recurrences.activity(since, range.start),
  );
  const candidates = useLiveQuery(`inbox:candidates:${today}`, (s) =>
    s.recurrences.candidates(today),
  );

  const entries: RecurrenceEntry[] = useMemo(
    () =>
      recurrenceMonth(
        recurrences.filter((recurrence) => recurrence.status === 'active'),
        activity.data?.payments ?? [],
        activity.data?.loose ?? [],
        months,
        today,
      ),
    [activity.data, months, recurrences, today],
  );
  const { data: custom } = useCustomSubscriptions();
  const radar = useMemo(
    () =>
      subscriptionRadar(
        recurrences.filter((recurrence) => recurrence.status === 'active'),
        subscriptionList(custom),
      ),
    [custom, recurrences],
  );
  const paused = useMemo(
    () => recurrences.filter((recurrence) => recurrence.status === 'paused'),
    [recurrences],
  );

  const restoring = useCallback(
    (snapshot: Recurrence, unlinkTransactionId?: string): Undo =>
      () =>
        store.recurrences.restore(snapshot, unlinkTransactionId),
    [store],
  );

  const run = useCallback(
    async (recurrence: Recurrence, action: Promise<void>, unlink?: string) => {
      await action;
      return restoring(recurrence, unlink);
    },
    [restoring],
  );

  const actions = useMemo(
    () => ({
      stillComing: (recurrence: Recurrence) =>
        run(recurrence, store.recurrences.setNextDate(recurrence.id, today)),
      alreadyPaid: (recurrence: Recurrence) =>
        run(recurrence, store.recurrences.skip(recurrence.id)),
      stopExpecting: (recurrence: Recurrence) =>
        run(recurrence, store.recurrences.setStatus(recurrence.id, 'ended', today)),
      pause: (recurrence: Recurrence) =>
        run(recurrence, store.recurrences.setStatus(recurrence.id, 'paused', today)),
      resume: (recurrence: Recurrence) =>
        run(recurrence, store.recurrences.setStatus(recurrence.id, 'active', today)),
      resolveChange: (entry: RecurrenceEntry, adoptAmount: boolean) => {
        const transactionId = entry.changed?.id;
        if (!transactionId) {
          return Promise.resolve(() => Promise.resolve());
        }
        return run(
          entry.recurrence,
          store.recurrences.resolveWith(entry.recurrence.id, transactionId, adoptAmount),
          transactionId,
        );
      },
      edit: async (
        recurrence: Recurrence,
        { name, amountCents, day }: { name: string; amountCents: Cents; day: number | null },
      ) => {
        if (name.trim() && name.trim() !== recurrence.description) {
          await store.recurrences.rename(recurrence.id, name);
        }
        if (amountCents !== recurrence.expectedAmountCents) {
          await store.recurrences.setAmount(recurrence.id, amountCents);
        }
        if (day !== null) {
          await store.recurrences.setNextDate(
            recurrence.id,
            withBillingDay(recurrence.nextExpectedOn, day, today),
          );
        }
        return restoring(recurrence);
      },
      track: (candidate: RecurrenceCandidate) => store.recurrences.accept(candidate),
      ignore: (candidate: RecurrenceCandidate) => store.recurrences.dismiss(candidate),
    }),
    [restoring, run, store, today],
  );

  return {
    today,
    range,
    totalDays: daysBetween(range.start, range.end),
    todayIndex: daysBetween(range.start, today),
    entries,
    paused,
    radar,
    candidates: candidates.data ?? [],
    commitment: recurrenceCommitment(entries),
    loading: loadingList || activity.loading,
    error: activity.error ?? candidates.error,
    actions,
  };
}
