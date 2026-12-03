import { formatMoney, shiftFinancialMonth, type CategoryChange, type DateRange } from '@lume/core';
import { Money, useCategoryLookup, useMonthClose, useSettings } from '@lume/ui';
import {
  ArrowLeft,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  ImageDown,
  Repeat,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatDate, formatMonth } from '../../format';
import { useSaveExport } from '../../data/useSaveExport';
import { useToast } from '../../shell/useToast';
import { renderMonthCard } from './monthCard';

type Props = {
  initialRange: DateRange;
  onBack: () => void;
  onSeeTransactions: () => void;
};

function monthName(isoDate: string, locale: string): string {
  return formatMonth(isoDate, locale).split(' ')[0] ?? '';
}

export function MonthCloseDesktop({ initialRange, onBack, onSeeTransactions }: Props) {
  const { t, settings } = useSettings();
  const toast = useToast();
  const saveExport = useSaveExport();
  const [range, setRange] = useState(initialRange);
  const month = useMonthClose(range);
  const { byId } = useCategoryLookup();
  const [celebrate, setCelebrate] = useState(false);
  const { review, previousRange, newRecurrences, isClosed } = month;
  const locale = settings.locale;
  const money = (cents: number) => formatMoney(Math.abs(cents), { locale });
  const name = monthName(range.start, locale);
  const previousName = monthName(previousRange.start, locale);
  const empty = !month.loading && review.current.transactionCount === 0;
  const maxCategory = review.categories[0]?.currentCents ?? 0;

  async function closeMonth() {
    await month.close();
    setCelebrate(true);
    toast({
      message: t('close.closedToast', { month: name }),
      action: { label: t('toast.undo'), run: () => month.reopen() },
    });
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.target instanceof HTMLElement && event.target.closest('input, select, textarea')) {
        return;
      }
      const shift = (months: number) => {
        setCelebrate(false);
        setRange((current) => shiftFinancialMonth(current, months, settings.monthStartDay));
      };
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

  const comparison =
    review.previous.transactionCount === 0
      ? t('close.noPrevious')
      : review.expenseDeltaCents > 0
        ? t('close.spentMore', { amount: money(review.expenseDeltaCents), month: previousName })
        : review.expenseDeltaCents < 0
          ? t('close.spentLess', { amount: money(review.expenseDeltaCents), month: previousName })
          : t('close.spentSame', { month: previousName });

  function saveImage() {
    void saveExport(async () => ({
      fileName: `lume-${range.start.slice(0, 7)}.png`,
      mimeType: 'image/png',
      contents: await renderMonthCard({
        title: t('close.title', { month: formatMonth(range.start, locale) }),
        net: formatMoney(review.current.netCents, { locale }),
        caption: review.current.netCents < 0 ? t('dashboard.over') : t('dashboard.left'),
        comparison,
        incomeLabel: t('dashboard.income'),
        income: money(review.current.incomeCents),
        expensesLabel: t('dashboard.expenses'),
        expenses: money(review.current.expenseCents),
        categoriesTitle: t('close.whereWent'),
        categories: review.categories.map((change) => ({
          ...categoryLabel(change),
          amount: money(change.currentCents),
          share: maxCategory > 0 ? change.currentCents / maxCategory : 0,
        })),
      }),
    }));
  }

  return (
    <div className="page month-close">
      <header className="page-header">
        <button className="icon-button" type="button" aria-label={t('close.back')} onClick={onBack}>
          <ArrowLeft size={18} aria-hidden="true" />
        </button>
        <div className="month-nav">
          <button
            className="icon-button"
            type="button"
            aria-label={t('dashboard.previousMonth')}
            onClick={() => {
              setCelebrate(false);
              setRange(shiftFinancialMonth(range, -1, settings.monthStartDay));
            }}
          >
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <h1 className="month-name" aria-live="polite">
            {t('close.title', { month: formatMonth(range.start, locale) })}
          </h1>
          <button
            className="icon-button"
            type="button"
            aria-label={t('dashboard.nextMonth')}
            onClick={() => {
              setCelebrate(false);
              setRange(shiftFinancialMonth(range, 1, settings.monthStartDay));
            }}
          >
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
        {!empty && !month.loading && (
          <button className="button push" type="button" onClick={saveImage}>
            <ImageDown size={16} aria-hidden="true" />
            {t('close.saveImage')}
          </button>
        )}
        {isClosed && (
          <span className={`closed-badge${empty || month.loading ? ' push' : ''}`}>
            <CalendarCheck size={14} aria-hidden="true" />
            {t('close.closed')}
          </span>
        )}
      </header>

      {month.error ? <p className="error-text">{t('app.loadError')}</p> : null}

      {empty ? (
        <div className="panel empty">
          <h2>{t('close.empty.title', { month: name })}</h2>
          <p className="muted">{t('close.empty.body')}</p>
          <button className="button" type="button" onClick={onSeeTransactions}>
            {t('dashboard.seeAll')}
          </button>
        </div>
      ) : (
        <div className="close-grid" aria-busy={month.loading}>
          <section className="close-main">
            <div className="hero" data-celebrate={celebrate || undefined}>
              <Money cents={review.current.netCents} className="hero-amount" animate />
              <p className="hero-caption">
                {review.current.netCents < 0 ? t('dashboard.over') : t('dashboard.left')}
              </p>
              <p className="close-comparison">{comparison}</p>
            </div>
            <div className="totals">
              <div className="total">
                <span className="total-label">{t('dashboard.income')}</span>
                <Money cents={review.current.incomeCents} animate />
              </div>
              <div className="total">
                <span className="total-label">{t('dashboard.expenses')}</span>
                <Money cents={review.current.expenseCents} animate />
              </div>
            </div>

            <h2 className="panel-title">{t('close.whereWent')}</h2>
            <ul className="category-bars close-bars">
              {review.categories.map((change) => {
                const { name: label, color } = categoryLabel(change);
                return (
                  <li key={change.categoryId ?? 'none'}>
                    <div className="category-bar-head">
                      <span className="category-dot" style={{ background: color }} />
                      {label}
                      <Money cents={change.currentCents} />
                    </div>
                    <div className="category-bar-track">
                      <div
                        className="category-bar-fill"
                        style={{
                          width: `${(change.currentCents / maxCategory) * 100}%`,
                          background: color,
                        }}
                      />
                      {change.previousCents > 0 && (
                        <span
                          className="category-bar-previous"
                          title={t('close.previousMark', { month: previousName })}
                          style={{
                            left: `${Math.min(change.previousCents / maxCategory, 1) * 100}%`,
                          }}
                        />
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className="close-actions">
              {isClosed ? (
                <button className="button" type="button" onClick={() => void month.reopen()}>
                  {t('close.reopen')}
                </button>
              ) : (
                <button
                  className="button"
                  data-variant="primary"
                  type="button"
                  onClick={() => void closeMonth()}
                >
                  <CalendarCheck size={16} aria-hidden="true" />
                  {t('close.close')}
                  <span className="kbd">Ctrl+Enter</span>
                </button>
              )}
            </div>
          </section>

          <aside className="side">
            {review.biggestChanges.length > 0 && (
              <section className="panel">
                <h2 className="panel-title">{t('close.changes', { month: previousName })}</h2>
                <ul className="change-list">
                  {review.biggestChanges.map((change) => {
                    const { name: label, color } = categoryLabel(change);
                    const up = change.deltaCents > 0;
                    const Trend = up ? TrendingUp : TrendingDown;
                    return (
                      <li key={change.categoryId ?? 'none'}>
                        <span className="category-dot" style={{ background: color }} />
                        <span className="change-name">{label}</span>
                        <span className="change-delta" style={{ color }}>
                          <Trend size={14} aria-hidden="true" />
                          {t(up ? 'close.changeUp' : 'close.changeDown', {
                            amount: money(change.deltaCents),
                          })}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
            {review.largestExpenses.length > 0 && (
              <section className="panel">
                <h2 className="panel-title">{t('close.largest')}</h2>
                <ul className="upcoming-list">
                  {review.largestExpenses.map((transaction) => (
                    <li key={transaction.id}>
                      <span className="tx-date">{formatDate(transaction.occurredOn, locale)}</span>
                      <span className="upcoming-name">
                        {transaction.description || t('transactions.noDescription')}
                      </span>
                      <Money cents={transaction.amountCents} signed />
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {newRecurrences.length > 0 && (
              <section className="panel">
                <h2 className="panel-title">{t('close.newRecurrences')}</h2>
                <ul className="upcoming-list">
                  {newRecurrences.map((recurrence) => (
                    <li key={recurrence.id}>
                      <Repeat size={14} aria-hidden="true" />
                      <span className="upcoming-name">{recurrence.description}</span>
                      <Money cents={recurrence.expectedAmountCents} signed />
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
