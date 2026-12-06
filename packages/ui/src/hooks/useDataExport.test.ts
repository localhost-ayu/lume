import type { Account, BackupFile, Category, Transaction } from '@lume/db';
import { describe, expect, it } from 'vitest';
import { createTranslator } from '../i18n/translate';
import { summarizeBackup, transactionsCsv } from './useDataExport';

const accounts: Account[] = [
  {
    id: 'a',
    name: 'Conta',
    kind: 'checking',
    currency: 'BRL',
    color: null,
    icon: null,
    archivedAt: null,
    creditLimitCents: null,
    openingBalanceCents: 0,
    includeInTotal: true,
    institution: null,
    yieldCdiPercent: null,
    yieldProduct: null,
    closingDay: null,
    dueDay: null,
  },
];
const categories: Category[] = [
  {
    id: 'food',
    parentId: null,
    key: 'food',
    name: 'Alimentação',
    kind: 'expense',
    color: null,
    icon: null,
    sortOrder: 0,
  },
];

function transaction(overrides: Partial<Transaction>): Transaction {
  return {
    id: 't',
    accountId: 'a',
    categoryId: 'food',
    occurredOn: '2026-11-02',
    amountCents: -3290,
    description: 'iFood',
    notes: null,
    source: 'manual',
    isTransfer: false,
    excluded: false,
    merchantKey: 'ifood',
    createdAt: '2026-11-02T10:00:00Z',
    splits: [],
    ...overrides,
  };
}

describe('transactionsCsv', () => {
  it('writes oldest first with the locale style', () => {
    const csv = transactionsCsv(
      [
        transaction({
          id: 'b',
          occurredOn: '2026-11-05',
          description: 'Pix; Ana',
          isTransfer: true,
        }),
        transaction({ id: 'a', notes: 'almoço' }),
      ],
      accounts,
      categories,
      'pt-BR',
      createTranslator('pt-BR'),
      {
        tagNames: new Map([['a', ['viagem', 'casal']]]),
        fields: [
          {
            id: 'f1',
            entity: 'transaction',
            name: 'Projeto',
            type: 'text',
            options: [],
            sortOrder: 0,
          },
        ],
        fieldValues: new Map([['b', { f1: 'Casa' }]]),
      },
    );
    expect(csv.split('\r\n')).toEqual([
      'Data;Descrição;Valor;Conta;Categoria;Tags;Notas;Projeto',
      '2026-11-02;iFood;-32,90;Conta;Alimentação;viagem, casal;almoço;',
      '2026-11-05;"Pix; Ana";-32,90;Conta;Transferência;;;Casa',
      '',
    ]);
  });

  it('uses comma separators and dot decimals in English', () => {
    const csv = transactionsCsv(
      [transaction({})],
      accounts,
      categories,
      'en',
      createTranslator('en'),
    );
    expect(csv.split('\r\n')[1]).toBe('2026-11-02,iFood,-32.90,Conta,Alimentação,,');
  });
});

describe('summarizeBackup', () => {
  it('counts rows that are not deleted', () => {
    const backup: BackupFile = {
      format: 'lume-backup',
      formatVersion: 1,
      schemaVersion: 3,
      exportedAt: '2026-12-03T12:00:00.000Z',
      tables: {
        accounts: [{ id: 'a', deleted_at: null }],
        transactions: [
          { id: 'x', deleted_at: null },
          { id: 'y', deleted_at: '2026-12-01T00:00:00Z' },
        ],
      },
    };
    expect(summarizeBackup(backup)).toEqual({
      exportedAt: '2026-12-03T12:00:00.000Z',
      accounts: 1,
      transactions: 1,
    });
  });
});
