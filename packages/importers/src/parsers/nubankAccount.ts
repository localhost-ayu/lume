import { headerKey, parseCsv } from '../csv';
import { rowsToTransactions } from '../tabular';
import type { StatementParser } from '../types';

const header = 'data,valor,identificador,descricao';

function firstLine(text: string): string {
  return text.split(/\r?\n/, 1)[0] ?? '';
}

export const nubankAccountCsv: StatementParser = {
  id: 'nubank-account-csv',
  label: 'Nubank — Conta (CSV)',
  institution: 'Nubank',
  accountKind: 'checking',
  detect: (input) => headerKey(firstLine(input.text).split(',')) === header,
  parse(input) {
    const [head, ...rows] = parseCsv(input.text, ',');
    if (!head || headerKey(head.cells) !== header) {
      return {
        transactions: [],
        issues: [{ line: 1, reason: 'missing-columns', content: head?.cells.join(',') ?? '' }],
      };
    }
    return rowsToTransactions(rows, { date: 0, amount: 1, externalId: 2, description: 3 });
  },
};
