import { describe, expect, it } from 'vitest';
import { installmentBills, installmentOf, openInstallments, type CardLine } from './installments';

let nextId = 0;

function line(occurredOn: string, rawDescription: string, amountCents = -10000): CardLine {
  const name = rawDescription.replace(/\s*-?\s*(parcela)?\s*\d+\/\d+$/i, '');
  return {
    id: String(nextId++),
    accountId: 'card',
    merchantKey: name.toLowerCase(),
    description: name,
    rawDescription,
    occurredOn,
    amountCents,
  };
}

const today = '2026-12-10';

function open(lines: CardLine[], latest = today) {
  return openInstallments(lines, new Map([['card', latest]]), today);
}

describe('installmentOf', () => {
  it('reads the labelled form anywhere and a bare one only on cards', () => {
    expect(installmentOf('Loja - Parcela 3/10', false)).toEqual({ current: 3, total: 10 });
    expect(installmentOf('LOJA 03/10', true)).toEqual({ current: 3, total: 10 });
    expect(installmentOf('Debito 03/11', false)).toBeNull();
    expect(installmentOf('Loja 25/09', true)).toBeNull();
    expect(installmentOf('Loja 1/1', true)).toBeNull();
    expect(installmentOf('Loja 03/10/2026', true)).toBeNull();
  });
});

describe('openInstallments', () => {
  it('tells how many are left for each purchase', () => {
    const found = open([
      line('2026-12-01', 'Loja A - Parcela 1/10'),
      line('2026-12-01', 'Loja B - Parcela 9/10'),
      line('2026-12-01', 'Loja C - Parcela 7/7'),
    ]);
    expect(found.map((purchase) => purchase.upcoming.length)).toEqual([9, 1]);
  });

  it('counts from the latest installment instead of adding the next bill twice', () => {
    const found = open([
      line('2026-11-01', 'Loja - Parcela 1/3', -10001),
      line('2026-12-01', 'Loja - Parcela 2/3'),
    ]);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ current: 2, upcoming: ['2027-01-01'] });
  });

  it('keeps two equal purchases apart', () => {
    const month = (on: string, n: number) => line(on, `Loja - Parcela ${n}/4`);
    const found = open([
      month('2026-11-01', 1),
      month('2026-11-01', 1),
      month('2026-12-01', 2),
      month('2026-12-01', 2),
    ]);
    expect(found.map((purchase) => purchase.current)).toEqual([2, 2]);
  });

  it('drops refunded purchases and those missing from two bills', () => {
    const bought = line('2026-12-01', 'Loja - Parcela 1/3');
    const refund = { ...line('2026-12-05', 'Estorno de Loja', 30000) };
    expect(open([bought, refund])).toEqual([]);
    expect(open([bought, { ...refund, amountCents: 5000 }])).toHaveLength(1);
    expect(open([line('2026-09-20', 'Loja - Parcela 1/10')])).toEqual([]);
    expect(open([line('2026-09-20', 'Loja - Parcela 1/10')], '2026-10-01')).toHaveLength(1);
  });
});

describe('installmentBills', () => {
  it('adds up installments by the due date of their bill', () => {
    const purchases = open([
      line('2026-12-05', 'Loja A - Parcela 1/3'),
      line('2026-12-06', 'Loja B - Parcela 1/2', -5000),
    ]);
    expect(installmentBills(purchases, 20, 28)).toEqual([
      { on: '2027-01-28', totalCents: 15000 },
      { on: '2027-02-28', totalCents: 10000 },
    ]);
    expect(installmentBills(purchases, null, null)[0]?.on).toBe('2027-01-01');
  });
});
