import { describe, expect, it } from 'vitest';
import { defaultCategories, defaultHeuristics, suggestCategoryKey } from './categories';

describe('suggestCategoryKey', () => {
  it.each([
    ['ifood', 'food'],
    ['IFOOD *Restaurante', 'food'],
    ['Padaria São João', 'food'],
    ['uber', 'transport'],
    ['99 corrida', 'transport'],
    ['Farmácia', 'health'],
    ['aluguel dezembro', 'housing'],
    ['Netflix', 'leisure'],
  ])('suggests an expense category for %s', (description, key) => {
    expect(suggestCategoryKey(description, 'expense')).toBe(key);
  });

  it('suggests income categories only for income', () => {
    expect(suggestCategoryKey('salário', 'income')).toBe('salary');
    expect(suggestCategoryKey('salário', 'expense')).toBeNull();
    expect(suggestCategoryKey('ifood', 'income')).toBeNull();
  });

  it('matches short keywords only as whole words', () => {
    expect(suggestCategoryKey('loja 990', 'expense')).toBeNull();
    expect(suggestCategoryKey('barbearia', 'expense')).toBeNull();
  });

  it('returns null when nothing matches', () => {
    expect(suggestCategoryKey('', 'expense')).toBeNull();
    expect(suggestCategoryKey('presente da Ana', 'expense')).toBeNull();
  });

  it('only references categories that exist', () => {
    const keys = new Set(defaultCategories.map((category) => category.key));
    for (const heuristic of defaultHeuristics) {
      expect(keys.has(heuristic.categoryKey)).toBe(true);
    }
  });
});
