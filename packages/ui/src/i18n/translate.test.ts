import { defaultCategories } from '@lume/core';
import { describe, expect, it } from 'vitest';
import { createTranslator, defaultCategoryNames, locales } from './translate';

describe('createTranslator', () => {
  it('interpolates values and keeps unknown placeholders', () => {
    const t = createTranslator('pt-BR');
    expect(t('onboarding.step', { current: 1, total: 3 })).toBe('Passo 1 de 3');
    expect(t('onboarding.step', { current: 1 })).toBe('Passo 1 de {total}');
    expect(createTranslator('en')('nav.home')).toBe('Home');
  });

  it('never uses empty messages', () => {
    for (const locale of locales) {
      const t = createTranslator(locale);
      expect(t('app.loading').length).toBeGreaterThan(0);
    }
  });
});

describe('defaultCategoryNames', () => {
  it.each(locales)('names every default category in %s', (locale) => {
    const names = defaultCategoryNames(locale);
    for (const category of defaultCategories) {
      expect(names[category.key]).toBeTruthy();
    }
    expect(Object.keys(names)).toHaveLength(defaultCategories.length);
  });
});
