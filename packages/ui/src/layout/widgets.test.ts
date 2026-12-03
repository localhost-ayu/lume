import { describe, expect, it } from 'vitest';
import { moveItem, toggleItem } from './list';
import { defaultDashboardWidgets, normalizeWidgets } from './widgets';

describe('dashboard widgets', () => {
  it('uses the defaults until something is stored, and allows hiding all', () => {
    expect(normalizeWidgets(undefined)).toEqual(defaultDashboardWidgets);
    expect(normalizeWidgets([])).toEqual([]);
    expect(normalizeWidgets(['inbox', 'gone', 'inbox', 'accounts'])).toEqual(['inbox', 'accounts']);
  });

  it('adds hidden widgets at the end and moves them', () => {
    expect(toggleItem(['inbox'], 'accounts')).toEqual(['inbox', 'accounts']);
    expect(toggleItem(['inbox', 'accounts'], 'inbox')).toEqual(['accounts']);
    expect(moveItem(['inbox', 'accounts'], 'accounts', -1)).toEqual(['accounts', 'inbox']);
  });
});
