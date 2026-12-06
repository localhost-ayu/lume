import {
  financialMonth,
  isInRange,
  shiftFinancialMonth,
  type DateRange,
  type IsoDate,
  type MonthStart,
} from './dates';
import type { Cents } from './money';
import { summarizeMonth, type SummaryTransaction } from './monthSummary';

export type ReportMonth = {
  range: DateRange;
  inProgress: boolean;
  incomeCents: Cents;
  expenseCents: Cents;
  savedCents: Cents;
};

export type ReportCategory = {
  categoryId: string | null;
  monthly: Cents[];
  totalCents: Cents;
  averageCents: Cents;
  maxCents: Cents;
};

export type Report = {
  months: ReportMonth[];
  categories: ReportCategory[];
  incomeCents: Cents;
  expenseCents: Cents;
  savedCents: Cents;
  savedShare: number | null;
};

export type ReportInsight =
  | { kind: 'rose'; categoryId: string | null; perMonthCents: Cents; percent: number | null }
  | {
      kind: 'peak';
      monthIndex: number;
      totalCents: Cents;
      categoryId: string | null;
      aboveAverageCents: Cents;
    }
  | { kind: 'steady'; categoryId: string | null; spanCents: Cents }
  | { kind: 'saved'; share: number; bestMonthIndex: number; bestShare: number };

export function reportRanges(today: IsoDate, startDay: MonthStart, count: number): DateRange[] {
  const current = financialMonth(today, startDay);
  return Array.from({ length: count }, (_, index) =>
    shiftFinancialMonth(current, index - count + 1, startDay),
  );
}

export function previousRanges(ranges: readonly DateRange[], startDay: MonthStart): DateRange[] {
  return ranges.map((range) => shiftFinancialMonth(range, -ranges.length, startDay));
}

export function spanOf(ranges: readonly DateRange[]): DateRange | null {
  const first = ranges[0];
  const last = ranges.at(-1);
  return first && last ? { start: first.start, end: last.end } : null;
}

function share(saved: Cents, income: Cents): number | null {
  return income > 0 ? saved / income : null;
}

export function buildReport(
  transactions: readonly SummaryTransaction[],
  ranges: readonly DateRange[],
  today: IsoDate,
): Report {
  const summaries = ranges.map((range) => summarizeMonth(transactions, range));
  const months = ranges.map((range, index) => {
    const summary = summaries[index];
    const incomeCents = summary?.incomeCents ?? 0;
    const expenseCents = summary?.expenseCents ?? 0;
    return {
      range,
      inProgress: isInRange(today, range),
      incomeCents,
      expenseCents,
      savedCents: incomeCents - expenseCents,
    };
  });

  const monthlyByCategory = new Map<string | null, Cents[]>();
  summaries.forEach((summary, index) => {
    for (const total of summary.expensesByCategory) {
      const monthly = monthlyByCategory.get(total.categoryId) ?? ranges.map(() => 0);
      monthly[index] = total.totalCents;
      monthlyByCategory.set(total.categoryId, monthly);
    }
  });
  const categories = [...monthlyByCategory.entries()]
    .map(([categoryId, monthly]) => {
      const totalCents = monthly.reduce((sum, value) => sum + value, 0);
      return {
        categoryId,
        monthly,
        totalCents,
        averageCents: Math.round(totalCents / Math.max(1, monthly.length)),
        maxCents: Math.max(0, ...monthly),
      };
    })
    .sort((a, b) => b.totalCents - a.totalCents);

  const incomeCents = months.reduce((sum, month) => sum + month.incomeCents, 0);
  const expenseCents = months.reduce((sum, month) => sum + month.expenseCents, 0);
  return {
    months,
    categories,
    incomeCents,
    expenseCents,
    savedCents: incomeCents - expenseCents,
    savedShare: share(incomeCents - expenseCents, incomeCents),
  };
}

export function hasActivity(report: Report): boolean {
  return report.incomeCents > 0 || report.expenseCents > 0;
}

export function percentChange(current: Cents, previous: Cents): number | null {
  return previous > 0 ? Math.round(((current - previous) / previous) * 100) : null;
}

const noticeableShare = 0.02;

function largest<T>(items: readonly T[], score: (item: T) => number): T | undefined {
  return items.reduce<T | undefined>(
    (best, item) => (best === undefined || score(item) > score(best) ? item : best),
    undefined,
  );
}

function rose(report: Report, previous: Report | null): ReportInsight | null {
  if (!previous || !hasActivity(previous)) {
    return null;
  }
  const changes = report.categories.map((category) => {
    const before = previous.categories.find((item) => item.categoryId === category.categoryId);
    const beforeAverage = before?.averageCents ?? 0;
    return {
      category,
      beforeAverage,
      delta: category.averageCents - beforeAverage,
    };
  });
  const top = largest(changes, (change) => change.delta);
  const noticeable = (report.expenseCents / Math.max(1, report.months.length)) * noticeableShare;
  if (!top || top.delta <= 0 || top.delta < noticeable) {
    return null;
  }
  return {
    kind: 'rose',
    categoryId: top.category.categoryId,
    perMonthCents: top.delta,
    percent: percentChange(top.category.averageCents, top.beforeAverage),
  };
}

function peak(report: Report, closed: readonly number[]): ReportInsight | null {
  const monthIndex = largest(closed, (index) => report.months[index]?.expenseCents ?? 0);
  if (monthIndex === undefined || (report.months[monthIndex]?.expenseCents ?? 0) === 0) {
    return null;
  }
  const pull = largest(
    report.categories,
    (category) => (category.monthly[monthIndex] ?? 0) - category.averageCents,
  );
  if (!pull) {
    return null;
  }
  return {
    kind: 'peak',
    monthIndex,
    totalCents: report.months[monthIndex]?.expenseCents ?? 0,
    categoryId: pull.categoryId,
    aboveAverageCents: Math.max(0, (pull.monthly[monthIndex] ?? 0) - pull.averageCents),
  };
}

function steady(report: Report, closed: readonly number[]): ReportInsight | null {
  if (closed.length < 2) {
    return null;
  }
  const spans = report.categories
    .map((category) => {
      const values = closed.map((index) => category.monthly[index] ?? 0);
      return { category, values, span: Math.max(...values) - Math.min(...values) };
    })
    .filter((item) => item.values.every((value) => value > 0));
  const calmest = largest(spans, (item) => -item.span);
  return calmest
    ? { kind: 'steady', categoryId: calmest.category.categoryId, spanCents: calmest.span }
    : null;
}

function saved(report: Report, closed: readonly number[]): ReportInsight | null {
  const withIncome = closed.filter((index) => (report.months[index]?.incomeCents ?? 0) > 0);
  const shareOf = (index: number) => {
    const month = report.months[index];
    return month ? (share(month.savedCents, month.incomeCents) ?? 0) : 0;
  };
  const best = largest(withIncome, shareOf);
  if (report.savedShare === null || best === undefined) {
    return null;
  }
  return {
    kind: 'saved',
    share: report.savedShare,
    bestMonthIndex: best,
    bestShare: shareOf(best),
  };
}

export function reportInsights(report: Report, previous: Report | null): ReportInsight[] {
  const closed = report.months.flatMap((month, index) => (month.inProgress ? [] : [index]));
  return [
    rose(report, previous),
    peak(report, closed),
    steady(report, closed),
    saved(report, closed),
  ].filter((insight): insight is ReportInsight => insight !== null);
}
