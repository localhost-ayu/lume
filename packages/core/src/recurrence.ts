import { addDays, addMonths, daysBetween, type IsoDate } from './dates';
import type { Cents } from './money';
import { isBillPayment } from './transfers';

export type Cadence = 'weekly' | 'monthly' | 'yearly';

export type RecurrenceSample = {
  id: string;
  accountId: string;
  merchantKey: string;
  description: string;
  categoryId: string | null;
  occurredOn: IsoDate;
  amountCents: Cents;
};

export type RecurrenceCandidate = {
  key: string;
  accountId: string;
  merchantKey: string;
  description: string;
  categoryId: string | null;
  cadence: Cadence;
  expectedAmountCents: Cents;
  toleranceCents: Cents;
  lastOccurredOn: IsoDate;
  nextExpectedOn: IsoDate;
  transactionIds: string[];
  subscription?: string;
};

export type ExpectedRecurrence = {
  accountId: string;
  merchantKey: string;
  expectedAmountCents: Cents;
  toleranceCents: Cents;
  cadence: Cadence;
  nextExpectedOn: IsoDate;
};

export const minimumOccurrences = 3;
const minimumVaryingOccurrences = 4;

const intervalRanges: Record<Cadence, [number, number]> = {
  weekly: [5, 9],
  monthly: [26, 35],
  yearly: [350, 380],
};

const matchWindowDays: Record<Cadence, number> = {
  weekly: 3,
  monthly: 7,
  yearly: 20,
};

export function recurrenceKey(accountId: string, merchantKey: string, amountCents: Cents): string {
  return `${accountId}|${merchantKey}|${Math.sign(amountCents)}`;
}

export function cadenceOf(intervalDays: number): Cadence | null {
  for (const cadence of Object.keys(intervalRanges) as Cadence[]) {
    const [min, max] = intervalRanges[cadence];
    if (intervalDays >= min && intervalDays <= max) {
      return cadence;
    }
  }
  return null;
}

export function toleranceFor(amountCents: Cents): Cents {
  return Math.max(Math.round(Math.abs(amountCents) * 0.1), 500);
}

export function nextOccurrence(date: IsoDate, cadence: Cadence): IsoDate {
  switch (cadence) {
    case 'weekly':
      return addDays(date, 7);
    case 'monthly':
      return addMonths(date, 1);
    case 'yearly':
      return addMonths(date, 12);
  }
}

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[middle] ?? 0)
    : Math.round(((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2);
}

type Run = { run: RecurrenceSample[]; cadence: Cadence };

function trailingRun(samples: RecurrenceSample[]): Run | null {
  const latest = samples.at(-1);
  const previous = samples.at(-2);
  if (!latest || !previous) {
    return null;
  }
  const cadence = cadenceOf(daysBetween(previous.occurredOn, latest.occurredOn));
  if (!cadence) {
    return null;
  }
  const run = [latest];
  for (let index = samples.length - 2; index >= 0; index--) {
    const current = samples[index];
    const next = run[0];
    if (!current || !next) {
      break;
    }
    const sameCadence = cadenceOf(daysBetween(current.occurredOn, next.occurredOn)) === cadence;
    if (!sameCadence) {
      break;
    }
    run.unshift(current);
  }
  return { run, cadence };
}

function steadyRun(group: RecurrenceSample[]): Run | null {
  for (const reference of group.slice(-2).reverse()) {
    const similar = group.filter(
      (sample) =>
        Math.abs(sample.amountCents - reference.amountCents) <= toleranceFor(reference.amountCents),
    );
    const found = trailingRun(similar);
    const first = found?.run[0];
    if (!found || !first || found.run.length < minimumOccurrences) {
      continue;
    }
    const since = group.filter((sample) => sample.occurredOn >= first.occurredOn).length;
    const strays =
      found.cadence === 'weekly' ? 0 : Math.floor(found.run.length / minimumOccurrences);
    if (since - found.run.length <= strays) {
      return found;
    }
  }
  return null;
}

function varyingRun(group: RecurrenceSample[]): Run | null {
  const found = trailingRun(group);
  const recent = found?.run.slice(-minimumVaryingOccurrences) ?? [];
  if (found?.cadence !== 'monthly' || recent.length < minimumVaryingOccurrences) {
    return null;
  }
  const sizes = recent.map((sample) => Math.abs(sample.amountCents));
  const comparable = Math.max(...sizes) <= Math.min(...sizes) * 2;
  return comparable && !recent.some((sample) => isBillPayment(sample.description))
    ? { run: recent, cadence: found.cadence }
    : null;
}

export function detectRecurrences(
  samples: readonly RecurrenceSample[],
  knownKeys: ReadonlySet<string> = new Set(),
): RecurrenceCandidate[] {
  const groups = new Map<string, RecurrenceSample[]>();
  for (const sample of samples) {
    if (!sample.merchantKey || sample.amountCents === 0) {
      continue;
    }
    const key = recurrenceKey(sample.accountId, sample.merchantKey, sample.amountCents);
    if (knownKeys.has(key)) {
      continue;
    }
    const group = groups.get(key) ?? [];
    group.push(sample);
    groups.set(key, group);
  }

  const candidates: RecurrenceCandidate[] = [];
  for (const [key, group] of groups) {
    group.sort((a, b) => a.occurredOn.localeCompare(b.occurredOn));
    const found = steadyRun(group) ?? varyingRun(group);
    if (!found) {
      continue;
    }
    const { run, cadence } = found;
    const latest = run.at(-1);
    if (!latest) {
      continue;
    }
    const expectedAmountCents = median(run.map((sample) => sample.amountCents));
    candidates.push({
      key,
      accountId: latest.accountId,
      merchantKey: latest.merchantKey,
      description: latest.description,
      categoryId: latest.categoryId,
      cadence,
      expectedAmountCents,
      toleranceCents: Math.max(
        toleranceFor(expectedAmountCents),
        ...run.map((sample) => Math.abs(sample.amountCents - expectedAmountCents)),
      ),
      lastOccurredOn: latest.occurredOn,
      nextExpectedOn: nextOccurrence(latest.occurredOn, cadence),
      transactionIds: run.map((sample) => sample.id),
    });
  }
  return candidates.sort((a, b) => a.nextExpectedOn.localeCompare(b.nextExpectedOn));
}

export function matchesExpectation(
  expectation: ExpectedRecurrence,
  transaction: Pick<RecurrenceSample, 'accountId' | 'merchantKey' | 'occurredOn' | 'amountCents'>,
): boolean {
  return (
    transaction.accountId === expectation.accountId &&
    transaction.merchantKey === expectation.merchantKey &&
    Math.sign(transaction.amountCents) === Math.sign(expectation.expectedAmountCents) &&
    Math.abs(transaction.amountCents - expectation.expectedAmountCents) <=
      expectation.toleranceCents &&
    Math.abs(daysBetween(expectation.nextExpectedOn, transaction.occurredOn)) <=
      matchWindowDays[expectation.cadence]
  );
}

export function isOverdue(expectation: ExpectedRecurrence, today: IsoDate): boolean {
  return daysBetween(expectation.nextExpectedOn, today) > matchWindowDays[expectation.cadence];
}

export function withBillingDay(nextExpectedOn: IsoDate, day: number, today: IsoDate): IsoDate {
  const sameMonth = addMonths(nextExpectedOn, 0, day);
  if (sameMonth >= today) {
    return sameMonth;
  }
  const thisMonth = addMonths(today, 0, day);
  return thisMonth >= today ? thisMonth : addMonths(today, 1, day);
}
