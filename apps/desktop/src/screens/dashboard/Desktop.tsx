import { toIsoDate } from '@lume/core';
import {
  FlowBand,
  Icon,
  Money,
  useAccounts,
  useCategoryLookup,
  useMonthSummary,
  usePendingMonthClose,
  useRecurrences,
  useSettings,
} from '@lume/ui';
import type { DateRange } from '@lume/core';
import { CalendarCheck, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { formatDate, formatMonth } from '../../format';
import type { MonthNavigation } from '../../shell/screen';

const recentLimit = 8;

type DashboardProps = {
  month: MonthNavigation;
  onSeeAll: () => void;
  onQuickAdd: () => void;
  onCloseMonth: (range: DateRange) => void;
};

export function DashboardDesktop({ month, onSeeAll, onQuickAdd, onCloseMonth }: DashboardProps) {
  const pendingMonth = usePendingMonthClose();
  const { t, settings } = useSettings();
  const { summary, transactions, loading, error } = useMonthSummary(month.range);
  const { byId } = useCategoryLookup();
  const { data: accounts = [] } = useAccounts();
  const { data: recurrences = [] } = useRecurrences();
  const upcoming = recurrences.filter(
    (recurrence) => recurrence.status === 'active' && recurrence.nextExpectedOn < month.range.end,
  );
  const today = toIsoDate(new Date());
  const elapsedDays = summary.daily.filter((day) => day.date <= today).length;
  const isEmpty = !loading && summary.transactionCount === 0;
  const maxCategory = summary.expensesByCategory[0]?.totalCents ?? 0;

  return (
    <div className="page">
      <header className="page-header">
        <div className="month-nav">
          <button
            className="icon-button"
            type="button"
            aria-label={t('dashboard.previousMonth')}
            onClick={month.previous}
          >
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <h1 className="month-name" aria-live="polite">
            {formatMonth(month.range.start, settings.locale)}
          </h1>
          <button
            className="icon-button"
            type="button"
            aria-label={t('dashboard.nextMonth')}
            onClick={month.next}
          >
            <ChevronRight size={18} aria-hidden="true" />
          </button>
          {!month.isCurrent && (
            <button className="link-button" type="button" onClick={month.reset}>
              {t('dashboard.currentMonth')}
            </button>
          )}
        </div>
        {pendingMonth && (
          <button
            className="link-button close-link"
            type="button"
            onClick={() => onCloseMonth(pendingMonth)}
          >
            <CalendarCheck size={15} aria-hidden="true" />
            {t('inbox.monthClose', { month: formatMonth(pendingMonth.start, settings.locale) })}
          </button>
        )}
        <button className="button push" data-variant="primary" type="button" onClick={onQuickAdd}>
          <Plus size={16} aria-hidden="true" />
          {t('command.quickAdd')}
          <span className="kbd">Ctrl+N</span>
        </button>
      </header>

      {error ? <p className="error-text">{t('app.loadError')}</p> : null}

      <div className="dashboard">
        <section aria-busy={loading}>
          <div className="hero">
            <Money cents={summary.netCents} className="hero-amount" animate />
            <p className="hero-caption">
              {summary.netCents < 0 ? t('dashboard.over') : t('dashboard.left')}
            </p>
          </div>
          <FlowBand
            daily={summary.daily}
            shownDays={month.isCurrent ? elapsedDays : summary.daily.length}
            label={t('dashboard.flowLabel')}
          />
          <div className="totals">
            <div className="total">
              <span className="total-label">{t('dashboard.income')}</span>
              <Money cents={summary.incomeCents} animate />
            </div>
            <div className="total">
              <span className="total-label">{t('dashboard.expenses')}</span>
              <Money cents={summary.expenseCents} animate />
            </div>
          </div>

          {isEmpty ? (
            <div className="empty">
              <h2>{t('dashboard.empty.title')}</h2>
              <p className="muted">{t('dashboard.empty.body')}</p>
            </div>
          ) : (
            <>
              <div className="section-head">
                <h2 className="panel-title">{t('dashboard.recent')}</h2>
                <button className="link-button" type="button" onClick={onSeeAll}>
                  {t('dashboard.seeAll')}
                </button>
              </div>
              <div className="recent">
                {transactions.slice(0, recentLimit).map((transaction) => {
                  const category = transaction.categoryId ? byId.get(transaction.categoryId) : null;
                  return (
                    <div className="tx-row" key={transaction.id}>
                      <span className="tx-date">
                        {formatDate(transaction.occurredOn, settings.locale)}
                      </span>
                      <span className="tx-description">
                        {transaction.description || t('transactions.noDescription')}
                      </span>
                      <span className="tx-category">
                        {category && (
                          <span className="category-dot" style={{ background: category.color }} />
                        )}
                        {category?.name ?? t('category.none')}
                      </span>
                      <Money cents={transaction.amountCents} className="tx-amount" signed />
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </section>

        <aside className="side">
          <section className="panel">
            <h2 className="panel-title">{t('dashboard.byCategory')}</h2>
            {summary.expensesByCategory.length === 0 ? (
              <p className="muted" style={{ marginTop: 8 }}>
                {t('dashboard.noExpenses')}
              </p>
            ) : (
              <ul className="category-bars">
                {summary.expensesByCategory.map((total) => {
                  const category = total.categoryId ? byId.get(total.categoryId) : null;
                  const color = category?.color ?? 'var(--color-text-muted)';
                  return (
                    <li key={total.categoryId ?? 'none'}>
                      <div className="category-bar-head">
                        <span className="category-dot" style={{ background: color }} />
                        {category?.name ?? t('category.none')}
                        <Money cents={total.totalCents} />
                      </div>
                      <div className="category-bar-track">
                        <div
                          className="category-bar-fill"
                          style={{
                            width: `${(total.totalCents / maxCategory) * 100}%`,
                            background: color,
                          }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          {upcoming.length > 0 && (
            <section className="panel">
              <h2 className="panel-title">{t('dashboard.upcoming')}</h2>
              <ul className="upcoming-list">
                {upcoming.map((recurrence) => (
                  <li key={recurrence.id}>
                    <span className="tx-date">
                      {formatDate(recurrence.nextExpectedOn, settings.locale)}
                    </span>
                    <span className="upcoming-name">{recurrence.description}</span>
                    <Money cents={recurrence.expectedAmountCents} signed />
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section className="panel">
            <h2 className="panel-title">{t('dashboard.accounts')}</h2>
            <ul className="account-list">
              {accounts.map((account) => (
                <li key={account.id}>
                  <Icon name={account.kind} />
                  {account.name}
                  <span className="muted" style={{ marginLeft: 'auto' }}>
                    {t(`account.kind.${account.kind}`)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
