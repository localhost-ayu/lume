import { daysBetween, limitUsage, relativeDay, type DateRange } from '@lume/core';
import {
  Icon,
  Money,
  useAccountBalances,
  useAccounts,
  useCardStatements,
  useSettings,
  widgetSizes,
  type CardSummary,
  type CategoryChange,
  type CategoryView,
  type DashboardWidget,
  type RecentMove,
  type WidgetSize,
  type useHome,
} from '@lume/ui';
import { ChevronLeft, ChevronRight, GripVertical, Minus } from 'lucide-react';
import type { HTMLAttributes, KeyboardEvent, ReactNode } from 'react';
import { dayOfMonth, formatDate, formatMonthName } from '../../format';
import { widgetTitle } from './widgetTitle';

export type WidgetContext = {
  range: DateRange;
  categories: ReadonlyMap<string, CategoryView>;
  home: ReturnType<typeof useHome>;
};

export type Translate = ReturnType<typeof useSettings>['t'];

const comparisonLimit = 5;

function deltaText(change: CategoryChange, t: Translate): string {
  if (change.ratio === null) {
    return '';
  }
  const percent = Math.round(change.ratio * 100);
  if (percent === 0) {
    return t('home.delta.same');
  }
  return `${percent > 0 ? '+' : '−'}${Math.abs(percent)}%`;
}

function colorOf(categories: WidgetContext['categories'], categoryId: string | null) {
  return (categoryId ? categories.get(categoryId)?.color : undefined) ?? 'var(--color-text-muted)';
}

function ByCategory({ home, categories }: WidgetContext) {
  const { t } = useSettings();
  if (home.categoryChanges.length === 0) {
    return <p className="muted widget-empty">{t('dashboard.noExpenses')}</p>;
  }
  return (
    <>
      <div className="where-bar" aria-hidden="true">
        {home.categoryChanges.map((change) => (
          <span
            key={change.categoryId ?? 'none'}
            style={{
              flexGrow: change.totalCents,
              background: colorOf(categories, change.categoryId),
            }}
          />
        ))}
      </div>
      <ul className="where-list">
        {home.categoryChanges.map((change) => (
          <li key={change.categoryId ?? 'none'}>
            <span
              className="where-swatch"
              style={{ background: colorOf(categories, change.categoryId) }}
            />
            <span className="where-name">
              {(change.categoryId && categories.get(change.categoryId)?.name) || t('category.none')}
            </span>
            <span className="where-delta money">{deltaText(change, t)}</span>
            <Money cents={change.totalCents} className="where-value" />
          </li>
        ))}
      </ul>
    </>
  );
}

function reasonText(move: RecentMove, t: Translate): string {
  if (move.transaction.isTransfer) {
    return t('transfer.label');
  }
  if (!move.reason) {
    return t('home.reason.none');
  }
  return t(`home.reason.${move.reason}`, { detail: move.suggestion?.detail ?? '' });
}

function Recent({ home, categories }: WidgetContext) {
  const { t, settings } = useSettings();
  if (home.recent.length === 0) {
    return <p className="muted widget-empty">{t('home.recent.empty')}</p>;
  }
  return (
    <ul className="moves">
      {home.recent.map((move) => {
        const { transaction } = move;
        const day = relativeDay(transaction.occurredOn, home.today);
        const category = transaction.categoryId
          ? categories.get(transaction.categoryId)
          : undefined;
        return (
          <li key={transaction.id}>
            <span className="move-day money">
              {day === 'today'
                ? t('home.today')
                : day === 'yesterday'
                  ? t('home.yesterday')
                  : formatDate(transaction.occurredOn, settings.locale)}
            </span>
            <span
              className="move-bar"
              style={{ background: category?.color ?? 'var(--color-border)' }}
              aria-hidden="true"
            />
            <span className="move-text">
              <span className="move-description">
                {transaction.description || t('transactions.noDescription')}
              </span>
              <span className="muted move-reason">{reasonText(move, t)}</span>
            </span>
            <Money cents={transaction.amountCents} className="move-amount" signed />
          </li>
        );
      })}
    </ul>
  );
}

function whenText(date: string, today: string, range: DateRange, locale: string, t: Translate) {
  if (date >= range.end) {
    return t('home.upcoming.expected', { month: formatMonthName(date, locale) });
  }
  const days = daysBetween(today, date);
  if (days <= 0) {
    return t('widget.upcoming.today');
  }
  if (days === 1) {
    return t('widget.upcoming.tomorrow');
  }
  return t('widget.upcoming.inDays', { count: days });
}

