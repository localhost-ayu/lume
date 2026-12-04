import { knownUnique } from './list';

export type DashboardWidget = 'byCategory' | 'recent' | 'upcoming' | 'comparison' | 'accounts';

export const dashboardWidgets: readonly DashboardWidget[] = [
  'byCategory',
  'recent',
  'upcoming',
  'comparison',
  'accounts',
];

export const defaultDashboardWidgets: DashboardWidget[] = ['byCategory', 'recent', 'upcoming'];

export function normalizeWidgets(stored: unknown): DashboardWidget[] {
  const migrated = Array.isArray(stored)
    ? stored.map((item: unknown) => (item === 'inbox' ? 'recent' : item))
    : stored;
  return knownUnique(migrated, dashboardWidgets) ?? [...defaultDashboardWidgets];
}
