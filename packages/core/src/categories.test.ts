import { describe, expect, it } from 'vitest';
import { defaultCategories, defaultHeuristics, suggestCategory } from './categories';

describe('suggestCategory', () => {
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
    expect(suggestCategory(description, 'expense')?.categoryKey).toBe(key);
  });

  it('reports the keyword that matched', () => {
    expect(suggestCategory('IFOOD *Restaurante', 'expense')).toEqual({
      categoryKey: 'food',
      keyword: 'ifood',
    });
  });

  it('suggests income categories only for income', () => {
    expect(suggestCategory('salário', 'income')?.categoryKey).toBe('salary');
    expect(suggestCategory('salário', 'expense')).toBeNull();
    expect(suggestCategory('ifood', 'income')).toBeNull();
  });

  it('matches short keywords only as whole words', () => {
    expect(suggestCategory('loja 990', 'expense')).toBeNull();
    expect(suggestCategory('barbearia', 'expense')).toBeNull();
  });

  it('returns null when nothing matches', () => {
    expect(suggestCategory('', 'expense')).toBeNull();
    expect(suggestCategory('presente da Ana', 'expense')).toBeNull();
  });

  it('only references categories that exist', () => {
    const keys = new Set(defaultCategories.map((category) => category.key));
    for (const heuristic of defaultHeuristics) {
      expect(keys.has(heuristic.categoryKey)).toBe(true);
    }
  });
});
