import { describe, expect, it } from 'vitest';
import { knownMove, movesToAnotherAccount } from './knownMoves';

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
