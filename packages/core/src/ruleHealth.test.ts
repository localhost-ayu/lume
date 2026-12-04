import { describe, expect, it } from 'vitest';
import {
  checkKeywords,
  checkRule,
  needsReview,
  previewRule,
  ruleConfidence,
  type CategorizedRow,
} from './ruleHealth';

const row = (id: string, description: string, categoryId: string | null): CategorizedRow => ({
  id,
  description,
  merchantKey: description.toLowerCase(),
  amountCents: -1_000,
  categoryId,
});

const rule = {
  categoryId: 'food',
  matchField: 'description' as const,
  matchType: 'contains' as const,
  pattern: 'Padaria',
};

describe('rule health', () => {
  it('counts agreements and corrections, ignoring uncategorized rows', () => {
    const rows = [
      row('1', 'PADARIA PAO QUENTE', 'food'),
      row('2', 'Padaria Doce Lar', 'food'),
      row('3', 'PADARIA REAL', 'leisure'),
      row('4', 'padaria nova', null),
      row('5', 'UBER TRIP', 'transport'),
    ];
    expect(checkRule(rule, rows)).toEqual({ matched: 3, agreed: 2, corrected: 1 });
  });

  it('checks built-in keywords by whole word', () => {
    const rows = [
      row('1', 'IFOOD *RESTAURANTE', 'food'),
      row('2', 'Uber Trip', 'transport'),
      row('3', 'Uber Eats', 'food'),
    ];
    expect(checkKeywords(['ifood', 'eats'], 'food', rows)).toEqual({
      matched: 2,
      agreed: 2,
      corrected: 0,
    });
  });

  it.each([
    [{ matched: 0, agreed: 0, corrected: 0 }, 1],
    [{ matched: 42, agreed: 42, corrected: 0 }, 4],
    [{ matched: 5, agreed: 5, corrected: 0 }, 3],
    [{ matched: 10, agreed: 7, corrected: 3 }, 2],
    [{ matched: 4, agreed: 1, corrected: 3 }, 1],
    [{ matched: 40, agreed: 30, corrected: 10 }, 2],
  ])('rates %o as %i', (check, level) => {
    expect(ruleConfidence(check)).toBe(level);
  });

  it('asks for review only after repeated corrections', () => {
    expect(needsReview({ matched: 10, agreed: 9, corrected: 1 })).toBe(false);
    expect(needsReview({ matched: 20, agreed: 18, corrected: 2 })).toBe(false);
    expect(needsReview({ matched: 6, agreed: 3, corrected: 3 })).toBe(true);
  });

  it('previews which rows a new rule would move', () => {
    const rows = [
      row('1', 'PADARIA PAO QUENTE', null),
      row('2', 'Padaria Doce Lar', 'food'),
      row('3', 'Mercado', null),
    ];
    const preview = previewRule({ ...rule, matchType: 'starts_with' }, rows);
    expect(preview.matches.map((item) => item.id)).toEqual(['1', '2']);
    expect(preview.toChange.map((item) => item.id)).toEqual(['1']);
  });
});
