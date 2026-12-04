import { describe, expect, it } from 'vitest';
import { moveItem, toggleItem } from './list';
import { defaultDashboardWidgets, normalizeWidgets } from './widgets';

describe('dashboard widgets', () => {
  it('uses the defaults until something is stored, and allows hiding all', () => {
    expect(normalizeWidgets(undefined)).toEqual(defaultDashboardWidgets);
    expect(normalizeWidgets([])).toEqual([]);
    expect(normalizeWidgets(['accounts', 'gone', 'accounts', 'upcoming'])).toEqual([
      'accounts',
      'upcoming',
    ]);
  });

  it('turns the old inbox widget into the recent moves, since the inbox is always on the home', () => {
    expect(normalizeWidgets(['byCategory', 'comparison', 'upcoming', 'inbox', 'accounts'])).toEqual(
      ['byCategory', 'comparison', 'upcoming', 'recent', 'accounts'],
    );
  });

  it('adds hidden widgets at the end and moves them', () => {
    expect(toggleItem(['recent'], 'accounts')).toEqual(['recent', 'accounts']);
    expect(toggleItem(['recent', 'accounts'], 'recent')).toEqual(['accounts']);
    expect(moveItem(['recent', 'accounts'], 'accounts', -1)).toEqual(['accounts', 'recent']);
  });
});
