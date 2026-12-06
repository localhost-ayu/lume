import { describe, expect, it } from 'vitest';
import {
  customCsvParser,
  nextRole,
  rolesComplete,
  sketchCsv,
  type CustomCsvFormat,
} from './customCsv';
import { toFileInput } from './decode';
import { rowsToTransactions } from './tabular';

const interCsv = [
  'Data Lançamento;Histórico;Descrição;Valor;Saldo',
  '01/12/2026;PIX ENVIADO;Mercado Bom Preço;-87,40;2.311,02',
  '02/12/2026;COMPRA DEBITO;Padaria Pão Dourado;-23,90;2.287,12',
  '05/12/2026;PIX RECEBIDO;Empresa X;6.500,00;8.787,12',
].join('\n');

const input = (text: string) => toFileInput('extrato.csv', new TextEncoder().encode(text));

describe('sketchCsv', () => {
  it('reads the columns of an unknown csv and guesses their roles', () => {
    const sketch = sketchCsv(interCsv);
    expect(sketch).toMatchObject({ delimiter: ';', rowCount: 3 });
    expect(sketch?.columns.map((column) => [column.name, column.guess])).toEqual([
      ['Data Lançamento', 'date'],
      ['Histórico', 'ignore'],
      ['Descrição', 'description'],
      ['Valor', 'amount'],
      ['Saldo', 'balance'],
    ]);
  });

  it('still sees a date column when one date is impossible', () => {
    const sketch = sketchCsv(
      ['Quando;Onde;Quanto', '10/11/2026;Livraria;-45,90', '31/11/2026;Posto;-12,00'].join('\n'),
    );
    expect(sketch?.columns.map((column) => column.guess)).toEqual([
      'date',
      'description',
      'amount',
    ]);
  });

  it('gives up on files that are not a table', () => {
    expect(sketchCsv('just one line')).toBeNull();
  });
});

describe('roles', () => {
  it('keeps each role in a single column when cycling', () => {
    const start = ['date', 'ignore', 'description', 'amount', 'ignore'] as const;
    expect(rolesComplete(start)).toBe(true);
    const once = nextRole(start, 1);
    expect(once).toEqual(['ignore', 'date', 'description', 'amount', 'ignore']);
    const twice = nextRole(once, 1);
    expect(twice).toEqual(['ignore', 'description', 'ignore', 'amount', 'ignore']);
    expect(rolesComplete(twice)).toBe(false);
    const balance = nextRole(nextRole(twice, 1), 1);
    expect(balance).toEqual(['ignore', 'balance', 'ignore', 'ignore', 'ignore']);
    expect(nextRole(balance, 1)).toEqual(['ignore', 'ignore', 'ignore', 'ignore', 'ignore']);
  });
});

describe('customCsvParser', () => {
  const sketch = sketchCsv(interCsv);
  const format: CustomCsvFormat = {
    id: 'inter',
    name: 'Inter · conta',
    header: sketch?.header ?? '',
    delimiter: ';',
    roles: sketch?.columns.map((column) => column.guess) ?? [],
    accountKind: 'checking',
  };

  it('detects and parses files with the taught header', () => {
    const parser = customCsvParser(format);
    expect(parser.detect(input(interCsv))).toBe(true);
    expect(parser.detect(input('data,valor,identificador,descricao\n'))).toBe(false);
    const result = parser.parse(input(interCsv));
    expect(result.issues).toEqual([]);
    expect(
      result.transactions.map((row) => [row.occurredOn, row.amountCents, row.rawDescription]),
    ).toEqual([
      ['2026-12-01', -8740, 'Mercado Bom Preço'],
      ['2026-12-02', -2390, 'Padaria Pão Dourado'],
      ['2026-12-05', 650000, 'Empresa X'],
    ]);
  });
});

describe('statements with a preamble', () => {
  const preambleCsv = [
    'Extrato de conta corrente',
    'Nome;Cliente Exemplo',
    'Agência;0001',
    'Conta;00.000000.0',
    'Período do extrato;01/11/2026 a 30/11/2026',
    '',
    'Lançamentos:',
    'Data;Descrição;Valor;Saldo',
    '04/11/2026;"Pix enviado',
    'Loja exemplo ltda";-125,90;874,10',
    '03/11/2026;"Debito visa electron brasil',
    '03/11 padaria do bairro";-13,00;1000,00',
    '01/11/2026;"Pix recebido',
    'Empresa ficticia sa";1013,00;1013,00',
  ].join('\n');

  it('finds the table below the account details', () => {
    const sketch = sketchCsv(preambleCsv);
    expect(sketch).toMatchObject({ delimiter: ';', rowCount: 3 });
    expect(sketch?.columns.map((column) => [column.name, column.guess])).toEqual([
      ['Data', 'date'],
      ['Descrição', 'description'],
      ['Valor', 'amount'],
      ['Saldo', 'balance'],
    ]);
  });

  it('reads the bank balance and the balance before the first row', () => {
    const sketch = sketchCsv(preambleCsv);
    const parser = customCsvParser({
      id: 'preamble',
      name: 'Banco exemplo · conta',
      header: sketch?.header ?? '',
      delimiter: ';',
      roles: sketch?.columns.map((column) => column.guess) ?? [],
      accountKind: 'checking',
    });
    expect(parser.parse(input(preambleCsv)).statement).toEqual({
      period: { start: '2026-11-01', end: '2026-11-05' },
      balance: { cents: 87410, on: '2026-11-04' },
      openingCents: 0,
    });
  });

  it('detects and parses the taught format, joining descriptions split over two lines', () => {
    const sketch = sketchCsv(preambleCsv);
    const parser = customCsvParser({
      id: 'preamble',
      name: 'Banco exemplo · conta',
      header: sketch?.header ?? '',
      delimiter: ';',
      roles: sketch?.columns.map((column) => column.guess) ?? [],
      accountKind: 'checking',
    });
    expect(parser.detect(input(preambleCsv))).toBe(true);
    const result = parser.parse(input(preambleCsv));
    expect(result.issues).toEqual([]);
    expect(
      result.transactions.map((row) => [row.occurredOn, row.amountCents, row.rawDescription]),
    ).toEqual([
      ['2026-11-04', -12590, 'Pix enviado Loja exemplo ltda'],
      ['2026-11-03', -1300, 'Debito visa electron brasil 03/11 padaria do bairro'],
      ['2026-11-01', 101300, 'Pix recebido Empresa ficticia sa'],
    ]);
  });
});

describe('date fixes', () => {
  it('suggests the last day of the month for a date that does not exist', () => {
    const result = rowsToTransactions([{ line: 18, cells: ['31/02/2026', '-23,90', 'Padaria'] }], {
      date: 0,
      amount: 1,
      description: 2,
    });
    expect(result.issues[0]).toMatchObject({
      reason: 'invalid-date',
      fix: { occurredOn: '2026-02-28', amountCents: -2390 },
    });
  });

  it('has no fix when the date is not a date at all', () => {
    const result = rowsToTransactions([{ line: 2, cells: ['ontem', '-1', 'x'] }], {
      date: 0,
      amount: 1,
      description: 2,
    });
    expect(result.issues[0]?.fix).toBeUndefined();
  });
});
