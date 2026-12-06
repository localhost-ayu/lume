import {
  addDays,
  daysBetween,
  financialMonth,
  type IsoDate,
  type MonthStart,
  type MonthStartFn,
} from './dates';
import { isBusinessDay, isSaturday, nearestBankingDay } from './holidays';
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

export function monthStartBar(today: IsoDate, start: MonthStart): MonthStartBar {
  const range = financialMonth(today, start);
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

export type MonthStartRule =
  | { kind: 'day'; day: number; nonBankingDay: 'keep' | 'before' | 'after' }
  | { kind: 'businessDay'; nth: number; saturday: 'keep' | 'before' };

export const maxBusinessDay = 10;
export const paydayMatchDays = 3;

export function fixedDayRule(day: number): MonthStartRule {
  return { kind: 'day', day, nonBankingDay: 'keep' };
}

function monthDate(year: number, monthIndex: number, day: number): IsoDate {
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, monthIndex, Math.min(day, lastDay))).toISOString().slice(0, 10);
}

function nthBusinessDay(year: number, monthIndex: number, nth: number): IsoDate {
  let day = monthDate(year, monthIndex, 1);
  let count = isBusinessDay(day) ? 1 : 0;
  while (count < nth) {
    day = addDays(day, 1);
    if (isBusinessDay(day)) {
      count += 1;
    }
  }
  return day;
}

export function plannedPayday(rule: MonthStartRule, year: number, monthIndex: number): IsoDate {
  if (rule.kind === 'businessDay') {
    const day = nthBusinessDay(year, monthIndex, rule.nth);
    return rule.saturday === 'before' && isSaturday(day) ? nearestBankingDay(day, 'before') : day;
  }
  const day = monthDate(year, monthIndex, rule.day);
  return rule.nonBankingDay === 'keep' ? day : nearestBankingDay(day, rule.nonBankingDay);
}

export function monthStartOf(rule: MonthStartRule, paydays: readonly IsoDate[] = []): MonthStartFn {
  return (year, monthIndex) => {
    const planned = plannedPayday(rule, year, monthIndex);
    let best: IsoDate | null = null;
    for (const payday of paydays) {
      const distance = Math.abs(daysBetween(planned, payday));
      if (
        distance <= paydayMatchDays &&
        (!best || distance < Math.abs(daysBetween(planned, best)))
      ) {
        best = payday;
      }
    }
    return best ?? planned;
  };
}

export function isMonthStartRule(value: unknown): value is MonthStartRule {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const rule = value as Record<string, unknown>;
  if (rule.kind === 'day') {
    return (
      Number.isInteger(rule.day) &&
      (rule.day as number) >= 1 &&
      (rule.day as number) <= monthStartDays &&
      (rule.nonBankingDay === 'keep' ||
        rule.nonBankingDay === 'before' ||
        rule.nonBankingDay === 'after')
    );
  }
  return (
    rule.kind === 'businessDay' &&
    Number.isInteger(rule.nth) &&
    (rule.nth as number) >= 1 &&
    (rule.nth as number) <= maxBusinessDay &&
    (rule.saturday === 'keep' || rule.saturday === 'before')
  );
}
