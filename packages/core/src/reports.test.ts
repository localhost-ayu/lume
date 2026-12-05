import { describe, expect, it } from 'vitest';
import {
  buildReport,
  percentChange,
  previousRanges,
  reportInsights,
  reportRanges,
  spanOf,
} from './reports';

function entry(occurredOn: string, amountCents: number, categoryId: string | null) {
  return { occurredOn, amountCents, categoryId };
}

const ranges = reportRanges('2026-12-10', 1, 3);

const transactions = [
  entry('2026-10-01', 500000, 'salary'),
  entry('2026-10-03', -100000, 'food'),
  entry('2026-10-04', -150000, 'home'),
  entry('2026-11-01', 500000, 'salary'),
  entry('2026-11-03', -130000, 'food'),
  entry('2026-11-04', -150000, 'home'),
  entry('2026-11-20', -90000, 'fun'),
  entry('2026-12-01', 500000, 'salary'),
  entry('2026-12-02', -20000, 'food'),
  { ...entry('2026-12-03', -999900, 'food'), excluded: true },
  { ...entry('2026-12-03', -50000, null), isTransfer: true },
];

const earlier = [
  entry('2026-07-01', 400000, 'salary'),
  entry('2026-07-03', -80000, 'food'),
  entry('2026-08-03', -80000, 'food'),
  entry('2026-09-03', -80000, 'food'),
];

describe('report ranges', () => {
  it('ends at the current financial month and goes back in order', () => {
    expect(ranges.map((range) => range.start)).toEqual(['2026-10-01', '2026-11-01', '2026-12-01']);
    expect(reportRanges('2026-12-10', 5, 2).map((range) => range.start)).toEqual([
      '2026-11-05',
      '2026-12-05',
    ]);
  });

  it('builds the period right before and the whole span', () => {
    expect(previousRanges(ranges, 1).map((range) => range.start)).toEqual([
      '2026-07-01',
      '2026-08-01',
      '2026-09-01',
    ]);
    expect(spanOf(ranges)).toEqual({ start: '2026-10-01', end: '2027-01-01' });
    expect(spanOf([])).toBeNull();
  });
});

describe('buildReport', () => {
  const report = buildReport(transactions, ranges, '2026-12-10');

  it('totals each month and marks the one in progress', () => {
    expect(report.months.map((month) => month.expenseCents)).toEqual([250000, 370000, 20000]);
    expect(report.months.map((month) => month.inProgress)).toEqual([false, false, true]);
    expect(report.months[0]?.savedCents).toBe(250000);
  });

  it('lines up each category month by month, biggest first', () => {
    expect(report.categories.map((category) => category.categoryId)).toEqual([
      'home',
      'food',
      'fun',
    ]);
    expect(report.categories[1]).toMatchObject({
      monthly: [100000, 130000, 20000],
      totalCents: 250000,
      maxCents: 130000,
      averageCents: 83333,
    });
  });

  it('shows how much of the income was kept', () => {
    expect(report.savedCents).toBe(1500000 - 640000);
    expect(report.savedShare).toBeCloseTo(860000 / 1500000);
    expect(buildReport([], ranges, '2026-12-10').savedShare).toBeNull();
  });
});

describe('reportInsights', () => {
  const report = buildReport(transactions, ranges, '2026-12-10');
  const before = buildReport(earlier, previousRanges(ranges, 1), '2026-12-10');

  it('finds what rose, the costliest month, the steadiest category and the best saving month', () => {
    expect(reportInsights(report, before)).toEqual([
      { kind: 'rose', categoryId: 'home', perMonthCents: 100000, percent: null },
      {
        kind: 'peak',
        monthIndex: 1,
        totalCents: 370000,
        categoryId: 'fun',
        aboveAverageCents: 60000,
      },
      { kind: 'steady', categoryId: 'home', spanCents: 0 },
      { kind: 'saved', share: 860000 / 1500000, bestMonthIndex: 0, bestShare: 0.5 },
    ]);
  });

  it('does not call a tiny change a rise', () => {
    const tiny = buildReport(
      [...transactions, entry('2026-11-09', -300, 'gifts')],
      ranges,
      '2026-12-10',
    );
    const same = buildReport(transactions, ranges, '2026-12-10');
    expect(reportInsights(tiny, same).find((insight) => insight.kind === 'rose')).toBeUndefined();
  });

  it('skips the comparison without an earlier period and stays quiet without data', () => {
    expect(reportInsights(report, null).map((insight) => insight.kind)).toEqual([
      'peak',
      'steady',
      'saved',
    ]);
    expect(reportInsights(buildReport([], ranges, '2026-12-10'), null)).toEqual([]);
  });
});

describe('percentChange', () => {
  it('rounds the change and has nothing to say from zero', () => {
    expect(percentChange(120, 100)).toBe(20);
    expect(percentChange(80, 100)).toBe(-20);
    expect(percentChange(50, 0)).toBeNull();
  });
});
