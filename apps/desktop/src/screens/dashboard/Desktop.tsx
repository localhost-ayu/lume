import type { DateRange } from '@lume/core';
import {
  dashboardWidgets,
  moveItem,
  placeItem,
  toggleItem,
  useCategoryLookup,
  useHome,
  useSettings,
  type DashboardWidget,
} from '@lume/ui';
import { ChevronLeft, ChevronRight, Plus, Search, SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import { formatMonthHeading, shortcutLabel } from '../../format';
import type { MonthNavigation } from '../../shell/screen';
import { HomeHero } from './HomeHero';
import { InboxPanel } from './InboxPanel';
import { Widget } from './Widgets';

function widgetAt(x: number, y: number): DashboardWidget | null {
  const element = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-widget]');
  return (element?.dataset.widget as DashboardWidget | undefined) ?? null;
}

type DashboardProps = {
  month: MonthNavigation;
  onSeeAll: () => void;
  onQuickAdd: () => void;
  onOpenPalette: () => void;
  onCloseMonth: (range: DateRange) => void;
  onOpenInbox: () => void;
};

export function DashboardDesktop({
  month,
  onSeeAll,
  onQuickAdd,
  onOpenPalette,
  onCloseMonth,
  onOpenInbox,
}: DashboardProps) {
  const { t, settings, update } = useSettings();
  const home = useHome(month.range);
  const { byId } = useCategoryLookup();
  const [customizing, setCustomizing] = useState(false);
  const [dragged, setDragged] = useState<DashboardWidget | null>(null);
  const [dropTarget, setDropTarget] = useState<DashboardWidget | null>(null);
  const widgets = settings.dashboardWidgets;
  const hiddenWidgets = dashboardWidgets.filter((id) => !widgets.includes(id));
  const widgetContext = {
    range: month.range,
    summary: home.summary,
    categories: byId,
    home,
    onSeeAll,
  };

  return (
    <div className="page home">
      <header className="home-header">
        <div className="month-nav">
          <button
            className="icon-button"
            type="button"
            aria-label={t('dashboard.previousMonth')}
            onClick={month.previous}
          >
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <h1 className="home-month" aria-live="polite">
            {formatMonthHeading(month.range.start, home.today, settings.locale)}
          </h1>
          <button
            className="icon-button"
            type="button"
            aria-label={t('dashboard.nextMonth')}
            onClick={month.next}
          >
            <ChevronRight size={18} aria-hidden="true" />
          </button>
          {month.isCurrent ? (
            <span className="muted home-day">
              {t('home.dayOf', { day: home.dayCount, total: home.totalDays })}
            </span>
          ) : (
            <button className="link-button" type="button" onClick={month.reset}>
              {t('dashboard.currentMonth')}
            </button>
          )}
        </div>
        <button className="home-search" type="button" onClick={onOpenPalette}>
          <Search size={16} aria-hidden="true" />
          <span>{t('home.search')}</span>
          <span className="kbd">{shortcutLabel(settings.shortcuts.palette)}</span>
        </button>
        <button className="button" data-variant="ink" type="button" onClick={onQuickAdd}>
          <Plus size={16} aria-hidden="true" />
          {t('home.add')}
          <span className="kbd-inline money">{shortcutLabel(settings.shortcuts.quickAdd)}</span>
        </button>
      </header>

      {home.error ? <p className="error-text">{t('app.loadError')}</p> : null}

      <div className="home-top">
        <HomeHero home={home} range={month.range} />
        <InboxPanel inbox={home.inbox} onOpenInbox={onOpenInbox} onCloseMonth={onCloseMonth} />
      </div>

      <div className="home-widgets-head">
        <button
          className="button"
          data-variant="ghost"
          type="button"
          aria-pressed={customizing}
          onClick={() => setCustomizing((value) => !value)}
        >
          <SlidersHorizontal size={16} aria-hidden="true" />
          {customizing ? t('widget.done') : t('widget.customize')}
        </button>
      </div>

      <div className="home-widgets">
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
          <section className="panel widget widget-hidden" aria-label={t('widget.hidden')}>
            <h2 className="widget-title">{t('widget.hidden')}</h2>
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
      </div>
    </div>
  );
}
