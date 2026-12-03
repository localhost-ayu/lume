import { describe, expect, it } from 'vitest';
import {
  findTransferPairs,
  isBillPayment,
  transferPairKey,
  type TransferSample,
} from './transfers';

function sample(
  id: string,
  accountId: string,
  occurredOn: string,
  amountCents: number,
): TransferSample {
  return { id, accountId, occurredOn, amountCents };
}

describe('findTransferPairs', () => {
  it('pairs opposite amounts between two accounts within three days', () => {
    expect(
      findTransferPairs([
        sample('bill', 'checking', '2026-11-10', -85000),
        sample('payment', 'card', '2026-11-11', 85000),
      ]),
    ).toEqual([{ outgoingId: 'bill', incomingId: 'payment', amountCents: 85000, daysApart: 1 }]);
  });

  it('ignores the same account, different amounts and distant dates', () => {
    expect(
      findTransferPairs([
        sample('a', 'checking', '2026-11-10', -1000),
        sample('b', 'checking', '2026-11-10', 1000),
        sample('c', 'card', '2026-11-10', 1001),
        sample('d', 'savings', '2026-11-20', 1000),
      ]),
    ).toEqual([]);
  });

  it('uses each transaction once, preferring the closest date', () => {
    const pairs = findTransferPairs([
      sample('out', 'checking', '2026-11-10', -5000),
      sample('far', 'savings', '2026-11-13', 5000),
      sample('near', 'card', '2026-11-10', 5000),
    ]);
    expect(pairs.map((pair) => pair.incomingId)).toEqual(['near']);
  });

  it('skips pairs the user dismissed', () => {
    const samples = [
      sample('out', 'checking', '2026-11-10', -5000),
      sample('in', 'savings', '2026-11-10', 5000),
    ];
    const ignored = new Set([transferPairKey({ outgoingId: 'out', incomingId: 'in' })]);
    expect(findTransferPairs(samples, ignored)).toEqual([]);
  });
});

describe('isBillPayment', () => {
  it.each([
    'Pagamento de fatura',
    'PAGTO FATURA CARTAO',
    'Pgto fat 1234',
    'Pagamento recebido',
    'PAG CARTÃO CREDITO',
  ])('recognizes %s', (description) => {
    expect(isBillPayment(description)).toBe(true);
  });

  it.each(['Pagamento de boleto', 'Fatura de energia', 'Pix recebido'])(
    'leaves %s alone',
    (description) => {
      expect(isBillPayment(description)).toBe(false);
    },
  );
});
