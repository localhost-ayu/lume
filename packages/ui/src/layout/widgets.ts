import { knownUnique } from './list';

export type DashboardWidget =
  'byCategory' | 'recent' | 'upcoming' | 'comparison' | 'accounts' | 'biggest';

export const dashboardWidgets: readonly DashboardWidget[] = [
  'byCategory',
  'recent',
  'upcoming',
  'comparison',
  'accounts',
  'biggest',
];

export const defaultDashboardWidgets: DashboardWidget[] = ['byCategory', 'recent', 'upcoming'];

export type WidgetSize = 'small' | 'medium' | 'large';

export const widgetSizes: readonly WidgetSize[] = ['small', 'medium', 'large'];

export type WidgetSizes = Record<DashboardWidget, WidgetSize>;

export const defaultWidgetSizes: WidgetSizes = {
  byCategory: 'medium',
  recent: 'medium',
  upcoming: 'small',
  comparison: 'medium',
  accounts: 'small',
  biggest: 'small',
};

export type DashboardPreset = 'focus' | 'calm' | 'all';

export const dashboardPresets: Record<
  DashboardPreset,
  { widgets: DashboardWidget[]; sizes: Partial<WidgetSizes> }
> = {
  focus: {
    widgets: ['byCategory', 'recent', 'upcoming'],
    sizes: { byCategory: 'medium', recent: 'medium', upcoming: 'small' },
  },
  calm: {
    widgets: ['accounts', 'upcoming'],
    sizes: { accounts: 'medium', upcoming: 'medium' },
  },
  all: {
    widgets: ['byCategory', 'recent', 'upcoming', 'comparison', 'accounts', 'biggest'],
    sizes: {
      byCategory: 'medium',
      recent: 'medium',
      upcoming: 'small',
      comparison: 'small',
      accounts: 'small',
      biggest: 'medium',
    },
  },
};

export function normalizeWidgets(stored: unknown): DashboardWidget[] {
  const migrated = Array.isArray(stored)
    ? stored.map((item: unknown) => (item === 'inbox' ? 'recent' : item))
    : stored;
  return knownUnique(migrated, dashboardWidgets) ?? [...defaultDashboardWidgets];
}

export function normalizeWidgetSizes(stored: unknown): WidgetSizes {
  const sizes = { ...defaultWidgetSizes };
  if (stored && typeof stored === 'object') {
    for (const [id, size] of Object.entries(stored)) {
      if (
        dashboardWidgets.includes(id as DashboardWidget) &&
        widgetSizes.includes(size as WidgetSize)
      ) {
        sizes[id as DashboardWidget] = size as WidgetSize;
      }
    }
  }
  return sizes;
}

export function applyPreset(preset: DashboardPreset, sizes: WidgetSizes) {
  const chosen = dashboardPresets[preset];
  return { widgets: [...chosen.widgets], sizes: { ...sizes, ...chosen.sizes } };
}

export function matchingPreset(
  widgets: readonly DashboardWidget[],
  sizes: WidgetSizes,
): DashboardPreset | null {
  const found = (Object.keys(dashboardPresets) as DashboardPreset[]).find((preset) => {
    const chosen = dashboardPresets[preset];
    return (
      chosen.widgets.length === widgets.length &&
      chosen.widgets.every((id, index) => widgets[index] === id && chosen.sizes[id] === sizes[id])
    );
  });
  return found ?? null;
}
