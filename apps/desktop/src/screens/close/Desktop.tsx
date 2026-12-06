import {
  addDays,
  formatMoney,
  shiftFinancialMonth,
  toIsoDate,
  weekdayOrder,
  type CategoryChange,
  type DateRange,
  type MapDay,
} from '@lume/core';
import {
  describeMonthStart,
  Money,
  useCategoryLookup,
  useDelayedFlag,
  useMonthClose,
  useMonthStart,
  useSettings,
} from '@lume/ui';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatDate, formatMonthName } from '../../format';
import { useSaveExport } from '../../data/useSaveExport';
import { ListSkeleton } from '../../shell/ListSkeleton';
import { useToast } from '../../shell/useToast';
import { renderMonthCard } from './monthCard';

type Props = {
  initialRange: DateRange;
  onBack: () => void;
  onSeeTransactions: () => void;
  onOpenInbox: () => void;
};

const shareSegments = 5;

function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase() + text.slice(1);
}

function weekdayNames(locale: string, order: number[]): string[] {
  const format = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
  return order.map((weekday) =>
    format.format(new Date(Date.UTC(2026, 10, 1 + weekday))).replace('.', ''),
  );
}

function compact(cents: number, locale: string): string {
  return new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(
    Math.round(cents / 100),
  );
}

function wholeMoney(cents: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0,
  }).format(Math.round(Math.abs(cents) / 100));
}

function joinList(items: string[], locale: string): string {
  return new Intl.ListFormat(locale, { type: 'conjunction' }).format(items);
}

