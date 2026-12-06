import type { DateRange } from '@lume/core';
import {
  applyPreset,
  dashboardPresets,
  dashboardWidgets,
  matchingPreset,
  moveItem,
  placeItem,
  toggleItem,
  useCategoryLookup,
  useDelayedFlag,
  useHome,
  useSettings,
  type DashboardPreset,
  type DashboardWidget,
  type WidgetSizes,
} from '@lume/ui';
import { ChevronLeft, ChevronRight, LayoutGrid, Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { formatMonthHeading, formatPeriod, shortcutLabel } from '../../format';
import type { MonthNavigation, Screen } from '../../shell/screen';
import { useToast } from '../../shell/useToast';
import { HomeHero } from './HomeHero';
import { InboxPanel } from './InboxPanel';
import { Widget } from './Widgets';
import { widgetTitle } from './widgetTitle';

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
  onBalances: (accountIds: string[]) => void;
  onNavigate: (screen: Screen) => void;
};

export function DashboardDesktop({
  month,
  onSeeAll,
  onQuickAdd,
  onOpenPalette,
  onCloseMonth,
  onOpenInbox,
  onBalances,
  onNavigate,
}: DashboardProps) {
  const { t, settings, update } = useSettings();
  const home = useHome(month.range);
  const slow = useDelayedFlag(home.loading);
  const [loadedOnce, setLoadedOnce] = useState(false);
  if (!home.loading && !loadedOnce) {
    setLoadedOnce(true);
  }
  const { byId } = useCategoryLookup();
  const [customizing, setCustomizing] = useState(false);
  const [dragged, setDragged] = useState<DashboardWidget | null>(null);
  const [dropTarget, setDropTarget] = useState<DashboardWidget | null>(null);
  const toast = useToast();
  const widgets = settings.dashboardWidgets;
  const sizes = settings.dashboardSizes;
  const activePreset = matchingPreset(widgets, sizes);
  const hiddenWidgets = dashboardWidgets.filter((id) => !widgets.includes(id));
  const widgetContext = { range: month.range, categories: byId, home };
  const links: Record<DashboardWidget, { label: string; run: () => void } | null> = {
    byCategory: { label: t('widget.link.reports'), run: () => onNavigate('reports') },
    recent: { label: t('home.seeAll'), run: onSeeAll },
    upcoming: { label: t('widget.link.all'), run: () => onNavigate('recurrences') },
    comparison: {
      label: t('widget.link.close'),
      run: () => onCloseMonth(home.previousRange),
    },
    accounts: { label: t('widget.link.accounts'), run: () => onNavigate('accounts') },
    biggest: { label: t('widget.link.see'), run: onSeeAll },
  };

  async function saveLayout(layout: { widgets: DashboardWidget[]; sizes: WidgetSizes }) {
    await update('dashboardWidgets', layout.widgets);
    await update('dashboardSizes', layout.sizes);
  }

  function removeWidget(id: DashboardWidget) {
    const before = widgets;
    void update('dashboardWidgets', toggleItem(widgets, id));
    toast({
      message: t('widget.removed', { name: widgetTitle(id, widgetContext, t, settings.locale) }),
      action: { label: t('toast.undo'), run: () => update('dashboardWidgets', before) },
    });
  }

  const period = formatPeriod(month.range, settings.locale);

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
          {period && <span className="muted home-period">{period}</span>}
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

      {slow || !loadedOnce ? (
        slow && <HomeSkeleton label={t('home.loading')} />
      ) : (
        <>
          <div className="home-top">
            <HomeHero home={home} range={month.range} onBalances={onBalances} />
            <InboxPanel inbox={home.inbox} onOpenInbox={onOpenInbox} onCloseMonth={onCloseMonth} />
          </div>

          <div className="home-widgets-head">
            {customizing && (
              <div className="widget-presets" role="radiogroup" aria-label={t('widget.presets')}>
                {(Object.keys(dashboardPresets) as DashboardPreset[]).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    role="radio"
                    aria-checked={activePreset === preset}
                    onClick={() => void saveLayout(applyPreset(preset, sizes))}
                  >
                    {t(`widget.preset.${preset}`)}
                  </button>
                ))}
              </div>
            )}
            <button
              className="button"
              data-variant={customizing ? 'primary' : 'ghost'}
              type="button"
              aria-pressed={customizing}
              onClick={() => setCustomizing((value) => !value)}
            >
              <LayoutGrid size={16} aria-hidden="true" />
              {customizing ? t('widget.done') : t('widget.customize')}
            </button>
          </div>

          {customizing && (
            <section className="widget-tray" aria-label={t('widget.hidden')}>
              <span className="muted">{t('widget.hidden')}</span>
              {hiddenWidgets.length === 0 ? (
                <span className="muted">{t('widget.allShown')}</span>
              ) : (
                hiddenWidgets.map((id) => (
                  <button
                    key={id}
                    className="widget-tray-item"
                    type="button"
                    onClick={() => void update('dashboardWidgets', [...widgets, id])}
                  >
                    <Plus size={14} aria-hidden="true" />
                    {widgetTitle(id, widgetContext, t, settings.locale)}
                  </button>
                ))
              )}
            </section>
          )}

          <div className="home-widgets">
            {widgets.map((id, index) => (
              <Widget
                key={id}
                id={id}
                size={sizes[id]}
                context={widgetContext}
                editing={customizing}
                isFirst={index === 0}
                isLast={index === widgets.length - 1}
                link={links[id]}
                onMove={(offset) => void update('dashboardWidgets', moveItem(widgets, id, offset))}
                onRemove={() => removeWidget(id)}
                onResize={(size) => void update('dashboardSizes', { ...sizes, [id]: size })}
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
          </div>

          <p className="muted widget-footnote">
            {t(customizing ? 'widget.footnote.editing' : 'widget.footnote')}
          </p>
        </>
      )}
    </div>
  );
}

function HomeSkeleton({ label }: { label: string }) {
  return (
    <div className="home-skeleton" aria-busy="true" aria-label={label}>
      <div className="home-skeleton-top">
        <div className="home-skeleton-main">
          <div className="skeleton" style={{ width: 140, height: 14 }} />
          <div className="skeleton" style={{ width: 280, height: 56 }} />
          <div className="skeleton" style={{ height: 160 }} />
        </div>
        <div className="home-skeleton-side">
          <div className="skeleton" style={{ width: 110, height: 14 }} />
          <div className="skeleton" style={{ height: 52 }} />
          <div className="skeleton" style={{ height: 52 }} />
          <div className="skeleton" style={{ height: 52 }} />
        </div>
      </div>
      <div className="skeleton" style={{ height: 44 }} />
      <div className="skeleton" style={{ height: 44, width: '92%' }} />
      <div className="skeleton" style={{ height: 44, width: '84%' }} />
    </div>
  );
}
