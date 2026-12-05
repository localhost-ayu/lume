import { describe, expect, it } from 'vitest';
import { parseQuickAdd } from './quickAdd';

const today = '2026-12-03';

describe('parseQuickAdd', () => {
  it('parses amount and description as an expense', () => {
    expect(parseQuickAdd('32,90 ifood', today)).toMatchObject({
      ok: true,
      amountCents: -3290,
      kind: 'expense',
      description: 'ifood',
      occurredOn: today,
    });
  });

  it('accepts the amount after the description', () => {
    expect(parseQuickAdd('padaria do zé 12,50', today)).toMatchObject({
      amountCents: -1250,
      description: 'padaria do zé',
    });
  });

  it('treats a leading plus as income', () => {
    expect(parseQuickAdd('+4.500 salário', today)).toMatchObject({
      amountCents: 450000,
      kind: 'income',
      description: 'salário',
    });
  });

  it('accepts a currency prefix, separated or not', () => {
    expect(parseQuickAdd('R$ 15 cinema', today)).toMatchObject({ amountCents: -1500 });
    expect(parseQuickAdd('R$15 cinema', today)).toMatchObject({ amountCents: -1500 });
  });

  it('uses only the first amount and keeps later numbers in the description', () => {
    expect(parseQuickAdd('20 uber 99', today)).toMatchObject({
      amountCents: -2000,
      description: 'uber 99',
    });
  });

  it.each([
    ['32 ifood ontem', '2026-12-02'],
    ['32 ifood anteontem', '2026-12-01'],
    ['32 ifood hoje', '2026-12-03'],
    ['32 ifood 28/11', '2026-11-28'],
    ['32 ifood 5/1/2027', '2027-01-05'],
    ['32 ifood 25/12', '2025-12-25'],
  ])('reads the date in %s', (input, date) => {
    expect(parseQuickAdd(input, today)).toMatchObject({ occurredOn: date, description: 'ifood' });
  });

  it('keeps invalid dates in the description', () => {
    expect(parseQuickAdd('10 loja 31/02', today)).toMatchObject({
      occurredOn: today,
      description: 'loja 31/02',
    });
  });

  it('allows an empty description', () => {
    expect(parseQuickAdd('10', today)).toMatchObject({ amountCents: -1000, description: '' });
  });

  it('reports why it failed', () => {
    expect(parseQuickAdd('   ', today)).toMatchObject({ ok: false, reason: 'empty' });
    expect(parseQuickAdd('ifood', today)).toMatchObject({ ok: false, reason: 'missing-amount' });
    expect(parseQuickAdd('0 ifood', today)).toMatchObject({ ok: false, reason: 'missing-amount' });
  });

  const accounts = [
    { id: 'checking', name: 'Conta corrente' },
    { id: 'card', name: 'Cartão Nubank' },
    { id: 'cash', name: 'Dinheiro' },
  ];

  it('reads the account, tags and whether a date was written', () => {
    expect(parseQuickAdd('89,90 farmácia cartao #saude ontem', today, accounts)).toMatchObject({
      description: 'farmácia',
      accountId: 'card',
      tags: ['saude'],
      dateWritten: true,
    });
    expect(parseQuickAdd('10 pão', today, accounts)).toMatchObject({
      accountId: null,
      tags: [],
      dateWritten: false,
    });
  });

  it('treats income words as an entry unless a minus sign says otherwise', () => {
    expect(parseQuickAdd('250 reembolso ana', today)).toMatchObject({
      kind: 'income',
      description: 'reembolso ana',
    });
    expect(parseQuickAdd('recebi 50 aluguel', today)).toMatchObject({
      kind: 'income',
      description: 'aluguel',
    });
    expect(parseQuickAdd('-250 reembolso', today)).toMatchObject({ kind: 'expense' });
  });

  it('labels every piece of the text, keeping the spaces', () => {
    const result = parseQuickAdd('R$ 18,40  uber ontem dinheiro #ida', today, accounts);
    expect(result.tokens.map((token) => token.text).join('')).toBe(
      'R$ 18,40  uber ontem dinheiro #ida',
    );
    expect(result.tokens.filter((token) => token.kind !== 'space').map((t) => t.kind)).toEqual([
      'amount',
      'amount',
      'text',
      'date',
      'account',
      'tag',
    ]);
  });
});
