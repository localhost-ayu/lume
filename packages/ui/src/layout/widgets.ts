import { knownUnique } from './list';

export type DashboardWidget = 'byCategory' | 'comparison' | 'upcoming' | 'inbox' | 'accounts';

export const dashboardWidgets: readonly DashboardWidget[] = [
  'byCategory',
  'comparison',
  'upcoming',
  'inbox',
  'accounts',
];

export const defaultDashboardWidgets: DashboardWidget[] = [...dashboardWidgets];

export function normalizeWidgets(stored: unknown): DashboardWidget[] {
  return knownUnique(stored, dashboardWidgets) ?? [...defaultDashboardWidgets];
}
