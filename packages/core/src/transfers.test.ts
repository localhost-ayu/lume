import { describe, expect, it } from 'vitest';
import {
  findTransferPairs,
  isBillPayment,
  ownTransferDirection,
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
    ).toEqual([
      { outgoingId: 'bill', incomingId: 'payment', amountCents: 85000, daysApart: 1, feeCents: 0 },
    ]);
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

describe('ownTransferDirection', () => {
  const names = ['Ana Beatriz Costa Lima'];

  it.each([
    [
      'Transferência enviada pelo Pix - ANA BEATRIZ COSTA LIMA - •••.123.456-•• - BANCO EXEMPLO',
      'out',
    ],
    ['Transferência recebida pelo Pix - ANA BEATRIZ COSTA LIMA - •••.123.456-••', 'in'],
    ['Pix enviado open finance Ana Beatriz Costa Lima', 'out'],
    ['PIX ENVIADO ANA BEATRIZ COSTA LI', 'out'],
    ['Pix recebido Ana Beatriz Costa Lima 12345678', 'in'],
    ['Pix para Ana Beatriz Costa Lima', 'out'],
    [
      'Transferência recebida pelo Pix via Open Banking - ANA BEATRIZ COSTA LIMA - •••.123.456-••',
      'in',
    ],
    ['Transferencia Recebida Pelo Pix Via Open Banking Ana Beatriz Costa Lima Banco Exemplo', 'in'],
  ] as const)('finds %s', (description, direction) => {
    expect(ownTransferDirection(description, names)).toBe(direction);
  });

  it.each([
    'Pix enviado open finance Ana Beatriz',
    'Transferência enviada pelo Pix - ANA BEATRIZ COSTA - •••.999.888-••',
    'Pix enviado Joana Costa Lima',
    'Compra no débito - ANA BEATRIZ COSTA LIMA',
    'Pix enviado open finance Mercado Exemplo Ltda',
  ])('ignores %s', (description) => {
    expect(ownTransferDirection(description, names)).toBeNull();
  });

  it('needs at least one name', () => {
    expect(ownTransferDirection('Pix enviado Ana Beatriz Costa Lima', [])).toBeNull();
  });
});

describe('pix on credit', () => {
  const card = (id: string, on: string, cents: number, description: string): TransferSample => ({
    id,
    accountId: 'card',
    occurredOn: on,
    amountCents: cents,
    description,
  });
  const account = (id: string, on: string, cents: number, description: string): TransferSample => ({
    id,
    accountId: 'checking',
    occurredOn: on,
    amountCents: cents,
    description,
  });

  it('pairs the card charge with the credit in the account and keeps the fee apart', () => {
    expect(
      findTransferPairs([
        card('limit', '2026-12-05', -1634, 'Limite Convertido em Saldo Na Sua Conta do Nubank'),
        account('credit', '2026-12-04', 1500, 'Crédito em Conta'),
        card('pix', '2026-12-04', -568, 'Pix No Crédito Amanda da Silva'),
        account('added', '2026-12-04', 500, 'Valor adicionado na conta por cartão de crédito'),
      ]),
    ).toEqual([
      { outgoingId: 'pix', incomingId: 'added', amountCents: 500, daysApart: 0, feeCents: 68 },
      { outgoingId: 'limit', incomingId: 'credit', amountCents: 1500, daysApart: 1, feeCents: 134 },
    ]);
  });

  it('needs both descriptions, a fee up to 15% and at most two days apart', () => {
    expect(
      findTransferPairs([
        card('shop', '2026-12-05', -1634, 'Mercado'),
        account('credit', '2026-12-05', 1500, 'Crédito em Conta'),
        card('limit', '2026-12-05', -2000, 'Limite convertido em saldo'),
        account('late', '2026-12-09', 1500, 'Crédito em Conta'),
      ]),
    ).toEqual([]);
  });
});
