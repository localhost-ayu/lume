import { describe, expect, it } from 'vitest';
import {
  dedupeKey,
  friendlyDescription,
  merchantKey,
  statementTokens,
  withoutBankDetails,
} from './merchant';

describe('merchantKey', () => {
  it.each([
    ['IFOOD *IFD*RESTAURANTE 12', 'ifood restaurante'],
    ['Compra no débito - PADARIA SÃO JOÃO', 'padaria sao joao'],
    ['Compra no débito via NuPay - IFOOD', 'ifood'],
    ['UBER *TRIP SAO PAULO BR', 'uber trip'],
    ['PG *LOJA DO BAIRRO', 'loja do bairro'],
    ['MP *MERCADOLIVRE', 'mercadolivre'],
    ['NETFLIX.COM', 'netflix'],
    ['Amazon.com.br Marketplace', 'amazon marketplace'],
    ['Amazon Prime Parcela 2/12', 'amazon prime'],
    ['LOJAS RENNER 03/10 CURITIBA PR', 'lojas renner'],
    ['99 TAXI SP', '99 taxi'],
    [
      'Transferência enviada pelo Pix - FULANA DE TAL - •••.123.456-•• - BANCO X',
      'pix para fulana de tal',
    ],
    ['Transferência recebida pelo Pix - EMPRESA LTDA - 12.345.678/0001-90', 'pix de empresa ltda'],
    ['Pagamento de boleto efetuado - CONDOMINIO RESIDENCIAL', 'boleto condominio residencial'],
    ['  posto   shell  ', 'posto shell'],
    ['Debito visa electron brasil 03/11 lanches e cia comer', 'lanches e cia comer'],
    ['Debito visa electron brasil 28/10 lanches e cia comer', 'lanches e cia comer'],
    ['Pix enviado open finance Fulana de tal', 'pix para fulana de tal'],
    ['Pix enviado Loja exemplo ltda', 'pix para loja exemplo ltda'],
    ['Pix recebido Empresa ficticia sa', 'pix de empresa ficticia sa'],
    ['Pix devolvido Loja exemplo ltda', 'pix devolvido de loja exemplo ltda'],
    ['Pagamento cartao credito bce 04/12 06:50 cartao visa', 'pagamento do cartao'],
    [
      'Transferência recebida pelo Pix via Open Banking - FULANA DE TAL - •••.123.456-•• - BANCO X',
      'pix de fulana de tal',
    ],
    ['Transferência enviada pelo Pix - EBANX - 12.345.678/0001-90 - EBANX IP', 'pix para ebanx'],
    ['Transferência enviada pelo Pix - . - 12.345.678/0001-90 - BANCO X', ''],
    ['Pix para', ''],
  ])('%s → %s', (raw, expected) => {
    expect(merchantKey(raw)).toBe(expected);
  });

  it('keeps a single word even when it looks like a place', () => {
    expect(merchantKey('BRASIL')).toBe('brasil');
  });
});

describe('dedupeKey', () => {
  it('keeps the key saved before lone gateways were named', () => {
    expect(dedupeKey('Pix enviado Ebanx')).toBe('pix para');
    expect(dedupeKey('Pix enviado Loja exemplo ltda')).toBe('pix para loja exemplo ltda');
  });

  it('keeps the key saved before open banking transfers were read', () => {
    expect(
      dedupeKey(
        'Transferência recebida pelo Pix via Open Banking - Fulana Teste - •••.111.222-•• - BCO TESTE (0001) Agência: 1 Conta: 2-3',
      ),
    ).toBe('transferencia recebida pelo pix via open banking fulana teste bco teste agencia conta');
  });
});

describe('withoutBankDetails', () => {
  it('drops the document and the bank of who was paid', () => {
    expect(
      withoutBankDetails('Transferência enviada pelo Pix - FULANA - •••.123.456-•• - MERCADO PAGO'),
    ).toBe('Pix para FULANA');
    expect(withoutBankDetails('IFOOD *RESTAURANTE')).toBe('IFOOD *RESTAURANTE');
  });
});

describe('friendlyDescription', () => {
  it('keeps accents and uses title case', () => {
    expect(friendlyDescription('Compra no débito - PADARIA SÃO JOÃO')).toBe('Padaria São João');
  });

  it('keeps connectors in lower case', () => {
    expect(friendlyDescription('Transferência enviada pelo Pix - FULANA DE TAL - •••')).toBe(
      'Pix para Fulana de Tal',
    );
  });

  it('falls back to the raw text when nothing is left', () => {
    expect(friendlyDescription('***')).toBe('***');
  });
});

describe('statementTokens', () => {
  const kinds = (raw: string) => statementTokens(raw).map(({ text, kind }) => `${text}:${kind}`);

  it('marks the payment gateway and the code', () => {
    expect(kinds('IFOOD *IFD*RESTAURANTE 12')).toEqual([
      'IFOOD:kept',
      'IFD*:payment',
      'RESTAURANTE:kept',
      '12:code',
    ]);
  });

  it('marks the installment and the city', () => {
    expect(kinds('LOJAS RENNER 03/10 CURITIBA PR')).toEqual([
      'LOJAS:kept',
      'RENNER:kept',
      '03/10:installment',
      'CURITIBA:city',
      'PR:city',
    ]);
  });

  it('marks the bank prefix and the trailing details', () => {
    expect(kinds('Compra no débito - PADARIA SÃO JOÃO')).toEqual([
      'Compra no débito -:payment',
      'PADARIA:kept',
      'SÃO:kept',
      'JOÃO:kept',
    ]);
    expect(kinds('Transferência recebida pelo Pix - EMPRESA LTDA - 12.345.678/0001-90')).toEqual([
      'Transferência recebida pelo Pix -:kept',
      'EMPRESA:kept',
      'LTDA:kept',
      '12.345.678/0001-90:code',
    ]);
  });

  it('keeps a gateway that is the one being paid', () => {
    expect(kinds('Pix enviado Ebanx')).toEqual(['Pix enviado:kept', 'Ebanx:kept']);
  });

  it.each([
    'IFOOD *IFD*RESTAURANTE 12',
    'UBER *TRIP SAO PAULO BR',
    'PG *LOJA DO BAIRRO',
    'Amazon Prime Parcela 2/12',
    '99 TAXI SP',
    'NETFLIX.COM',
  ])('keeps exactly the words of the key for %s', (raw) => {
    const kept = statementTokens(raw)
      .filter((token) => token.kind === 'kept')
      .map((token) => token.text)
      .join(' ');
    expect(merchantKey(kept)).toBe(merchantKey(raw));
  });
});
