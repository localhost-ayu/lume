import { describe, expect, it } from 'vitest';
import {
  defaultCategories,
  defaultHeuristics,
  mergeHeuristics,
  suggestCategory,
} from './categories';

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

  it('does not take a marketplace for a grocery store', () => {
    expect(suggestCategory('Mercado*Mercadolivre', 'expense')).toBeNull();
    expect(suggestCategory('Mercado Pago', 'expense')).toBeNull();
    expect(suggestCategory('Mercado do bairro', 'expense')?.categoryKey).toBe('food');
    expect(
      suggestCategory('Mercado Livre', 'expense', mergeHeuristics({ leisure: ['mercado livre'] }))
        ?.categoryKey,
    ).toBe('leisure');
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

describe('mergeHeuristics', () => {
  it('replaces the keywords of overridden categories only', () => {
    const merged = mergeHeuristics({ food: ['  Feira ', 'feira', 'Açougue', ''] });
    expect(merged.find((item) => item.categoryKey === 'food')?.keywords).toEqual([
      'feira',
      'acougue',
    ]);
    expect(merged.find((item) => item.categoryKey === 'transport')).toEqual(
      defaultHeuristics.find((item) => item.categoryKey === 'transport'),
    );
    expect(suggestCategory('Feira do bairro', 'expense', merged)?.categoryKey).toBe('food');
    expect(suggestCategory('iFood', 'expense', merged)).toBeNull();
  });
});
