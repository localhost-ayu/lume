import { describe, expect, it } from 'vitest';
import { moveItem, placeItem, toggleItem } from './list';

describe('moveItem', () => {
  it('moves one step and stays inside the list', () => {
    expect(moveItem(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c']);
    expect(moveItem(['a', 'b', 'c'], 'c', 1)).toEqual(['a', 'b', 'c']);
  });
});

describe('placeItem', () => {
  it('takes the place of the target when dragged down', () => {
    expect(placeItem(['a', 'b', 'c', 'd'], 'a', 'c')).toEqual(['b', 'c', 'a', 'd']);
  });

  it('takes the place of the target when dragged up', () => {
    expect(placeItem(['a', 'b', 'c', 'd'], 'd', 'b')).toEqual(['a', 'd', 'b', 'c']);
  });

  it('keeps the order for unknown items or the same place', () => {
    expect(placeItem(['a', 'b'], 'a', 'a')).toEqual(['a', 'b']);
    expect(placeItem(['a', 'b'], 'x', 'a')).toEqual(['a', 'b']);
  });
});

describe('toggleItem', () => {
  it('adds at the end and removes', () => {
    expect(toggleItem(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggleItem(['a', 'b'], 'a')).toEqual(['b']);
  });
});
