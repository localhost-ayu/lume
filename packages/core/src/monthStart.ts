import { addDays, daysBetween, financialMonth, type IsoDate } from './dates';
import type { Cents } from './money';

export const monthStartDays = 28;

export type Income = { occurredOn: IsoDate; amountCents: Cents };

export function salaryDay(incomes: readonly Income[]): number | null {
  const largestByMonth = new Map<string, Income>();
  for (const income of incomes) {
    if (income.amountCents <= 0) {
      continue;
    }
    const month = income.occurredOn.slice(0, 7);
    const current = largestByMonth.get(month);
    if (!current || income.amountCents > current.amountCents) {
      largestByMonth.set(month, income);
    }
  }
  const counts = new Map<number, number>();
  for (const income of largestByMonth.values()) {
    const day = Math.min(Number(income.occurredOn.slice(8, 10)), monthStartDays);
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  let best: [number, number] | null = null;
  for (const entry of counts) {
    if (!best || entry[1] > best[1] || (entry[1] === best[1] && entry[0] < best[0])) {
      best = entry;
    }
  }
  return best && best[1] >= 2 ? best[0] : null;
}

export type MonthStartBar = {
  firstMonth: IsoDate;
  secondMonth: IsoDate;
  start: IsoDate;
  lastDay: IsoDate;
  offsetPercent: number;
  widthPercent: number;
};

function firstOfMonth(date: IsoDate, months: number): IsoDate {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7)) - 1 + months;
  const shifted = new Date(Date.UTC(year, month, 1));
  return shifted.toISOString().slice(0, 10);
}

export function monthStartBar(today: IsoDate, startDay: number): MonthStartBar {
  const range = financialMonth(today, startDay);
  const firstMonth = firstOfMonth(range.start, 0);
  const secondMonth = firstOfMonth(range.start, 1);
  const total = daysBetween(firstMonth, firstOfMonth(range.start, 2));
  return {
    firstMonth,
    secondMonth,
    start: range.start,
    lastDay: addDays(range.end, -1),
    offsetPercent: (daysBetween(firstMonth, range.start) / total) * 100,
    widthPercent: (daysBetween(range.start, range.end) / total) * 100,
  };
}
