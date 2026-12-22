import { describe, expect, it } from 'vitest';
import {
  binCounts,
  binWords,
  closestWord,
  editDistance,
  amountBins,
  filterSearch,
  matchedCents,
  nameWord,
  parseSearch,
  strongestFilter,
  suggestQuery,
  toggleWords,
  withoutWord,
  type SearchItem,
  type SearchVocabulary,
} from './search';

const vocabulary: SearchVocabulary = {
  categories: [
    { id: 'food', name: 'Alimentação' },
    { id: 'fun', name: 'Lazer' },
  ],
  accounts: [
    { id: 'cc', name: 'Conta corrente', kind: 'checking' },
    { id: 'nu', name: 'Nubank', kind: 'credit_card' },
  ],
};

function item(partial: Partial<SearchItem>): SearchItem {
  return {
    description: 'x',
    categoryId: 'food',
    categoryName: 'Alimentação',
    accountId: 'cc',
    tagNames: [],
    amountCents: -1000,
    occurredOn: '2026-12-10',
    ...partial,
  };
}

const items = [
  item({ description: 'iFood', amountCents: -3290 }),
  item({ description: 'iFood', amountCents: -5480, occurredOn: '2026-11-08' }),
  item({
    description: 'Hotel',
    categoryId: 'fun',
    categoryName: 'Lazer',
    accountId: 'nu',
    amountCents: -23000,
    tagNames: ['viagem-sp'],
  }),
  item({ description: 'Salário', categoryId: null, categoryName: '', amountCents: 700000 }),
];

describe('months and years', () => {
  const dated = [
    item({ occurredOn: '2025-11-08' }),
    item({ occurredOn: '2026-11-08' }),
    item({ occurredOn: '2026-12-08' }),
  ];
  const dates = (query: string) =>
    filterSearch(dated, parseSearch(query, { ...vocabulary, today: '2026-12-10' })).map(
      (found) => found.occurredOn,
    );

  it('takes a month alone as the latest one, or the one of the year given', () => {
    expect(dates('nov')).toEqual(['2026-11-08']);
    expect(dates('nov 2025')).toEqual(['2025-11-08']);
    expect(dates('2026')).toEqual(['2026-11-08', '2026-12-08']);
  });
});

describe('parseSearch', () => {
  it('understands words, amounts, months, tags, accounts, categories and direction', () => {
    expect(
      parseSearch('ifood >200 dez #viagem cartão lazer gastos', vocabulary).map((t) => t.type),
    ).toEqual(['text', 'amount', 'month', 'tag', 'account', 'category', 'direction']);
  });

  it('reads amounts in reais with comma or dot', () => {
    expect(parseSearch('<20,50', vocabulary)[0]).toMatchObject({ op: '<', cents: 2050 });
    expect(parseSearch('>=1.5', vocabulary)[0]).toMatchObject({ op: '>', cents: 150 });
  });

  it('matches names of several words written with hyphens', () => {
    expect(parseSearch('conta-corrente', vocabulary)[0]).toMatchObject({ accountIds: ['cc'] });
    expect(nameWord('Outras receitas')).toBe('outras-receitas');
  });

  it('matches an account by its name before its kind', () => {
    expect(parseSearch('nubank', vocabulary)[0]).toMatchObject({ accountIds: ['nu'] });
    expect(parseSearch('corrente', vocabulary)[0]).toMatchObject({ accountIds: ['cc'] });
  });
});

describe('filterSearch', () => {
  const run = (query: string) =>
    filterSearch(items, parseSearch(query, vocabulary)).map((found) => found.description);

  it('combines different filters with and', () => {
    expect(run('ifood dez')).toEqual(['iFood']);
    expect(run('>200 gastos')).toEqual(['Hotel']);
    expect(run('#viagem')).toEqual(['Hotel']);
    expect(run('entradas')).toEqual(['Salário']);
  });

  it('accepts any of several categories, accounts or months', () => {
    expect(run('lazer alimentação')).toHaveLength(3);
    expect(run('dez nov ifood')).toHaveLength(2);
  });
});

describe('split purchases', () => {
  const split = item({
    description: 'Atacado',
    categoryId: null,
    categoryName: 'Alimentação, Lazer',
    amountCents: -15000,
    splits: [
      { categoryId: 'food', categoryName: 'Alimentação', amountCents: -10000 },
      { categoryId: 'fun', categoryName: 'Lazer', amountCents: -5000 },
    ],
  });
  const cents = (query: string) => matchedCents(split, parseSearch(query, vocabulary));

  it('counts only the parts in the category searched', () => {
    expect(cents('alimentação')).toBe(-10000);
    expect(cents('alimentação lazer')).toBe(-15000);
    expect(cents('atacado >120')).toBe(-15000);
    expect(filterSearch([split], parseSearch('lazer', vocabulary))).toEqual([split]);
  });
});

describe('strongestFilter', () => {
  it('finds the filter that cuts the most', () => {
    const tokens = parseSearch('ifood #viagem', vocabulary);
    expect(filterSearch(items, tokens)).toEqual([]);
    expect(strongestFilter(items, tokens)).toEqual({ index: 1, count: 2 });
  });
});

describe('query editing', () => {
  it('removes a word and toggles words', () => {
    expect(withoutWord('ifood dez >20', 1)).toBe('ifood >20');
    expect(toggleWords('ifood', ['dez'])).toBe('ifood dez');
    expect(toggleWords('ifood Dez', ['dez'])).toBe('ifood');
  });

  it('turns amount bins into words and counts', () => {
    expect(binWords(amountBins[0]!)).toEqual(['<20']);
    expect(binWords(amountBins[2]!)).toEqual(['>50', '<100']);
    expect(binWords(amountBins[6]!)).toEqual(['>1000']);
    expect(binCounts(items)).toEqual([0, 1, 1, 0, 1, 0, 1]);
  });
});

describe('closestWord', () => {
  const texts = ['Padaria São João', 'PADARIA SAO JOAO 233', 'Mercado Bom Preço', 'Uber trip'];

  it('measures edit distance', () => {
    expect(editDistance('padria', 'padaria')).toBe(1);
    expect(editDistance('joao', 'joao')).toBe(0);
  });

  it('suggests the closest word people actually have', () => {
    expect(closestWord('padria', texts)).toBe('padaria');
    expect(closestWord('mercdo', texts)).toBe('mercado');
    expect(closestWord('merc', texts)).toBe('mercado');
  });

  it('gives up when nothing is close', () => {
    expect(closestWord('farmacia', texts)).toBeNull();
  });
});

describe('suggestQuery', () => {
  it('fixes the misspelled word and keeps the other filters', () => {
    expect(suggestQuery('ifod dez', items, vocabulary)).toEqual({
      word: 'ifood',
      query: 'ifood dez',
      count: 1,
    });
    expect(suggestQuery('ifood', items, vocabulary)?.word ?? null).toBeNull();
  });
});
