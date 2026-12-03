import { describe, expect, it } from 'vitest';
import { friendlyDescription, merchantKey } from './merchant';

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
  ])('%s → %s', (raw, expected) => {
    expect(merchantKey(raw)).toBe(expected);
  });

  it('keeps a single word even when it looks like a place', () => {
    expect(merchantKey('BRASIL')).toBe('brasil');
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