function Upcoming({ home, range }: WidgetContext) {
  const { t, settings } = useSettings();
  if (home.upcoming.length === 0) {
    return <p className="muted widget-empty">{t('home.upcoming.empty')}</p>;
  }
  return (
    <ol className="coming">
      {home.upcoming.map((entry) => (
        <li key={`${entry.source.id}-${entry.date}`}>
          <span className="coming-day">{dayOfMonth(entry.date)}</span>
          <span className="coming-text">
            {entry.source.description}
            <span className="muted">
              {whenText(entry.date, home.today, range, settings.locale, t)}
            </span>
          </span>
          <Money cents={entry.amountCents} className="coming-value" signed />
        </li>
      ))}
    </ol>
  );
}

function Comparison({ home, categories, range }: WidgetContext) {
  const { t, settings } = useSettings();
  const changes = [...home.categoryChanges]
    .sort(
      (a, b) => Math.max(b.totalCents, b.previousCents) - Math.max(a.totalCents, a.previousCents),
    )
    .slice(0, comparisonLimit);
  if (changes.length === 0 || changes.every((change) => change.ratio === null)) {
    return <p className="muted widget-empty">{t('close.noPrevious')}</p>;
  }
  const largest = Math.max(
    ...changes.flatMap((change) => [change.totalCents, change.previousCents]),
  );
  const width = (cents: number) => `${(cents / largest) * 100}%`;
  return (
    <>
      <ul className="compare-bars">
        {changes.map((change) => (
          <li key={change.categoryId ?? 'none'}>
            <span className="compare-name">
              {(change.categoryId && categories.get(change.categoryId)?.name) || t('category.none')}
            </span>
            <span className="compare-track" aria-hidden="true">
              <span className="compare-previous" style={{ width: width(change.previousCents) }} />
              <span
                className="compare-current"
                style={{
                  width: width(change.totalCents),
                  background: colorOf(categories, change.categoryId),
                }}
              />
            </span>
            <span
              className="compare-delta money"
              data-up={change.ratio !== null && change.ratio > 0.15 ? true : undefined}
            >
              {deltaText(change, t) || '—'}
            </span>
          </li>
        ))}
      </ul>
      <p className="muted widget-note">
        {t(home.isCurrent ? 'widget.comparison.legend' : 'widget.comparison.legendPast', {
          previous: formatMonthName(home.previousRange.start, settings.locale),
          current: formatMonthName(range.start, settings.locale),
        })}
      </p>
    </>
  );
}

function CardStatementLine({ statement }: { statement: CardSummary }) {
  const { t, settings } = useSettings();
  const rawUsage =
    statement.limitCents === null ? null : limitUsage(statement.totalCents, statement.limitCents);
  const usage = rawUsage === null ? null : Math.min(1, rawUsage);
  return (
    <div className="card-statement">
      <div className="account-line">
        <span className="muted">{t('card.openStatement')}</span>
        <Money cents={statement.totalCents} className="card-total" />
      </div>
      {usage !== null && (
        <div
          className="card-limit"
          role="meter"
          aria-label={t('card.limitUsed')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(usage * 100)}
        >
          <span
            className={rawUsage !== null && rawUsage > 1 ? 'over-limit' : undefined}
            style={{ width: `${usage * 100}%` }}
          />
        </div>
      )}
      <p className="muted card-meta">
        {statement.dueOn
          ? t('card.dueOn', { date: formatDate(statement.dueOn, settings.locale) })
          : t('card.closesOn', { date: formatDate(statement.range.end, settings.locale) })}
      </p>
    </div>
  );
}

