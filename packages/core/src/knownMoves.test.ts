import { describe, expect, it } from 'vitest';
import { isAccountFromCard, isCardToAccount, knownMove, movesToAnotherAccount } from './knownMoves';

describe('knownMove', () => {
  it.each([
    ['Aplicação RDB', 'savings'],
    ['Resgate RDB', 'savings'],
    ['APLICACAO CDB DI', 'savings'],
    ['Dinheiro guardado na Caixinha Viagem', 'savings'],
    ['Resgate da poupança', 'savings'],
    ['Valor adicionado na conta por cartão de crédito', 'cardTopUp'],
    ['Depósito de empréstimo', 'loan'],
    ['Crédito de empréstimo pessoal', 'loan'],
    ['Compra no débito - PADARIA', null],
    ['Transferência enviada pelo Pix - FULANA - •••', null],
    ['Pagamento de fatura', null],
    ['Restaurante Caixa Alta', null],
  ])('%s → %s', (description, expected) => {
    expect(knownMove(description)).toBe(expected);
  });

  it('says which moves go to another account', () => {
    expect(movesToAnotherAccount('savings')).toBe(true);
    expect(movesToAnotherAccount('cardTopUp')).toBe(true);
    expect(movesToAnotherAccount('loan')).toBe(false);
    expect(movesToAnotherAccount(null)).toBe(false);
  });
});

describe('pix on credit sides', () => {
  it.each([
    ['Limite Convertido em Saldo Na Sua Conta do Nubank', true],
    ['Pix No Crédito Amanda da Silva Almeida', true],
    ['Pix para Amanda', false],
  ])('card side %s → %s', (description, expected) => {
    expect(isCardToAccount(description)).toBe(expected);
  });

  it.each([
    ['Crédito em Conta', true],
    ['Valor Adicionado Na Conta Por Cartão de Crédito', true],
    ['Crédito em conta salário empresa', false],
  ])('account side %s → %s', (description, expected) => {
    expect(isAccountFromCard(description)).toBe(expected);
  });
});
