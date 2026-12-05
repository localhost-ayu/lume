import type { DashboardWidget } from '@lume/ui';
import { formatMonthName } from '../../format';
import type { Translate, WidgetContext } from './Widgets';

export function widgetTitle(
  id: DashboardWidget,
  context: WidgetContext,
  t: Translate,
  locale: string,
) {
  return id === 'comparison'
    ? t('widget.comparison.title', {
        month: formatMonthName(context.home.previousRange.start, locale),
      })
    : t(`widget.${id}`);
}