export function MonthCloseDesktop({ initialRange, onBack, onSeeTransactions, onOpenInbox }: Props) {
  const { t, settings } = useSettings();
  const monthStart = useMonthStart();
  const toast = useToast();
  const saveExport = useSaveExport();
  const [range, setRange] = useState(initialRange);
  const [hideValues, setHideValues] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  const month = useMonthClose(range);
  const slow = useDelayedFlag(month.loading);
  const { byId } = useCategoryLookup();
  const { review, previousRange, isClosed, map, checks } = month;
  const locale = settings.locale;
  const today = toIsoDate(new Date());
  const money = (cents: number) => formatMoney(Math.abs(cents), { locale });
  const name = formatMonthName(range.start, locale);
  const previousName = formatMonthName(previousRange.start, locale);
  const empty = !month.loading && review.current.transactionCount === 0;
  const net = review.current.netCents;
  const hasPrevious = review.previous.transactionCount > 0;
  const year = range.start.slice(0, 4);

  function shift(months: number) {
    setCelebrate(false);
    setRange((current) => shiftFinancialMonth(current, months, monthStart));
  }

  async function closeMonth() {
    await month.close();
    setCelebrate(true);
    toast({
      message: capitalize(t('close.closedTitle', { month: name })),
      action: { label: t('toast.undo'), run: () => month.reopen() },
    });
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.target instanceof HTMLElement && event.target.closest('input, select, textarea')) {
        return;
      }
      if (event.key === '[') {
        shift(-1);
      } else if (event.key === ']') {
        shift(1);
      } else if (event.key === 'Escape') {
        onBack();
      } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !isClosed && !empty) {
        event.preventDefault();
        void closeMonth();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  function categoryLabel(change: CategoryChange) {
    const category = change.categoryId ? byId.get(change.categoryId) : null;
    return {
      name: category?.name ?? t('category.none'),
      color: category?.color ?? 'var(--color-text-muted)',
    };
  }

  const delta = month.netDeltaCents;
  const comparison = !hasPrevious
    ? t('close.noPrevious')
    : delta === 0
      ? t('close.netSame', { month: previousName })
      : t(delta > 0 ? 'close.netMore' : 'close.netLess', {
          amount: money(delta),
          month: previousName,
        });

  const quiet = map.quietDays;
  const calmest = [...map.days]
    .filter((day) => !day.future)
    .sort((a, b) => a.outCents - b.outCents)[0];
  const quietCaption =
    quiet.length > 1
      ? t('close.map.quietMany', { count: quiet.length })
      : quiet.length === 1 && quiet[0]
        ? t('close.map.quietOne', { date: formatDate(quiet[0].date, locale) })
        : calmest
          ? t('close.map.quietLeast', {
              date: formatDate(calmest.date, locale),
              amount: money(calmest.outCents),
            })
          : '';
  const peakNames = [
    ...new Set(map.peaks.map((day) => day.biggest).filter((text): text is string => !!text)),
  ];
  const mapCaption = [
    quietCaption,
    peakNames.length > 0 ? t('close.map.peaks', { list: joinList(peakNames, locale) }) : '',
  ]
    .filter(Boolean)
    .join(' ');

  const changes = review.biggestChanges;
  const changeScale = Math.max(
    1,
    ...changes.flatMap((change) => [change.currentCents, change.previousCents]),
  );

  const income = review.current.incomeCents;
  const keptPercent = income > 0 && net > 0 ? Math.round((net / income) * 100) : null;
  const share = hideValues
    ? keptPercent !== null
      ? { headline: `${keptPercent}%`, caption: t('close.share.kept') }
      : { headline: t('close.share.closed'), caption: t('close.share.closedSub') }
    : {
        headline: wholeMoney(net, locale),
        caption: t(net < 0 ? 'close.share.over' : 'close.share.left'),
      };
  const segments = review.categories.slice(0, shareSegments).map((change) => ({
    color: categoryLabel(change).color,
    share: change.currentCents,
  }));

  function saveImage() {
    void saveExport(async () => ({
      fileName: `lume-${range.start.slice(0, 7)}.png`,
      mimeType: 'image/png',
      contents: await renderMonthCard({
        kicker: t('close.share.mine', { month: name }),
        ...share,
        segments,
      }),
    }));
  }

  function countText(
    key: 'close.checks.staged' | 'close.checks.missing' | 'close.checks.uncategorized',
    count: number,
  ) {
    return count === 1 ? t(`${key}One`) : t(key, { count });
  }

  const checkItems = [
    checks.stagedBatches === 0
      ? { done: true, text: t('close.checks.imported', { month: name }) }
      : { done: false, text: countText('close.checks.staged', checks.stagedBatches) },
    checks.missingRecurrences === 0
      ? { done: true, text: t('close.checks.recurrences') }
      : {
          done: false,
          text: countText('close.checks.missing', checks.missingRecurrences),
        },
    checks.uncategorized === 0
      ? { done: true, text: t('close.checks.categorized') }
      : {
          done: false,
          text: countText('close.checks.uncategorized', checks.uncategorized),
        },
  ];

  const candidate = month.candidate;
  const place = month.place;
  const lastDay = addDays(range.end, -1);

  return (
    <div className="page close-page">
      <header className="close-top">
        <p className="crumbs muted">
          <button className="link-button" type="button" onClick={onBack}>
            {t('nav.home')}
          </button>{' '}
          / {t('close.crumb')}
        </p>
        <div className="close-period">
          <button
            className="icon-button"
            type="button"
            aria-label={t('dashboard.previousMonth')}
            onClick={() => shift(-1)}
          >
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
          <span className="muted">
            {name} ·{' '}
            {t('close.period', {
              from: formatDate(range.start, locale),
              to: formatDate(lastDay, locale),
              start: describeMonthStart(settings.monthStart, t),
            })}
          </span>
          <button
            className="icon-button"
            type="button"
            aria-label={t('dashboard.nextMonth')}
            onClick={() => shift(1)}
          >
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>
      </header>

      {month.error ? <p className="error-text">{t('app.loadError')}</p> : null}

      {slow ? (
        <ListSkeleton rows={4} height={96} />
      ) : empty ? (
        <div className="panel empty">
          <h1 className="screen-heading">{t('close.empty.title', { month: name })}</h1>
          <p className="muted">{t('close.empty.body')}</p>
          <button className="button" type="button" onClick={onSeeTransactions}>
            {t('dashboard.seeAll')}
          </button>
        </div>
      ) : (
        <div className="close-layout" aria-busy={month.loading}>
          <div className="close-story">
            <section className="close-hero close-rise">
              <p className="muted">
                {year === today.slice(0, 4) ? t('close.kicker') : t('close.kickerYear', { year })}
              </p>
              <h1 className="close-month" aria-live="polite">
                {name}
              </h1>
              <div className="close-result">
                <p className="close-net">
                  {t('close.netBefore')}{' '}
                  <b>
                    <Money cents={Math.abs(net)} animate />
                  </b>{' '}
                  {t(net < 0 ? 'close.overAfter' : 'close.netAfter')}
                </p>
                {month.startCents !== null && month.endCents !== null && (
                  <p className="close-balances">
                    {t('close.balances', {
                      start: money(month.startCents),
                      end: money(month.endCents),
                    })}
                  </p>
                )}
                <p className="muted close-flow">
                  {comparison}{' '}
                  {t('close.flow', {
                    income: money(review.current.incomeCents),
                    expense: money(review.current.expenseCents),
                  })}
                </p>
              </div>
            </section>

            <section className="close-map close-rise" aria-labelledby="close-map-title">
              <div className="close-section-head">
                <h2 id="close-map-title" className="close-label">
                  {t('close.map.title')}
                </h2>
                <span className="close-legend" aria-hidden="true">
                  {t('close.map.less')}
                  {[1, 2, 3, 4].map((level) => (
                    <span key={level} data-level={level} />
                  ))}
                  {t('close.map.more')}
                </span>
              </div>
              <div
                className="close-calendar"
                role="img"
                aria-label={t('close.map.label', { month: name, caption: mapCaption })}
              >
                {weekdayNames(locale, weekdayOrder(settings.weekStart)).map((weekday) => (
                  <span key={weekday} className="close-weekday" aria-hidden="true">
                    {weekday}
                  </span>
                ))}
                {Array.from({ length: map.leadingBlanks }, (_, index) => (
                  <span key={`blank-${index}`} aria-hidden="true" />
                ))}
                {map.days.map((day, index) => (
                  <DayCell key={day.date} day={day} index={index} locale={locale} />
                ))}
              </div>
              {mapCaption && <p className="close-caption muted">{mapCaption}</p>}
            </section>

            <section className="close-facts close-rise">
              {changes.length > 0 && (
                <div className="close-changes">
                  <h2 className="close-label">{t('close.changes', { month: previousName })}</h2>
                  <ul>
                    {changes.map((change) => {
                      const { name: label, color } = categoryLabel(change);
                      const percent =
                        change.previousCents > 0
                          ? Math.round((change.deltaCents / change.previousCents) * 100)
                          : null;
                      const sign = change.deltaCents > 0 ? '+' : '−';
                      return (
                        <li key={change.categoryId ?? 'none'}>
                          <div className="close-change-head">
                            <span>
                              <span className="close-swatch" style={{ background: color }} />
                              {label}
                            </span>
                            <span className="money">
                              {sign}
                              {money(change.deltaCents)}
                              {percent !== null && ` · ${sign}${Math.abs(percent)}%`}
                            </span>
                          </div>
                          <div className="close-change-bars" aria-hidden="true">
                            <span
                              style={{ width: `${(change.previousCents / changeScale) * 100}%` }}
                            />
                            <span
                              style={{
                                width: `${(change.currentCents / changeScale) * 100}%`,
                                background: color,
                              }}
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                  <p className="close-caption muted">
                    {t('close.changesLegend', { previous: previousName, current: name })}
                  </p>
                </div>
              )}
              {(place || candidate || month.newRecurrences.length > 0) && (
                <div className="close-know">
                  <h2 className="close-label">{t('close.know')}</h2>
                  {place && (
                    <div className="close-fact">
                      <p className="close-fact-big">
                        {t('close.place.count', { count: place.count })}
                      </p>
                      <p className="muted">
                        {place.previousCount > 0
                          ? t('close.place.body', {
                              name: place.description,
                              amount: money(place.totalCents),
                              month: previousName,
                              previous: place.previousCount,
                            })
                          : t('close.place.bodyFirst', {
                              name: place.description,
                              amount: money(place.totalCents),
                            })}
                      </p>
                    </div>
                  )}
                  {candidate ? (
                    <div className="close-fact">
                      <p className="close-fact-title">{t('close.candidate.title')}</p>
                      <p className="muted">
                        {t(
                          candidate.transactionIds.length > 1
                            ? 'close.candidate.body'
                            : 'close.candidate.bodyOne',
                          {
                            name: candidate.description,
                            amount: money(candidate.expectedAmountCents),
                            count: candidate.transactionIds.length,
                          },
                        )}
                      </p>
                      <div className="close-fact-actions">
                        <button
                          className="button"
                          data-variant="primary"
                          type="button"
                          onClick={async () => {
                            await month.trackCandidate();
                            toast({
                              message: t('close.candidate.tracked', {
                                name: candidate.description,
                              }),
                            });
                          }}
                        >
                          {t('close.candidate.track')}
                        </button>
                        <button
                          className="button"
                          type="button"
                          onClick={() => void month.dismissCandidate()}
                        >
                          {t('close.candidate.no')}
                        </button>
                      </div>
                    </div>
                  ) : (
                    month.newRecurrences.length > 0 && (
                      <div className="close-fact">
                        <p className="close-fact-title">{t('close.newRecurrences')}</p>
                        <p className="muted">
                          {joinList(
                            month.newRecurrences.map(
                              (recurrence) =>
                                `${recurrence.description}, ${money(recurrence.expectedAmountCents)}`,
                            ),
                            locale,
                          )}
                        </p>
                      </div>
                    )
                  )}
                </div>
              )}
            </section>
          </div>

          <aside className="close-side close-rise">
            <section className="close-card" aria-labelledby="close-checks">
              <h2 id="close-checks" className="close-label">
                {t('close.checks.title')}
              </h2>
              <ul className="close-checks">
                {checkItems.map((item) => (
                  <li key={item.text} data-done={item.done || undefined}>
                    <span className="close-check" aria-hidden="true">
                      {item.done && <Check size={13} strokeWidth={3} />}
                    </span>
                    <span>{item.text}</span>
                    {!item.done && (
                      <button className="link-button" type="button" onClick={onOpenInbox}>
                        {t('close.checks.resolve')}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>

            <figure className="close-card close-share">
              <figcaption>
                <span className="close-label">{t('close.share.title')}</span>
                <label className="close-switch">
                  {t('close.share.hide')}
                  <input
                    type="checkbox"
                    role="switch"
                    checked={hideValues}
                    onChange={(event) => setHideValues(event.target.checked)}
                  />
                </label>
              </figcaption>
              <div className="close-story-card" aria-hidden="true">
                <span className="close-story-mark">lume</span>
                <span className="close-story-kicker">{t('close.share.mine', { month: name })}</span>
                <span className="close-story-big">{share.headline}</span>
                <span className="close-story-kicker">{share.caption}</span>
                <span className="close-story-bar">
                  {segments.map((segment, index) => (
                    <span key={index} style={{ flex: segment.share, background: segment.color }} />
                  ))}
                </span>
              </div>
              <button className="button close-save" type="button" onClick={saveImage}>
                {t('close.saveImage')}
              </button>
            </figure>

            {isClosed ? (
              <div className="close-done" role="status" data-celebrate={celebrate || undefined}>
                <span className="close-done-ring" aria-hidden="true" />
                <span>
                  <b>{capitalize(t('close.closedTitle', { month: name }))}</b>
                  <button className="link-button" type="button" onClick={() => void month.reopen()}>
                    {t('close.reopen')}
                  </button>
                </span>
              </div>
            ) : (
              <>
                <button className="close-button" type="button" onClick={() => void closeMonth()}>
                  {t('close.closeMonth', { month: name })}
                  <span className="kbd">Ctrl+Enter</span>
                </button>
                <p className="close-hint muted">{t('close.closeHint')}</p>
              </>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}

function DayCell({ day, index, locale }: { day: MapDay; index: number; locale: string }) {
  const { t } = useSettings();
  return (
    <span
      className="close-day"
      data-level={day.future ? undefined : day.level}
      data-future={day.future || undefined}
      style={{ animationDelay: `${index * 18}ms` }}
    >
      <span>{day.day}</span>
      {!day.future && (
        <span className="close-day-amount">
          {day.outCents === 0 ? t('close.map.zero') : compact(day.outCents, locale)}
        </span>
      )}
    </span>
  );
}
