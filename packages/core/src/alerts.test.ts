import { describe, expect, it } from 'vitest';
import { spendingAlerts, type AlertSample } from './alerts';

let nextId = 100;

function sample(
  occurredOn: string,
  amountCents: number,
  partial: Partial<AlertSample> = {},
): AlertSample {
  return {
    id: String(nextId++),
    accountId: 'a',
    isCard: true,
    merchantKey: 'loja',
    description: 'Loja',
    rawDescription: 'Loja',
    occurredOn,
    amountCents,
    recurrenceId: null,
    ...partial,
  };
}

const today = '2026-12-20';
const recurrence = { id: 'r', accountId: 'a', merchantKey: 'loja' };

function kinds(samples: AlertSample[], recurrences = [] as (typeof recurrence)[]) {
  return spendingAlerts(samples, recurrences, today).map((alert) => alert.kind);
}

describe('repeated charges', () => {
  const twice = [sample('2026-12-10', -4000), sample('2026-12-10', -4000)];

  it('warns about the same charge twice on a day', () => {
    expect(spendingAlerts(twice, [], today)).toMatchObject([{ kind: 'repeated', count: 2 }]);
  });

  it('stays quiet when refunded, small, old, nameless or a later installment', () => {
    expect(kinds([...twice, sample('2026-12-15', 4000)])).toEqual([]);
    expect(kinds([...twice, sample('2026-12-18', 4000)])).toEqual(['repeated']);
    const pair = (partial: Partial<AlertSample>, on = '2026-12-10', cents = -4000) =>
      kinds([sample(on, cents, partial), sample(on, cents, partial)]);
    expect(pair({}, '2026-12-10', -1000)).toEqual([]);
    expect(pair({}, '2026-09-10')).toEqual([]);
    expect(pair({ merchantKey: '' })).toEqual([]);
    expect(pair({ rawDescription: 'Loja - Parcela 2/10' })).toEqual([]);
  });
});

describe('pricier recurrences', () => {
  const months = (amounts: number[]) =>
    amounts.map((amount, index) =>
      sample(`2026-${String(13 - amounts.length + index).padStart(2, '0')}-05`, amount, {
        recurrenceId: 'r',
      }),
    );

  it('warns when a fixed amount goes up', () => {
    expect(spendingAlerts(months([-2190, -2190, -2190, -2390]), [recurrence], today)).toMatchObject(
      [{ kind: 'pricier', usualCents: -2190, amountCents: -2390 }],
    );
  });

  it('stays quiet for bills that vary, small steps, drops and short histories', () => {
    expect(kinds(months([-15000, -21000, -18000, -23000]), [recurrence])).toEqual([]);
    expect(kinds(months([-2190, -2190, -2190, -2240]), [recurrence])).toEqual([]);
    expect(kinds(months([-2390, -2390, -2390, -2190]), [recurrence])).toEqual([]);
    expect(kinds(months([-2190, -2190, -2390]), [recurrence])).toEqual([]);
  });
});

describe('unusual purchases', () => {
  const usual = [-2000, -2500, -2200, -3000, -2400].map((amount, index) =>
    sample(`2026-11-0${index + 1}`, amount),
  );

  it('warns about a purchase far above the usual at that place', () => {
    expect(spendingAlerts([...usual, sample('2026-12-10', -9000)], [], today)).toMatchObject([
      { kind: 'unusual', usualCents: -2400, amountCents: -9000 },
    ]);
  });

  it('warns about a purchase in installments only once', () => {
    const parts = [1, 2, 3].map((part) =>
      sample(`2026-${part + 9}-10`, -9000, { rawDescription: `Loja - Parcela ${part}/10` }),
    );
    const before = usual.map((item) => ({ ...item, occurredOn: '2026-09-01' }));
    const first = { ...parts[0]!, occurredOn: '2026-10-30' };
    const found = spendingAlerts([...before, first, ...parts.slice(1)], [], today);
    expect(found.map((alert) => alert.transactionId)).toEqual([first.id]);
  });

  it('reads a bare 5/12 as a date outside cards', () => {
    const dated = (isCard: boolean) =>
      kinds([...usual, sample('2026-12-05', -9000, { rawDescription: 'Loja 05/12', isCard })]);
    expect(dated(false)).toEqual(['unusual']);
    expect(dated(true)).toEqual([]);
  });

  it('stays quiet within the usual range, under the floor or without history', () => {
    expect(kinds([...usual, sample('2026-12-10', -6000)])).toEqual([]);
    expect(kinds([...usual.slice(1), sample('2026-12-10', -9000)])).toEqual([]);
    const pix = [...usual, sample('2026-12-10', -9000)].map((item) => ({
      ...item,
      merchantKey: 'pix para fulana',
    }));
    expect(kinds(pix)).toEqual([]);
    expect(kinds([...usual, sample('2026-12-21', -9000)])).toEqual([]);
    const cheap = usual.map((item) => ({ ...item, amountCents: -500 }));
    expect(kinds([...cheap, sample('2026-12-10', -4000)])).toEqual([]);
  });
});
