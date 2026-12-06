import { headerKey, parseCsv } from '../csv';
import { rowsToTransactions } from '../tabular';
import type { StatementParser } from '../types';

const header = 'date,title,amount';

function firstLine(text: string): string {
  return text.split(/\r?\n/, 1)[0] ?? '';
}

export const nubankCardCsv: StatementParser = {
  id: 'nubank-card-csv',
  label: 'Nubank — Fatura do cartão (CSV)',
  institution: 'Nubank',
  accountKind: 'credit_card',
  detect: (input) => headerKey(firstLine(input.text).split(',')) === header,
  parse(input) {
    const [head, ...rows] = parseCsv(input.text, ',');
    if (!head || headerKey(head.cells) !== header) {
      return {
        transactions: [],
        issues: [{ line: 1, reason: 'missing-columns', content: head?.cells.join(',') ?? '' }],
      };
    }
    return rowsToTransactions(rows, { date: 0, description: 1, amount: 2, invertSign: true });
  },
};