function Accounts() {
  const { t } = useSettings();
  const { data: accounts = [] } = useAccounts();
  const statements = useCardStatements();
  const { data: balances } = useAccountBalances();
  const active = accounts.filter((account) => !account.archivedAt);
  const balanceOf = (id: string) => balances?.get(id) ?? 0;
  const held = active.filter((account) => account.kind !== 'credit_card');
  const total = held
    .filter((account) => account.includeInTotal)
    .reduce((sum, account) => sum + balanceOf(account.id), 0);
  const largest = Math.max(1, ...held.map((account) => Math.abs(balanceOf(account.id))));
  return (
    <>
      {balances && held.length > 0 && <Money cents={total} className="widget-big" />}
      <ul className="account-list">
        {active.map((account) => {
          const statement = statements.get(account.id);
          const card = account.kind === 'credit_card';
          return (
            <li key={account.id}>
              <div className="account-line">
                <Icon name={account.kind} />
                {account.name}
                {card || !balances ? (
                  <span className="muted account-trailing">
                    {t(`account.kind.${account.kind}`)}
                  </span>
                ) : (
                  <span className="account-trailing">
                    <Money cents={balanceOf(account.id)} />
                  </span>
                )}
              </div>
              {!card && balances && (
                <span className="account-share" aria-hidden="true">
                  <span
                    style={{
                      width: `${(Math.abs(balanceOf(account.id)) / largest) * 100}%`,
                      background: account.color ?? 'var(--color-accent)',
                    }}
                  />
                </span>
              )}
              {statement && <CardStatementLine statement={statement} />}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Biggest({ home, categories }: WidgetContext) {
  const { t, settings } = useSettings();
  if (home.biggest.length === 0) {
    return <p className="muted widget-empty">{t('dashboard.noExpenses')}</p>;
  }
  return (
    <ol className="biggest">
      {home.biggest.map((transaction, index) => (
        <li key={transaction.id}>
          <span className="biggest-rank money">{index + 1}</span>
          <span
            className="biggest-dot"
            aria-hidden="true"
            style={{ background: colorOf(categories, transaction.categoryId) }}
          />
          <span className="biggest-name">
            {transaction.description || t('transactions.noDescription')}
          </span>
          <span className="muted biggest-date">
            {formatDate(transaction.occurredOn, settings.locale)}
          </span>
          <Money cents={Math.abs(transaction.amountCents)} className="biggest-value" />
        </li>
      ))}
    </ol>
  );
}

const widgetViews: Record<DashboardWidget, (context: WidgetContext) => ReactNode> = {
  byCategory: ByCategory,
  recent: Recent,
  upcoming: Upcoming,
  comparison: Comparison,
  accounts: Accounts,
  biggest: Biggest,
};

export function Widget({
  id,
  size,
  context,
  editing,
  isFirst,
  isLast,
  link,
  onMove,
  onRemove,
  onResize,
  dragState,
  gripHandlers,
}: {
  id: DashboardWidget;
  size: WidgetSize;
  context: WidgetContext;
  editing: boolean;
  isFirst: boolean;
  isLast: boolean;
  link: { label: string; run: () => void } | null;
  onMove: (offset: -1 | 1) => void;
  onRemove: () => void;
  onResize: (size: WidgetSize) => void;
  dragState?: 'dragging' | 'target' | undefined;
  gripHandlers?: HTMLAttributes<HTMLSpanElement>;
}) {
  const { t, settings } = useSettings();
  const View = widgetViews[id];
  const name = widgetTitle(id, context, t, settings.locale);

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (!editing || !event.altKey || event.target !== event.currentTarget) {
      return;
    }
    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      onMove(-1);
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      onMove(1);
    }
  }

  return (
    <section
      className="panel widget"
      aria-label={name}
      data-size={size}
      data-editing={editing || undefined}
      data-drag={dragState}
      data-widget={id}
      tabIndex={editing ? 0 : undefined}
      onKeyDown={onKeyDown}
    >
      <div className="widget-head">
        {editing && (
          <span className="widget-grip" title={t('widget.drag')} {...gripHandlers}>
            <GripVertical size={14} aria-hidden="true" />
          </span>
        )}
        <h2 className="widget-title">{name}</h2>
        {editing ? (
          <div className="widget-tools">
            <div className="widget-sizes" role="radiogroup" aria-label={t('widget.size')}>
              {widgetSizes.map((option) => (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={option === size}
                  aria-label={t(`widget.size.${option}`)}
                  onClick={() => onResize(option)}
                >
                  {t(`widget.size.${option}.short`)}
                </button>
              ))}
            </div>
            <button
              className="icon-button"
              type="button"
              aria-label={t('widget.moveBefore', { name })}
              disabled={isFirst}
              onClick={() => onMove(-1)}
            >
              <ChevronLeft size={14} aria-hidden="true" />
            </button>
            <button
              className="icon-button"
              type="button"
              aria-label={t('widget.moveAfter', { name })}
              disabled={isLast}
              onClick={() => onMove(1)}
            >
              <ChevronRight size={14} aria-hidden="true" />
            </button>
            <button
              className="icon-button"
              type="button"
              aria-label={t('widget.remove', { name })}
              onClick={onRemove}
            >
              <Minus size={14} aria-hidden="true" />
            </button>
          </div>
        ) : (
          link && (
            <button className="link-button widget-link" type="button" onClick={link.run}>
              {link.label}
            </button>
          )
        )}
      </div>
      <View {...context} />
    </section>
  );
}
