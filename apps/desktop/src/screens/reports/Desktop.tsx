import { formatMoney, percentChange, type ReportInsight } from '@lume/core';
import {
  reportPeriods,
  useDelayedFlag,
  useReports,
  useSettings,
  type ReportPeriod,
} from '@lume/ui';
import { useState, type CSSProperties, type KeyboardEvent } from 'react';
import { useSaveExport } from '../../data/useSaveExport';
import { formatMonthName } from '../../format';
import { renderReportCard } from './reportCard';

function wholeMoney(cents: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0,
  }).format(Math.round(cents / 100));
}

function shortAmount(cents: number, locale: string): string {
  const reais = Math.round(cents / 100);
  return reais >= 1000
    ? `${(reais / 1000).toLocaleString(locale, { maximumFractionDigits: 1 })}k`
    : reais.toLocaleString(locale);
}

function shortMonth(isoDate: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' })
    .format(new Date(`${isoDate}T00:00:00Z`))
    .replace('.', '');
}

function signedPercent(percent: number): string {
  return `${percent > 0 ? '+' : percent < 0 ? '−' : ''}${Math.abs(percent)}%`;
}

function sharePercent(share: number | null): string {
  return share === null ? '—' : `${Math.round(share * 100)}%`;
}

export function ReportsDesktop({
  onBack,
  onOpenSearch,
}: {
  onBack: () => void;
  onOpenSearch: (query: string) => void;
}) {
  const { t, settings } = useSettings();
  const locale = settings.locale;
  const saveExport = useSaveExport();
  const [period, setPeriod] = useState<ReportPeriod>(6);
  const [compare, setCompare] = useState(true);
  const [picked, setPicked] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const { report, previous, canCompare, insights, category, exportCsv, loading, error } =
    useReports(period, compare);
  const slow = useDelayedFlag(loading);

  const months = report.months;
  const lastClosed = months.findLastIndex((month) => !month.inProgress);
  const pickedIndex = months.findIndex((month) => month.range.start === picked);
  const selected = pickedIndex >= 0 ? pickedIndex : Math.max(0, lastClosed);
  const selectedMonth = months[selected];
  const focusKey = (id: string | null) => id ?? 'none';
  const dim = (id: string | null) => focus !== null && focus !== focusKey(id);
  const nameOf = (id: string | null) => category(id)?.name ?? t('category.none');
  const colorOf = (id: string | null) => category(id)?.color ?? 'var(--color-text-muted)';
  const monthLong = (index: number) => {
    const month = months[index];
    return month ? formatMonthName(month.range.start, locale) : '';
  };
  const today = new Date().getDate();
  const shortLabel = (index: number) => {
    const month = months[index];
    return month ? `${shortMonth(month.range.start, locale)}${month.inProgress ? '*' : ''}` : '';
  };
  const money = (cents: number) => wholeMoney(cents, locale);

  const years = new Set(months.map((month) => month.range.start.slice(0, 4)));
  const title =
    period === 12 && years.size === 1
      ? t('reports.title.year', { year: [...years][0] ?? '' })
      : t('reports.title.months', { count: period });
  const totalOf = (index: number) => months[index]?.expenseCents ?? 0;
  const scale =
    Math.max(1, ...months.map((month) => Math.max(month.expenseCents, month.incomeCents))) * 1.12;
  const empty = !loading && report.incomeCents === 0 && report.expenseCents === 0;

  const stats = [
    {
      label: t('reports.stat.spent'),
      value: money(report.expenseCents / period),
      delta: previous
        ? percentDelta(percentChange(report.expenseCents, previous.expenseCents))
        : '',
    },
    {
      label: t('reports.stat.income'),
      value: money(report.incomeCents / period),
      delta: previous ? percentDelta(percentChange(report.incomeCents, previous.incomeCents)) : '',
      tone: 'income',
    },
    {
      label: t('reports.stat.saved'),
      value: money(report.savedCents),
      delta: previous
        ? t(
            report.savedCents >= previous.savedCents
              ? 'reports.stat.savedMore'
              : 'reports.stat.savedLess',
          )
        : '',
    },
    {
      label: t('reports.stat.share'),
      value: sharePercent(report.savedShare),
      delta: previous
        ? t('reports.stat.shareBefore', { percent: sharePercent(previous.savedShare) })
        : '',
      tone: 'share',
    },
  ];

  function percentDelta(percent: number | null): string {
    return percent === null ? '' : t('reports.stat.vsBefore', { percent: signedPercent(percent) });
  }

  function insightText(insight: ReportInsight): string {
    switch (insight.kind) {
      case 'rose':
        return insight.percent === null
          ? t('reports.insight.roseNew', {
              category: nameOf(insight.categoryId),
              amount: money(insight.perMonthCents),
              count: period,
            })
          : t('reports.insight.rose', {
              category: nameOf(insight.categoryId),
              amount: money(insight.perMonthCents),
              count: period,
              percent: signedPercent(insight.percent),
            });
      case 'peak': {
        const name = monthLong(insight.monthIndex);
        return t('reports.insight.peak', {
          month: name.charAt(0).toUpperCase() + name.slice(1),
          total: money(insight.totalCents),
          category: nameOf(insight.categoryId),
          amount: money(insight.aboveAverageCents),
        });
      }
      case 'steady':
        return t('reports.insight.steady', {
          category: nameOf(insight.categoryId),
          amount: money(insight.spanCents),
        });
      case 'saved':
        return t('reports.insight.saved', {
          percent: sharePercent(insight.share),
          month: monthLong(insight.bestMonthIndex),
          best: sharePercent(insight.bestShare),
        });
    }
  }

  function insightColor(insight: ReportInsight): string {
    return insight.kind === 'saved' ? 'var(--color-positive)' : colorOf(insight.categoryId);
  }

  function pick(index: number) {
    const month = months[index];
    if (month) {
      setPicked(month.range.start);
    }
  }

  function onChartKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      const next = selected + (event.key === 'ArrowLeft' ? -1 : 1);
      pick(Math.min(months.length - 1, Math.max(0, next)));
    }
  }

  function toggleFocus(id: string | null) {
    setFocus(focus === focusKey(id) ? null : focusKey(id));
  }

  function saveImage() {
    void saveExport(async () => ({
      fileName: `lume-relatorio-${months[0]?.range.start.slice(0, 7)}-${months.at(-1)?.range.start.slice(0, 7)}.png`,
      mimeType: 'image/png',
      contents: await renderReportCard({
        title,
        stats: stats.map(({ label, value }) => ({ label, value })),
        chartTitle: t('reports.chart.title'),
        bars: months.map((_, index) => ({
          label: shortLabel(index),
          segments: report.categories.map((item) => ({
            color: colorOf(item.categoryId),
            cents: item.monthly[index] ?? 0,
          })),
        })),
        legend: report.categories.map((item) => ({
          name: nameOf(item.categoryId),
          color: colorOf(item.categoryId),
        })),
      }),
    }));
  }

  const inProgressIndex = months.findIndex((month) => month.inProgress);
  const selectedName = selectedMonth
    ? selectedMonth.inProgress
      ? t('reports.month.inProgress', { month: monthLong(selected), day: today })
      : monthLong(selected)
    : '';
  const previousMonth = selected > 0 ? selected - 1 : -1;

  return (
    <div className="page reports-screen">
      <header className="screen-hero reports-hero">
        <div>
          <p className="crumbs muted">
            <button className="link-button" type="button" onClick={onBack}>
              {t('nav.home')}
            </button>{' '}
            / {t('nav.reports')}
          </p>
          <h1 className="screen-heading">{title}</h1>
        </div>
        <div className="reports-actions">
          <div className="segmented" role="radiogroup" aria-label={t('reports.period')}>
            {reportPeriods.map((option) => (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={period === option}
                onClick={() => setPeriod(option)}
              >
                {t('reports.period.option', { count: option })}
              </button>
            ))}
          </div>
          <button
            type="button"
            role="switch"
            className="button reports-compare"
            aria-checked={compare && canCompare}
            aria-disabled={!canCompare}
            title={
              canCompare
                ? t('reports.compareTitle', { count: period })
                : t('reports.compareUnavailable', { count: period })
            }
            onClick={() => canCompare && setCompare(!compare)}
          >
            <span className="reports-switch" aria-hidden="true" />
            {t('reports.compare')}
          </button>
          <button className="button" type="button" disabled={empty} onClick={saveImage}>
            {t('reports.exportImage')}
          </button>
          <button
            className="button"
            type="button"
            disabled={empty}
            onClick={() =>
              void saveExport(async () =>
                exportCsv((start) => `${shortMonth(start, locale)} ${start.slice(0, 4)}`),
              )
            }
          >
            {t('reports.exportCsv')}
          </button>
        </div>
      </header>

      {error ? (
        <p className="muted">{t('reports.error')}</p>
      ) : loading && !slow ? null : loading ? (
        <div className="panel reports-loading skeleton" aria-busy="true" />
      ) : empty ? (
        <div className="panel empty reports-empty">
          <h2>{t('reports.empty.title')}</h2>
          <p className="muted">{t('reports.empty.body')}</p>
        </div>
      ) : (
        <>
          <div className="reports-stats">
            {stats.map((stat) => (
              <div key={stat.label} className="reports-stat" data-tone={stat.tone}>
                <p className="muted">{stat.label}</p>
                <p className="reports-stat-value tabular">{stat.value}</p>
                <p className="muted tabular reports-stat-delta">{stat.delta}</p>
              </div>
            ))}
          </div>

          <div className="reports-main">
            <section className="reports-chart" aria-labelledby="reports-chart-title">
              <div className="reports-chart-head">
                <h2 id="reports-chart-title" className="detail-label">
                  {t('reports.chart.title')}
                </h2>
                {report.categories.map((item) => (
                  <button
                    key={focusKey(item.categoryId)}
                    type="button"
                    className="reports-legend"
                    aria-pressed={focus === focusKey(item.categoryId)}
                    data-dim={dim(item.categoryId) || undefined}
                    style={{ '--category': colorOf(item.categoryId) } as CSSProperties}
                    onClick={() => toggleFocus(item.categoryId)}
                  >
                    <span className="reports-dot" aria-hidden="true" />
                    {nameOf(item.categoryId)}
                  </button>
                ))}
                <span className="reports-income-key muted">
                  <span aria-hidden="true" />
                  {t('reports.chart.income')}
                </span>
              </div>
              <div
                className="reports-bars"
                tabIndex={0}
                role="group"
                aria-label={t('reports.chart.aria', { month: monthLong(selected) })}
                onKeyDown={onChartKey}
              >
                {months.map((month, index) => {
                  const focused = report.categories.find(
                    (item) => focusKey(item.categoryId) === focus,
                  );
                  const visible = focused ? (focused.monthly[index] ?? 0) : totalOf(index);
                  return (
                    <button
                      key={month.range.start}
                      type="button"
                      className="reports-bar"
                      aria-pressed={index === selected}
                      aria-label={t('reports.chart.bar', {
                        month: monthLong(index),
                        spent: money(month.expenseCents),
                        income: money(month.incomeCents),
                      })}
                      tabIndex={-1}
                      onClick={() => pick(index)}
                    >
                      <span className="reports-bar-stack">
                        {report.categories.map((item) => (
                          <span
                            key={focusKey(item.categoryId)}
                            className="reports-segment"
                            data-dim={dim(item.categoryId) || undefined}
                            style={{
                              height: `${((item.monthly[index] ?? 0) / scale) * 100}%`,
                              background: colorOf(item.categoryId),
                            }}
                          />
                        ))}
                        <span
                          className="reports-income-line"
                          style={{ bottom: `${(month.incomeCents / scale) * 100}%` }}
                        />
                        <span
                          className="reports-bar-total tabular"
                          style={{ bottom: `calc(${(totalOf(index) / scale) * 100}% + 6px)` }}
                        >
                          {shortAmount(visible, locale)}
                        </span>
                      </span>
                      <span className="reports-bar-label tabular">{shortLabel(index)}</span>
                    </button>
                  );
                })}
              </div>
              <p className="reports-hint muted">
                <span>
                  <kbd>←</kbd> <kbd>→</kbd> {t('reports.chart.keys')}
                </span>
                {inProgressIndex >= 0 && (
                  <span>
                    {t('reports.chart.inProgress', {
                      month: shortMonth(months[inProgressIndex]?.range.start ?? '', locale),
                      day: today,
                    })}
                  </span>
                )}
                <span>{t('reports.chart.isolate')}</span>
              </p>
            </section>

            <aside className="reports-side" aria-labelledby="reports-month-title">
              {selectedMonth && (
                <div className="reports-month rise" key={selectedMonth.range.start}>
                  <div className="reports-month-head">
                    <h2 id="reports-month-title">{selectedName}</h2>
                    {previousMonth >= 0 && (
                      <span className="muted tabular">
                        {t('reports.month.vs', { month: shortLabel(previousMonth) })}
                      </span>
                    )}
                  </div>
                  <ul className="reports-month-rows">
                    {[...report.categories]
                      .filter((item) => (item.monthly[selected] ?? 0) > 0)
                      .sort((a, b) => (b.monthly[selected] ?? 0) - (a.monthly[selected] ?? 0))
                      .map((item) => {
                        const value = item.monthly[selected] ?? 0;
                        const delta =
                          previousMonth >= 0 ? value - (item.monthly[previousMonth] ?? 0) : 0;
                        return (
                          <li
                            key={focusKey(item.categoryId)}
                            data-dim={dim(item.categoryId) || undefined}
                          >
                            <span
                              className="reports-dot"
                              aria-hidden="true"
                              style={{ background: colorOf(item.categoryId) }}
                            />
                            <span className="reports-month-name">{nameOf(item.categoryId)}</span>
                            <span className="muted tabular reports-month-delta">
                              {delta === 0
                                ? ''
                                : `${delta > 0 ? '↑' : '↓'} ${money(Math.abs(delta))}`}
                            </span>
                            <span className="tabular">{money(value)}</span>
                          </li>
                        );
                      })}
                  </ul>
                  <div className="reports-month-saved">
                    <span className="muted">{t('reports.month.saved')}</span>
                    <span
                      className="tabular"
                      data-tone={selectedMonth.savedCents >= 0 ? 'positive' : 'warning'}
                    >
                      {formatMoney(selectedMonth.savedCents, { locale })}
                    </span>
                  </div>
                  <button
                    className="button"
                    type="button"
                    onClick={() =>
                      onOpenSearch(`${monthLong(selected)} ${t('reports.month.searchWord')}`)
                    }
                  >
                    {t('reports.month.search', { month: monthLong(selected) })}
                  </button>
                </div>
              )}

              {insights.length > 0 && (
                <div className="reports-insights">
                  <h2 className="detail-label">{t('reports.changes')}</h2>
                  {insights.map((insight) => (
                    <p
                      key={insight.kind}
                      className="reports-insight rise"
                      style={{ '--category': insightColor(insight) } as CSSProperties}
                    >
                      {insightText(insight)}
                    </p>
                  ))}
                </div>
              )}
            </aside>
          </div>

          <section className="reports-heat" aria-labelledby="reports-heat-title">
            <div className="reports-heat-head">
              <h2 id="reports-heat-title" className="detail-label">
                {t('reports.heat.title')}
              </h2>
              <span className="muted">{t('reports.heat.hint')}</span>
            </div>
            <div className="reports-heat-table" role="table" aria-label={t('reports.heat.aria')}>
              <div role="row" className="reports-heat-row">
                <span />
                {months.map((month, index) => (
                  <span
                    key={month.range.start}
                    role="columnheader"
                    className="tabular"
                    data-selected={index === selected || undefined}
                  >
                    {shortLabel(index)}
                  </span>
                ))}
                <span role="columnheader" className="tabular reports-heat-average">
                  {t('reports.heat.average')}
                </span>
              </div>
              {report.categories.map((item) => (
                <div
                  key={focusKey(item.categoryId)}
                  role="row"
                  className="reports-heat-row"
                  data-dim={dim(item.categoryId) || undefined}
                >
                  <span role="rowheader" className="reports-heat-name">
                    <span
                      className="reports-dot"
                      aria-hidden="true"
                      style={{ background: colorOf(item.categoryId) }}
                    />
                    {nameOf(item.categoryId)}
                  </span>
                  {months.map((month, index) => {
                    const value = item.monthly[index] ?? 0;
                    const strength = item.maxCents > 0 ? 10 + 62 * (value / item.maxCents) : 0;
                    return (
                      <button
                        key={month.range.start}
                        type="button"
                        role="cell"
                        className="reports-heat-cell tabular"
                        data-selected={index === selected || undefined}
                        aria-label={t('reports.heat.cell', {
                          category: nameOf(item.categoryId),
                          month: monthLong(index),
                          amount: money(value),
                        })}
                        style={{
                          background: `color-mix(in srgb, ${colorOf(item.categoryId)} ${Math.round(strength)}%, transparent)`,
                        }}
                        onClick={() => {
                          pick(index);
                          setFocus(focusKey(item.categoryId));
                        }}
                      >
                        {value > 0 ? shortAmount(value, locale) : ''}
                      </button>
                    );
                  })}
                  <span className="tabular muted reports-heat-average">
                    {money(item.averageCents)}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
