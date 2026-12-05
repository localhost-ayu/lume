import { describe, expect, it } from 'vitest';
import { frequentPlace, monthMap, weekdayOrder, type PlaceTransaction } from './monthMap';

const november = { start: '2026-11-01', end: '2026-12-01' };
const october = { start: '2026-10-01', end: '2026-11-01' };

function spend(
  occurredOn: string,
  reais: number,
  description = 'Mercado',
  extra: Partial<PlaceTransaction> = {},
): PlaceTransaction {
  return {
    occurredOn,
    amountCents: -reais * 100,
    categoryId: null,
    description,
    merchantKey: description.toLowerCase(),
    ...extra,
  };
}

describe('monthMap', () => {
  it('places the first day under its weekday for each week start', () => {
    expect(monthMap([], november, 'sunday', '2026-12-04').leadingBlanks).toBe(0);
    expect(monthMap([], november, 'monday', '2026-12-04').leadingBlanks).toBe(6);
    expect(weekdayOrder('monday')[0]).toBe(1);
  });

  it('sums what went out per day into four levels and names the biggest expense', () => {
    const map = monthMap(
      [
        spend('2026-11-10', 1890, 'Fatura'),
        spend('2026-11-10', 10, 'Padaria'),
        spend('2026-11-02', 100),
        spend('2026-11-03', 500),
        { ...spend('2026-11-04', 50), amountCents: 5000 },
        spend('2026-11-05', 300, 'Transferência', { isTransfer: true }),
      ],
      november,
      'sunday',
      '2026-12-04',
    );
    const day = (n: number) => map.days[n - 1]!;
    expect(map.days).toHaveLength(30);
    expect(day(10)).toMatchObject({ outCents: 190000, level: 4, biggest: 'Fatura' });
    expect(day(2).level).toBe(1);
    expect(day(3).level).toBe(2);
    expect(day(4).outCents).toBe(0);
    expect(day(5).outCents).toBe(0);
    expect(map.peaks.map((peak) => peak.day)).toEqual([10, 3, 2]);
    expect(map.quietDays).toHaveLength(27);
  });

  it('leaves days after today out of the quiet days', () => {
    const map = monthMap([spend('2026-11-01', 20)], november, 'sunday', '2026-11-03');
    expect(map.days[3]?.future).toBe(true);
    expect(map.quietDays.map((day) => day.day)).toEqual([2, 3]);
  });
});

describe('frequentPlace', () => {
  it('finds the most visited place and how often it was visited the month before', () => {
    const current = [
      spend('2026-11-02', 30, 'iFood'),
      spend('2026-11-09', 40, 'iFood'),
      spend('2026-11-16', 50, 'iFood'),
      spend('2026-11-03', 500, 'Mercado'),
      spend('2026-11-20', 400, 'Mercado'),
    ];
    const previous = [spend('2026-10-02', 30, 'iFood'), spend('2026-10-12', 30, 'iFood')];
    expect(frequentPlace(current, november, previous, october)).toEqual({
      merchantKey: 'ifood',
      description: 'iFood',
      count: 3,
      totalCents: 12000,
      previousCount: 2,
    });
  });

  it('says nothing when no place was visited at least three times', () => {
    const current = [spend('2026-11-02', 30, 'iFood'), spend('2026-11-09', 40, 'iFood')];
    expect(frequentPlace(current, november, [], october)).toBeNull();
  });
});
