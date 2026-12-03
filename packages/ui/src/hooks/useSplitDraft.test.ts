import { describe, expect, it } from 'vitest';
import { readSplitDraft } from './useSplitDraft';

const rows = (...items: [string, string][]) =>
  items.map(([categoryId, amount], index) => ({ key: index, categoryId, amount }));

describe('readSplitDraft', () => {
  it('signs the parts like the total and reports what is left', () => {
    const draft = readSplitDraft(rows(['food', '60,00'], ['home', '30']), -10000);
    expect(draft.parts).toEqual([
      { categoryId: 'food', amountCents: -6000 },
      { categoryId: 'home', amountCents: -3000 },
    ]);
    expect(draft.remainingCents).toBe(-1000);
    expect(draft.problem).toBe('mismatch');
  });

  it('is valid when the parts add up', () => {
    expect(
      readSplitDraft(rows(['salary', '4000'], ['freelance', '800']), 480000).problem,
    ).toBeNull();
  });

  it('flags amounts it cannot read', () => {
    expect(readSplitDraft(rows(['food', 'abc'], ['home', '100']), -10000).problem).toBe(
      'invalid-amount',
    );
  });

  it('asks for a category on every part', () => {
    expect(readSplitDraft(rows(['food', '50'], ['', '50']), -10000).problem).toBe(
      'missing-category',
    );
  });
});
