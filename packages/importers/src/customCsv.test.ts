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
      ['Saldo', 'ignore'],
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
