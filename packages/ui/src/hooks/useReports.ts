import {
  buildReport,
  csvStyles,
  formatCsvAmount,
  hasActivity,
  previousRanges,
  reportInsights,
  reportRanges,
  spanOf,
  toCsv,
  toIsoDate,
  type Report,
} from '@lume/core';
import { useCallback, useMemo } from 'react';
import { useCategoryLookup, useTransactions, type CategoryView, useMonthStart } from './data';
import type { ExportedFile } from './useDataExport';
import { useSettings } from './settings';

export const reportPeriods = [3, 6, 12] as const;
export type ReportPeriod = (typeof reportPeriods)[number];

export function useReports(
  period: ReportPeriod,
  compare: boolean,
  today: string = toIsoDate(new Date()),
) {
  const { settings, t } = useSettings();
  const monthStart = useMonthStart();
  const startDay = monthStart;
  const ranges = useMemo(() => reportRanges(today, startDay, period), [today, startDay, period]);
  const earlierRanges = useMemo(() => previousRanges(ranges, startDay), [ranges, startDay]);
  const current = useTransactions(spanOf(ranges) ?? undefined);
  const earlier = useTransactions(spanOf(earlierRanges) ?? undefined);
  const { byId } = useCategoryLookup();

  const report = useMemo(
    () => buildReport(current.data ?? [], ranges, today),
    [current.data, ranges, today],
  );
  const before = useMemo(
    () => buildReport(earlier.data ?? [], earlierRanges, today),
    [earlier.data, earlierRanges, today],
  );
  const canCompare = hasActivity(before);
  const comparing = compare && canCompare;
  const previous: Report | null = comparing ? before : null;
  const insights = useMemo(() => reportInsights(report, previous), [report, previous]);

  const category = useCallback(
    (id: string | null): CategoryView | undefined => (id ? byId.get(id) : undefined),
    [byId],
  );

  const exportCsv = useCallback(
    (monthLabel: (start: string) => string): ExportedFile => {
      const style = csvStyles[settings.locale];
      const amount = (cents: number) => formatCsvAmount(cents, style.decimal);
      const header = [
        t('reports.csv.row'),
        ...report.months.map((month) => monthLabel(month.range.start)),
        t('reports.csv.average'),
      ];
      const line = (label: string, values: number[]) => [
        label,
        ...values.map(amount),
        amount(Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)),
      ];
      const rows = [
        header,
        line(
          t('reports.csv.income'),
          report.months.map((month) => month.incomeCents),
        ),
        line(
          t('reports.csv.expense'),
          report.months.map((month) => month.expenseCents),
        ),
        line(
          t('reports.csv.saved'),
          report.months.map((month) => month.savedCents),
        ),
        ...report.categories.map((item) =>
          line(category(item.categoryId)?.name ?? t('category.none'), item.monthly),
        ),
      ];
      const first = report.months[0]?.range.start.slice(0, 7) ?? today.slice(0, 7);
      const last = report.months.at(-1)?.range.start.slice(0, 7) ?? today.slice(0, 7);
      return {
        fileName: `lume-relatorio-${first}-${last}.csv`,
        mimeType: 'text/csv;charset=utf-8',
        contents: `${String.fromCharCode(0xfeff)}${toCsv(rows, style.separator)}`,
      };
    },
    [category, report, settings.locale, t, today],
  );

  return {
    report,
    previous,
    canCompare,
    insights,
    category,
    exportCsv,
    loading: current.loading || earlier.loading,
    error: current.error ?? earlier.error,
  };
}
