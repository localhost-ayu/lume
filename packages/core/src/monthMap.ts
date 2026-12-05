import { daysInRange, isInRange, type DateRange, type IsoDate } from './dates';
import type { Cents } from './money';
import { countsInTotals, type SummaryTransaction } from './monthSummary';

export type WeekStart = 'sunday' | 'monday';

export type MapDay = {
  date: IsoDate;
  day: number;
  outCents: Cents;
  level: 0 | 1 | 2 | 3 | 4;
  future: boolean;
  biggest: string | null;
};

export type MonthMap = {
  leadingBlanks: number;
  days: MapDay[];
  quietDays: MapDay[];
  peaks: MapDay[];
};

export type PlaceTransaction = SummaryTransaction & {
  description: string;
  merchantKey?: string | null;
};

export type FrequentPlace = {
  merchantKey: string;
  description: string;
  count: number;
  totalCents: Cents;
  previousCount: number;
};

const peakCount = 3;
const levels = 4;
const minimumVisits = 3;

function weekdayOf(date: IsoDate): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

export function weekdayOrder(weekStart: WeekStart): number[] {
  return weekStart === 'monday' ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6];
}

function isExpense(transaction: SummaryTransaction): boolean {
  return countsInTotals(transaction) && transaction.amountCents < 0;
}

export function monthMap(
  transactions: readonly PlaceTransaction[],
  range: DateRange,
  weekStart: WeekStart,
  today: IsoDate,
): MonthMap {
  const outByDay = new Map<IsoDate, Cents>();
  const biggestByDay = new Map<IsoDate, PlaceTransaction>();
  for (const transaction of transactions) {
    if (!isExpense(transaction) || !isInRange(transaction.occurredOn, range)) {
      continue;
    }
    const date = transaction.occurredOn;
    outByDay.set(date, (outByDay.get(date) ?? 0) - transaction.amountCents);
    const biggest = biggestByDay.get(date);
    if (!biggest || transaction.amountCents < biggest.amountCents) {
      biggestByDay.set(date, transaction);
    }
  }
  const peak = Math.max(0, ...outByDay.values());
  const days = daysInRange(range).map((date): MapDay => {
    const outCents = outByDay.get(date) ?? 0;
    const level = outCents === 0 || peak === 0 ? 0 : Math.ceil((outCents / peak) * levels);
    return {
      date,
      day: Number(date.slice(8, 10)),
      outCents,
      level: Math.min(levels, Math.max(outCents > 0 ? 1 : 0, level)) as MapDay['level'],
      future: date > today,
      biggest: biggestByDay.get(date)?.description ?? null,
    };
  });
  const past = days.filter((day) => !day.future);
  const order = weekdayOrder(weekStart);
  return {
    leadingBlanks: order.indexOf(weekdayOf(range.start)),
    days,
    quietDays: past.filter((day) => day.outCents === 0),
    peaks: [...past]
      .filter((day) => day.outCents > 0)
      .sort((a, b) => b.outCents - a.outCents)
      .slice(0, peakCount),
  };
}

function visitsByPlace(transactions: readonly PlaceTransaction[], range: DateRange) {
  const places = new Map<string, { description: string; count: number; totalCents: Cents }>();
  for (const transaction of transactions) {
    const key = transaction.merchantKey;
    if (!key || !isExpense(transaction) || !isInRange(transaction.occurredOn, range)) {
      continue;
    }
    const place = places.get(key) ?? {
      description: transaction.description,
      count: 0,
      totalCents: 0,
    };
    place.count += 1;
    place.totalCents -= transaction.amountCents;
    places.set(key, place);
  }
  return places;
}

export function frequentPlace(
  current: readonly PlaceTransaction[],
  range: DateRange,
  previous: readonly PlaceTransaction[],
  previousRange: DateRange,
): FrequentPlace | null {
  const places = [...visitsByPlace(current, range)].sort(
    ([, a], [, b]) => b.count - a.count || b.totalCents - a.totalCents,
  );
  const top = places[0];
  if (!top || top[1].count < minimumVisits) {
    return null;
  }
  const [merchantKey, place] = top;
  return {
    merchantKey,
    ...place,
    previousCount: visitsByPlace(previous, previousRange).get(merchantKey)?.count ?? 0,
  };
}
