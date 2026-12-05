import { describe, expect, it } from 'vitest';
import { moveItem, toggleItem } from './list';
import {
  applyPreset,
  defaultDashboardWidgets,
  defaultWidgetSizes,
  matchingPreset,
  normalizeWidgets,
  normalizeWidgetSizes,
} from './widgets';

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

  it('keeps known sizes and falls back to the defaults', () => {
    expect(normalizeWidgetSizes(undefined)).toEqual(defaultWidgetSizes);
    expect(normalizeWidgetSizes({ recent: 'large', gone: 'small', upcoming: 'huge' })).toEqual({
      ...defaultWidgetSizes,
      recent: 'large',
    });
  });

  it('applies a preset and recognizes it until something changes', () => {
    const calm = applyPreset('calm', defaultWidgetSizes);
    expect(calm.widgets).toEqual(['accounts', 'upcoming']);
    expect(calm.sizes.accounts).toBe('medium');
    expect(calm.sizes.recent).toBe(defaultWidgetSizes.recent);
    expect(matchingPreset(calm.widgets, calm.sizes)).toBe('calm');
    expect(matchingPreset(calm.widgets, { ...calm.sizes, accounts: 'large' })).toBeNull();
    expect(matchingPreset(['upcoming', 'accounts'], calm.sizes)).toBeNull();
    expect(matchingPreset(defaultDashboardWidgets, defaultWidgetSizes)).toBe('focus');
  });
});
