import { describe, expect, it } from 'vitest';
import {
  categoryReason,
  proposeLearnedRules,
  ruleMatches,
  suggestForRow,
  type CategorizeContext,
  type CategoryRule,
} from './categorize';
import type { CategoryKind } from './categories';

const kinds: Record<string, CategoryKind> = {
  food: 'expense',
  transport: 'expense',
  leisure: 'expense',
  salary: 'income',
};

function context(overrides: Partial<CategorizeContext> = {}): CategorizeContext {
  return {
    rules: [],
    memory: [],
    categoryKind: (id) => kinds[id],
    categoryIdByKey: (key) => (key in kinds ? key : undefined),
    ...overrides,
  };
}

function rule(overrides: Partial<CategoryRule>): CategoryRule {
  return {
    id: 'r1',
    categoryId: 'leisure',
    matchField: 'merchant_key',
    matchType: 'contains',
    pattern: 'ifood',
    priority: 0,
    origin: 'user',
    enabled: true,
    ...overrides,
  };
}

const ifood = {
  description: 'IFOOD *IFD*RESTAURANTE',
  merchantKey: 'ifood restaurante',
  amountCents: -3290,
};

describe('heuristics on bank transfers', () => {
  const pix = (name: string) => ({
    description: `Transferência enviada pelo Pix - ${name} - •••.123.456-•• - MERCADO DE PAGAMENTOS IP`,
    merchantKey: 'pix para alguem',
    amountCents: -1000,
  });

  it('ignores the bank of who was paid', () => {
    expect(suggestForRow(pix('FULANA DE TAL'), context())).toBeNull();
    expect(suggestForRow(pix('RESTAURANTE EXEMPLO'), context())?.categoryId).toBe('food');
  });
});

describe('ruleMatches', () => {
  it.each([
    ['equals', 'ifood restaurante', true],
    ['equals', 'ifood', false],
    ['contains', 'restaurante', true],
    ['starts_with', 'ifood', true],
    ['starts_with', 'restaurante', false],
    ['regex', '^ifood\\s', true],
    ['regex', '([', false],
  ] as const)('%s %s → %s', (matchType, pattern, expected) => {
    expect(ruleMatches(rule({ matchType, pattern }), ifood)).toBe(expected);
  });

  it('matches descriptions without accents or case', () => {
    expect(ruleMatches(rule({ matchField: 'description', pattern: 'Restaurânte' }), ifood)).toBe(
      true,
    );
  });

  it('matches absolute amount ranges in cents', () => {
    const range = rule({ matchField: 'amount', matchType: 'range', pattern: '3000..3500' });
    expect(ruleMatches(range, ifood)).toBe(true);
    expect(ruleMatches({ ...range, pattern: '1..10' }, ifood)).toBe(false);
    expect(ruleMatches({ ...range, pattern: 'invalid' }, ifood)).toBe(false);
  });
});

describe('suggestForRow', () => {
  it('prefers user rules, by priority', () => {
    const rules = [
      rule({ id: 'low', categoryId: 'transport', priority: 1 }),
      rule({ id: 'high', categoryId: 'leisure', priority: 5 }),
    ];
    expect(suggestForRow(ifood, context({ rules }))).toEqual({
      categoryId: 'leisure',
      source: 'rule',
      detail: 'ifood',
      ruleId: 'high',
    });
  });

  it('uses learned rules after user rules', () => {
    const rules = [rule({ origin: 'learned', categoryId: 'transport' })];
    expect(suggestForRow(ifood, context({ rules }))?.source).toBe('learned');
  });

  it('ignores disabled rules and rules of the wrong kind', () => {
    const rules = [rule({ enabled: false }), rule({ categoryId: 'salary' })];
    expect(suggestForRow(ifood, context({ rules }))?.source).toBe('heuristic');
  });

  it('uses merchant memory when one category clearly wins', () => {
    const memory = [
      { merchantKey: 'ifood restaurante', categoryId: 'leisure', count: 4 },
      { merchantKey: 'ifood restaurante', categoryId: 'food', count: 2 },
    ];
    expect(suggestForRow(ifood, context({ memory }))).toEqual({
      categoryId: 'leisure',
      source: 'memory',
      detail: '4',
    });
  });

  it('skips memory without a clear winner or enough uses', () => {
    const tied = [
      { merchantKey: 'ifood restaurante', categoryId: 'leisure', count: 3 },
      { merchantKey: 'ifood restaurante', categoryId: 'food', count: 2 },
    ];
    expect(suggestForRow(ifood, context({ memory: tied }))?.source).toBe('heuristic');
    const once = [{ merchantKey: 'ifood restaurante', categoryId: 'leisure', count: 1 }];
    expect(suggestForRow(ifood, context({ memory: once }))?.source).toBe('heuristic');
  });

  it('falls back to built-in heuristics', () => {
    expect(suggestForRow(ifood, context())).toEqual({
      categoryId: 'food',
      source: 'heuristic',
      detail: 'ifood',
    });
  });

  it('returns null when nothing matches', () => {
    expect(
      suggestForRow({ description: 'xyz', merchantKey: 'xyz', amountCents: -100 }, context()),
    ).toBeNull();
  });
});

describe('proposeLearnedRules', () => {
  const correction = {
    merchantKey: 'ifood',
    suggestedCategoryId: 'food',
    finalCategoryId: 'leisure',
  };

  it('proposes a rule after two corrections to the same category', () => {
    expect(proposeLearnedRules([correction], [])).toEqual([]);
    expect(proposeLearnedRules([correction, correction], [])).toEqual([
      { merchantKey: 'ifood', categoryId: 'leisure', corrections: 2 },
    ]);
  });

  it('ignores confirmations and merchants already covered by a rule', () => {
    const confirmed = { ...correction, suggestedCategoryId: 'leisure' };
    expect(proposeLearnedRules([confirmed, confirmed], [])).toEqual([]);
    const covered = [rule({ matchType: 'equals', pattern: 'ifood' })];
    expect(proposeLearnedRules([correction, correction], covered)).toEqual([]);
  });
});

describe('categoryReason', () => {
  const suggestion = { categoryId: 'food', source: 'rule', detail: 'ifood' } as const;

  it('explains a category that matches the suggestion by its source', () => {
    expect(categoryReason('food', 'import', suggestion)).toBe('rule');
  });

  it('falls back to who chose it', () => {
    expect(categoryReason('leisure', 'manual', suggestion)).toBe('manual');
    expect(categoryReason('leisure', 'import', suggestion)).toBe('chosen');
    expect(categoryReason('leisure', 'import', null)).toBe('chosen');
  });

  it('has nothing to explain without a category', () => {
    expect(categoryReason(null, 'manual', null)).toBeNull();
  });
});
