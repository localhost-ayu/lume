import { describe, expect, it } from 'vitest';
import { answerQuestion, questionSearch, type QuestionItem } from './questions';

const today = '2027-01-10';

describe('questionSearch', () => {
  it.each([
    ['Quanto gastei com mercado em novembro?', 'gastos mercado novembro'],
    ['quanto foi gasto no uber este mês', 'gastos uber jan 2027'],
    ['quanto gastei mês passado?', 'gastos dez 2026'],
    ['quanto entrou no ano passado', 'entradas 2026'],
    ['Quanto recebi em outubro de 2025?', 'entradas outubro 2025'],
    ['quanto gastei no mês?', 'gastos jan 2027'],
    ['quanto gastei no ano com uber?', 'gastos uber 2027'],
    ['quanto gastei no mês de novembro', 'gastos novembro'],
    ['quanto gastei com mercado e padaria este mês', 'gastos mercado padaria jan 2027'],
    ['quanto gastei em janeiro e fevereiro', 'gastos janeiro fevereiro'],
    ['how much did I spend on food last month?', 'gastos food dec 2026'],
  ])('%s', (question, search) => {
    expect(questionSearch(question, today)).toBe(search);
  });

  it.each([
    'mercado novembro',
    'quanto tenho na conta',
    'quanto falta para o salário',
    'quanto gastei de janeiro a março',
    'how much did I spend from january to march',
    'quanto gasto por mês com mercado',
    'quanto gastei desde outubro',
    '',
  ])('does not pretend to understand "%s"', (question) =>
    expect(questionSearch(question, today)).toBeNull(),
  );
});

describe('answerQuestion', () => {
  const vocabulary = {
    categories: [
      { id: 'market', name: 'Mercado' },
      { id: 'home', name: 'Casa' },
    ],
    accounts: [],
    today,
  };
  const item = (amountCents: number, partial: Partial<QuestionItem> = {}): QuestionItem => ({
    description: 'Mercado Modelo',
    categoryId: 'market',
    categoryName: 'Mercado',
    accountId: 'a',
    tagNames: [],
    amountCents,
    occurredOn: '2027-01-05',
    ...partial,
  });
  const items = [
    item(-3000),
    item(-15000, {
      categoryId: null,
      categoryName: '',
      splits: [
        { categoryId: 'market', categoryName: 'Mercado', amountCents: -10000 },
        { categoryId: 'home', categoryName: 'Casa', amountCents: -5000 },
      ],
    }),
    item(-900, { isTransfer: true }),
    item(-800, { excluded: true }),
    item(-700, { pendingBillPayment: true }),
    item(-600, { occurredOn: '2026-12-31' }),
    item(500000, { description: 'Salário', categoryId: null, categoryName: '' }),
  ];
  const ask = (question: string) => answerQuestion(question, items, vocabulary);

  it('adds only the matching part of a split and leaves transfers out', () => {
    expect(ask('quanto gastei com mercado este mês?')).toEqual({
      query: 'gastos mercado jan 2027',
      cents: 13000,
      count: 2,
      direction: 'out',
      month: { start: '2027-01-01', end: '2027-01-31' },
    });
    expect(ask('quanto entrou este mês?')).toMatchObject({ cents: 500000, direction: 'in' });
  });

  it('has no month for other periods and no answer for unknown names', () => {
    expect(ask('quanto gastei em 2026?')).toMatchObject({ cents: 600, month: null });
    expect(ask('quanto gastei com padaria este mês?')).toBeNull();
    expect(ask('quanto gastei com contas este mês?')).toBeNull();
  });
});
