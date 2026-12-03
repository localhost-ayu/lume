import { toIsoDate } from '@lume/core';
import {
  dashboardWidgets,
  FlowBand,
  Money,
  moveItem,
  placeItem,
  toggleItem,
  useCategoryLookup,
  useMonthSummary,
  usePendingMonthClose,
  useSettings,
  type DashboardWidget,
} from '@lume/ui';
import type { DateRange } from '@lume/core';
import { CalendarCheck, ChevronLeft, ChevronRight, Plus, SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import { formatDate, formatMonth, shortcutLabel } from '../../format';
import type { MonthNavigation } from '../../shell/screen';
import { CategoryLabel } from '../CategoryLabel';
import { Greeting } from './Greeting';
import { Widget } from './Widgets';

const recentLimit = 8;

function widgetAt(x: number, y: number): DashboardWidget | null {
  const element = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-widget]');
  return (element?.dataset.widget as DashboardWidget | undefined) ?? null;
}

type DashboardProps = {
  month: MonthNavigation;
  onSeeAll: () => void;
  onQuickAdd: () => void;
  onCloseMonth: (range: DateRange) => void;
  onOpenInbox: () => void;
};

export function DashboardDesktop({
  month,
  onSeeAll,
  onQuickAdd,
  onCloseMonth,
  onOpenInbox,
}: DashboardProps) {
  const pendingMonth = usePendingMonthClose();
  const { t, settings, update } = useSettings();
  const { summary, transactions, loading, error } = useMonthSummary(month.range);
  const { byId } = useCategoryLookup();
  const [customizing, setCustomizing] = useState(false);
  const [dragged, setDragged] = useState<DashboardWidget | null>(null);
  const [dropTarget, setDropTarget] = useState<DashboardWidget | null>(null);
  const widgets = settings.dashboardWidgets;
  const hiddenWidgets = dashboardWidgets.filter((id) => !widgets.includes(id));
  const widgetContext = { range: month.range, summary, categories: byId, onOpenInbox };
  const today = toIsoDate(new Date());
  const elapsedDays = summary.daily.filter((day) => day.date <= today).length;
  const isEmpty = !loading && summary.transactionCount === 0;

  return (
    <div className="page">
      <Greeting />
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
        <button
          className="button push"
          data-variant="ghost"
          type="button"
          aria-pressed={customizing}
          onClick={() => setCustomizing((value) => !value)}
        >
          <SlidersHorizontal size={16} aria-hidden="true" />
          {customizing ? t('widget.done') : t('widget.customize')}
        </button>
        <button className="button" data-variant="primary" type="button" onClick={onQuickAdd}>
          <Plus size={16} aria-hidden="true" />
          {t('command.quickAdd')}
          <span className="kbd">{shortcutLabel(settings.shortcuts.quickAdd)}</span>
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
              <p className="muted">
                {t('dashboard.empty.body', {
                  shortcut: shortcutLabel(settings.shortcuts.quickAdd),
                })}
              </p>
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
                  return (
                    <div className="tx-row" key={transaction.id}>
                      <span className="tx-date">
                        {formatDate(transaction.occurredOn, settings.locale)}
                      </span>
                      <span className="tx-description">
                        {transaction.description || t('transactions.noDescription')}
                      </span>
                      <span className="tx-category">
                        <CategoryLabel transaction={transaction} categories={byId} />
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
          {widgets.map((id, index) => (
            <Widget
              key={id}
              id={id}
              context={widgetContext}
              editing={customizing}
              isFirst={index === 0}
              isLast={index === widgets.length - 1}
              onMove={(offset) => void update('dashboardWidgets', moveItem(widgets, id, offset))}
              onHide={() => void update('dashboardWidgets', toggleItem(widgets, id))}
              dragState={dragged === id ? 'dragging' : dropTarget === id ? 'target' : undefined}
              gripHandlers={{
                onPointerDown: (event) => {
                  event.currentTarget.setPointerCapture(event.pointerId);
                  setDragged(id);
                },
                onPointerMove: (event) => {
                  if (dragged !== id) {
                    return;
                  }
                  const target = widgetAt(event.clientX, event.clientY);
                  setDropTarget(target && target !== id ? target : null);
                },
                onPointerUp: () => {
                  if (dragged === id && dropTarget) {
                    void update('dashboardWidgets', placeItem(widgets, id, dropTarget));
                  }
                  setDragged(null);
                  setDropTarget(null);
                },
                onPointerCancel: () => {
                  setDragged(null);
                  setDropTarget(null);
                },
              }}
            />
          ))}
          {customizing && hiddenWidgets.length > 0 && (
            <section className="widget-hidden" aria-label={t('widget.hidden')}>
              <h2 className="panel-title">{t('widget.hidden')}</h2>
              {hiddenWidgets.map((id) => (
                <button
                  key={id}
                  className="button"
                  data-variant="ghost"
                  type="button"
                  onClick={() => void update('dashboardWidgets', toggleItem(widgets, id))}
                >
                  <Plus size={14} aria-hidden="true" />
                  {t(`widget.${id}`)}
                </button>
              ))}
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
