import type { DateRange } from '@lume/core';
import { addDays } from '@lume/core';
import { headerKey, parseCsv } from '../csv';
import { customCsvParser } from '../customCsv';
import type { StatementParser } from '../types';
import { parseStatementDate } from '../values';

const table = customCsvParser({
  id: 'santander',
  name: 'Santander',
  header: 'data,descricao,valor,saldo',
  delimiter: ';',
  roles: ['date', 'description', 'amount', 'balance'],
  accountKind: 'checking',
});

function preamble(text: string): Map<string, string> {
  return new Map(
    parseCsv(text.split(/\r?\n/).slice(0, 8).join('\n'), ';').map(({ cells }) => [
      headerKey(cells.slice(0, 1)),
      cells[1] ?? '',
    ]),
  );
}

function periodOf(text: string): DateRange | null {
  const [from, to] = (preamble(text).get('periodo do extrato') ?? '').split(/\s+a\s+/);
  const start = parseStatementDate(from ?? '');
  const last = parseStatementDate(to ?? '');
  return start && last && start <= last ? { start, end: addDays(last, 1) } : null;
}

export const santanderAccountCsv: StatementParser = {
  id: 'santander-account-csv',
  label: 'Santander — Conta (CSV)',
  institution: 'Santander',
  accountKind: 'checking',
  detect(input) {
    const facts = preamble(input.text);
    return (
      facts.has('extrato de conta corrente') &&
      facts.has('agencia') &&
      facts.has('conta') &&
      table.detect(input)
    );
  },
  parse(input) {
    const result = table.parse(input);
    const statement = result.statement;
    return statement
      ? { ...result, statement: { ...statement, period: periodOf(input.text) ?? statement.period } }
      : result;
  },
};
