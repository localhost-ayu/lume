import { describe, expect, it } from 'vitest';
import {
  bubbleLayout,
  bubbleRadius,
  mergeSuggestions,
  pairKey,
  tagStories,
  type TaggedTransaction,
} from './tagStories';

function row(
  tagId: string,
  transactionId: string,
  amountCents: number,
  occurredOn = '2026-11-12',
  categoryId: string | null = 'food',
): TaggedTransaction {
  return { tagId, transactionId, amountCents, occurredOn, categoryId, description: transactionId };
}

describe('tagStories', () => {
  it('sums what left, splits it by category and keeps the latest four', () => {
    const rows = [
      row('trip', 'a', -130000, '2026-11-12', 'home'),
      row('trip', 'b', -18640, '2026-11-13'),
      row('trip', 'c', -52000, '2026-11-14', 'car'),
      row('trip', 'd', -22000, '2026-11-16'),
      row('trip', 'e', 5000, '2026-11-19'),
    ];
    const [story] = tagStories(['trip'], rows);
    expect(story).toMatchObject({
      spentCents: 222640,
      count: 5,
      firstOn: '2026-11-12',
      lastOn: '2026-11-19',
    });
    expect(story?.byCategory).toEqual([
      { categoryId: 'home', cents: 130000 },
      { categoryId: 'car', cents: 52000 },
      { categoryId: 'food', cents: 40640 },
    ]);
    expect(story?.latest.map((item) => item.transactionId)).toEqual(['e', 'd', 'c', 'b']);
  });

  it('returns an empty story for an unused tag', () => {
    expect(tagStories(['empty'], [])[0]).toMatchObject({ count: 0, spentCents: 0, firstOn: null });
  });
});

describe('mergeSuggestions', () => {
  it('suggests folding the smaller tag into the bigger when they share three transactions', () => {
    const rows = ['a', 'b', 'c'].flatMap((id) => [row('xmas', id, -1000), row('gifts', id, -1000)]);
    rows.push(row('gifts', 'd', -50000));
    const stories = tagStories(['xmas', 'gifts'], rows);
    expect(mergeSuggestions(stories, rows)).toEqual([
      { sourceId: 'xmas', targetId: 'gifts', together: 3 },
    ]);
    expect(mergeSuggestions(stories, rows, new Set([pairKey('xmas', 'gifts')]))).toEqual([]);
  });

  it('stays quiet below three shared transactions', () => {
    const rows = ['a', 'b'].flatMap((id) => [row('x', id, -1), row('y', id, -1)]);
    expect(mergeSuggestions(tagStories(['x', 'y'], rows), rows)).toEqual([]);
  });
});

describe('bubbleLayout', () => {
  it('grows bubbles with spending', () => {
    expect(bubbleRadius(0)).toBe(26);
    expect(bubbleRadius(342000)).toBeCloseTo(109.6, 1);
  });

  it('places every bubble inside the field without overlaps', () => {
    const radii = [110, 92, 68, 62, 58, 55].map(Number);
    const bubbles = bubbleLayout(radii, 680, 420);
    for (const [index, bubble] of bubbles.entries()) {
      expect(bubble.x - bubble.r).toBeGreaterThanOrEqual(0);
      expect(bubble.x + bubble.r).toBeLessThanOrEqual(680);
      expect(bubble.y - bubble.r).toBeGreaterThanOrEqual(0);
      expect(bubble.y + bubble.r).toBeLessThanOrEqual(420);
      for (const other of bubbles.slice(index + 1)) {
        expect(Math.hypot(bubble.x - other.x, bubble.y - other.y)).toBeGreaterThanOrEqual(
          bubble.r + other.r,
        );
      }
    }
  });
});
