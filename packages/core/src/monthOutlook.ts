import { addDays, daysInRange, isInRange, type DateRange, type IsoDate } from './dates';
import type { Cents } from './money';
import { countsInTotals, type DailyBalance, type SummaryTransaction } from './monthSummary';
import { nextOccurrence, type Cadence } from './recurrence';

export type ExpectedEntry<T = unknown> = {
  date: IsoDate;
  amountCents: Cents;
  source: T;
};

export type PlannedRecurrence = {
  nextExpectedOn: IsoDate;
  cadence: Cadence;
  expectedAmountCents: Cents;
};

export function expectedEntries<T extends PlannedRecurrence>(
  recurrences: readonly T[],
  after: IsoDate,
  until: IsoDate,
): ExpectedEntry<T>[] {
  const entries: ExpectedEntry<T>[] = [];
  for (const recurrence of recurrences) {
    let date = recurrence.nextExpectedOn;
    while (date <= after) {
      date = nextOccurrence(date, recurrence.cadence);
    }
    while (date < until) {
      entries.push({ date, amountCents: recurrence.expectedAmountCents, source: recurrence });
      date = nextOccurrence(date, recurrence.cadence);
    }
  }
  return entries.sort((a, b) => a.date.localeCompare(b.date));
}

export type ProjectedDay = { date: IsoDate; cumulativeCents: Cents };

export type MonthProjection = {
  todayIndex: number;
  days: ProjectedDay[];
  endCents: Cents;
};

export function projectMonth(
  daily: readonly DailyBalance[],
  today: IsoDate,
  expected: readonly ExpectedEntry[],
): MonthProjection | null {
  const todayIndex = daily.findIndex((day) => day.date === today);
  const current = daily[todayIndex];
  if (!current) {
    return null;
  }
  const byDay = new Map<IsoDate, Cents>();
  for (const entry of expected) {
    byDay.set(entry.date, (byDay.get(entry.date) ?? 0) + entry.amountCents);
  }
  let cumulativeCents = current.cumulativeCents;
  const days: ProjectedDay[] = [{ date: today, cumulativeCents }];
  for (const day of daily.slice(todayIndex + 1)) {
    cumulativeCents += byDay.get(day.date) ?? 0;
    days.push({ date: day.date, cumulativeCents });
  }
  return { todayIndex, days, endCents: cumulativeCents };
}

export function elapsedDays(range: DateRange, today: IsoDate): number {
  if (today < range.start) {
    return 0;
  }
  if (!isInRange(today, range)) {
    return daysInRange(range).length;
  }
  return daysInRange({ start: range.start, end: addDays(today, 1) }).length;
}

export function sameDayDifference(
  current: readonly DailyBalance[],
  previous: readonly DailyBalance[],
  dayCount: number,
): Cents | null {
  const now = current[Math.min(dayCount, current.length) - 1];
  const before = previous[Math.min(dayCount, previous.length) - 1];
  if (!now || !before) {
    return null;
  }
  return now.cumulativeCents - before.cumulativeCents;
}

export function notableMoves<T extends SummaryTransaction>(
  transactions: readonly T[],
  until: IsoDate,
  limit = 2,
): T[] {
  return transactions
    .filter((transaction) => countsInTotals(transaction) && transaction.occurredOn <= until)
    .sort((a, b) => Math.abs(b.amountCents) - Math.abs(a.amountCents))
    .slice(0, limit);
}

export function biggestExpenses<T extends SummaryTransaction>(
  transactions: readonly T[],
  limit = 3,
): T[] {
  return transactions
    .filter((transaction) => countsInTotals(transaction) && transaction.amountCents < 0)
    .sort((a, b) => a.amountCents - b.amountCents)
    .slice(0, limit);
}

const orbSmallest = 0.55;
const orbLargest = 1.25;

export function orbScale(netCents: Cents, incomeCents: Cents): number {
  if (netCents <= 0 || incomeCents <= 0) {
    return orbSmallest;
  }
  const share = Math.min(1, netCents / incomeCents);
  return orbSmallest + (orbLargest - orbSmallest) * share;
}

export function changeRatio(current: Cents, previous: Cents): number | null {
  if (previous === 0) {
    return null;
  }
  return (current - previous) / previous;
}

const secondsPerItem = 20;

export function reviewMinutes(itemCount: number): number {
  if (itemCount <= 0) {
    return 0;
  }
  return Math.max(1, Math.round((itemCount * secondsPerItem) / 60));
}

export type RelativeDay = 'today' | 'yesterday' | 'other';

export function relativeDay(date: IsoDate, today: IsoDate): RelativeDay {
  if (date === today) {
    return 'today';
  }
  return date === addDays(today, -1) ? 'yesterday' : 'other';
}
