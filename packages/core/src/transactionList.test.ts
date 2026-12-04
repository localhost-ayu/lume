import { describe, expect, it } from 'vitest';
import { groupByDay, listTotals, matchesTransaction, placeMonths } from './transactionList';

const tx = (occurredOn: string, amountCents: number, extra: Record<string, unknown> = {}) => ({
  occurredOn,
  amountCents,
  isTransfer: false,
  excluded: false,
  merchantKey: null as string | null,
  description: '',
  ...extra,
});

describe('groupByDay', () => {
  it('groups consecutive days and sums only real outflows', () => {
    const groups = groupByDay([
      tx('2026-12-04', -1000),
      tx('2026-12-04', 5000),
      tx('2026-12-04', -300, { isTransfer: true }),
      tx('2026-12-03', -250),
    ]);
    expect(groups.map((group) => [group.date, group.items.length, group.outCents])).toEqual([
      ['2026-12-04', 3, 1000],
      ['2026-12-03', 1, 250],
    ]);
  });
});

describe('listTotals', () => {
  it('leaves transfers and excluded transactions out', () => {
    expect(
      listTotals([
        tx('2026-12-04', -1000),
        tx('2026-12-04', 5000),
        tx('2026-12-04', -700, { excluded: true }),
        tx('2026-12-04', 900, { isTransfer: true }),
      ]),
    ).toEqual({ outCents: 1000, inCents: 5000 });
  });
});

describe('matchesTransaction', () => {
  const item = { description: 'iFood Restaurante', amountCents: -3290 };

  it('matches words without accents or case', () => {
    expect(matchesTransaction(item, 'IFOOD')).toBe(true);
    expect(matchesTransaction({ description: 'Pão de Açúcar', amountCents: -1 }, 'acucar')).toBe(
      true,
    );
  });

  it('matches an amount typed either way', () => {
    expect(matchesTransaction(item, '32,90')).toBe(true);
    expect(matchesTransaction(item, 'R$ 32,90')).toBe(true);
    expect(matchesTransaction(item, '32.9')).toBe(true);
    expect(matchesTransaction(item, '33')).toBe(false);
  });

  it('looks into extra texts like tags', () => {
    expect(matchesTransaction(item, 'viagem', ['Viagem SP'])).toBe(true);
  });
});

describe('placeMonths', () => {
  it('sums one place per financial month, oldest first', () => {
    const list = [
      tx('2026-12-02', -1000, { merchantKey: 'ifood' }),
      tx('2026-12-01', -500, { merchantKey: 'ifood' }),
      tx('2026-10-15', -700, { merchantKey: 'ifood' }),
      tx('2026-12-03', -9999, { merchantKey: 'uber' }),
    ];
    expect(placeMonths(list, 'ifood', '2026-12-04', 3)).toEqual([
      { month: '2026-10-01', cents: 700 },
      { month: '2026-11-01', cents: 0 },
      { month: '2026-12-01', cents: 1500 },
    ]);
  });
});
