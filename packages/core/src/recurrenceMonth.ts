import { isInRange, daysBetween, type DateRange, type IsoDate } from './dates';
import type { Cents } from './money';
import { isOverdue, type ExpectedRecurrence } from './recurrence';

export type RecurrenceState = 'came' | 'changed' | 'overdue' | 'expected' | 'later';

export type TrackedRecurrence = ExpectedRecurrence & { id: string };

export type RecurrencePayment = {
  recurrenceId: string;
  occurredOn: IsoDate;
  amountCents: Cents;
};

export type LooseTransaction = {
  id: string;
  accountId: string;
  merchantKey: string;
  occurredOn: IsoDate;
  amountCents: Cents;
};

export type RecurrenceMonthEntry<T extends TrackedRecurrence = TrackedRecurrence> = {
  recurrence: T;
  state: RecurrenceState;
  date: IsoDate;
  amountCents: Cents;
  changed: LooseTransaction | null;
  history: (Cents | null)[];
};

function changedTransaction(
  recurrence: TrackedRecurrence,
  loose: readonly LooseTransaction[],
  month: DateRange,
): LooseTransaction | null {
  const matches = loose.filter(
    (transaction) =>
      transaction.accountId === recurrence.accountId &&
      transaction.merchantKey === recurrence.merchantKey &&
      Math.sign(transaction.amountCents) === Math.sign(recurrence.expectedAmountCents) &&
      Math.abs(transaction.amountCents - recurrence.expectedAmountCents) >
        recurrence.toleranceCents &&
      isInRange(transaction.occurredOn, month),
  );
  const distance = (transaction: LooseTransaction) =>
    Math.abs(daysBetween(recurrence.nextExpectedOn, transaction.occurredOn));
  return [...matches].sort((a, b) => distance(a) - distance(b))[0] ?? null;
}

export function recurrenceMonth<T extends TrackedRecurrence>(
  recurrences: readonly T[],
  payments: readonly RecurrencePayment[],
  loose: readonly LooseTransaction[],
  months: readonly DateRange[],
  today: IsoDate,
): RecurrenceMonthEntry<T>[] {
  const current = months.at(-1);
  if (!current) {
    return [];
  }
  const entries = recurrences.map((recurrence) => {
    const own = payments.filter((payment) => payment.recurrenceId === recurrence.id);
    const totalIn = (month: DateRange) => {
      const inMonth = own.filter((payment) => isInRange(payment.occurredOn, month));
      return inMonth.length === 0
        ? null
        : inMonth.reduce((sum, payment) => sum + payment.amountCents, 0);
    };
    const history = months.map(totalIn);
    const paidNow = own
      .filter((payment) => isInRange(payment.occurredOn, current))
      .sort((a, b) => b.occurredOn.localeCompare(a.occurredOn));
    const latest = paidNow[0];
    if (latest) {
      return {
        recurrence,
        state: 'came' as const,
        date: latest.occurredOn,
        amountCents: history.at(-1) ?? latest.amountCents,
        changed: null,
        history,
      };
    }
    const changed = changedTransaction(recurrence, loose, current);
    if (changed) {
      return {
        recurrence,
        state: 'changed' as const,
        date: changed.occurredOn,
        amountCents: changed.amountCents,
        changed,
        history: [...history.slice(0, -1), changed.amountCents],
      };
    }
    const state: RecurrenceState = isOverdue(recurrence, today)
      ? 'overdue'
      : recurrence.nextExpectedOn < current.end
        ? 'expected'
        : 'later';
    return {
      recurrence,
      state,
      date: recurrence.nextExpectedOn,
      amountCents: recurrence.expectedAmountCents,
      changed: null,
      history,
    };
  });
  return entries.sort((a, b) => a.date.localeCompare(b.date));
}

export type RecurrenceCommitment = { committedCents: Cents; paidCents: Cents };

export function recurrenceCommitment(
  entries: readonly Pick<RecurrenceMonthEntry, 'state' | 'amountCents'>[],
): RecurrenceCommitment {
  let committedCents = 0;
  let paidCents = 0;
  for (const entry of entries) {
    if (entry.amountCents >= 0 || entry.state === 'later') {
      continue;
    }
    committedCents -= entry.amountCents;
    if (entry.state === 'came' || entry.state === 'changed') {
      paidCents -= entry.amountCents;
    }
  }
  return { committedCents, paidCents };
}

export function historyHeights(history: readonly (Cents | null)[]): number[] {
  const largest = Math.max(0, ...history.map((value) => Math.abs(value ?? 0)));
  return history.map((value) =>
    value === null || largest === 0 ? 0 : Math.round((Math.abs(value) / largest) * 100),
  );
}
