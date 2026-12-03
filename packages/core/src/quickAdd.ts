import type { CategoryKind } from './categories';
import { addDays, isValidIsoDate, type IsoDate } from './dates';
import { parseMoney, type Cents } from './money';
import { normalizeText } from './text';

export type QuickAddResult =
  | {
      ok: true;
      amountCents: Cents;
      kind: Exclude<CategoryKind, 'transfer'>;
      description: string;
      occurredOn: IsoDate;
    }
  | { ok: false; reason: 'empty' | 'missing-amount' };

const relativeDays: Record<string, number> = {
  hoje: 0,
  today: 0,
  ontem: -1,
  yesterday: -1,
  anteontem: -2,
};

function parseDayMonth(token: string, today: IsoDate): IsoDate | null {
  const match = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/.exec(token);
  if (!match) {
    return null;
  }
  const [, day = '', month = '', rawYear] = match;
  const currentYear = Number(today.slice(0, 4));
  const year = rawYear ? Number(rawYear.length === 2 ? `20${rawYear}` : rawYear) : currentYear;
  const date = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  if (!isValidIsoDate(date)) {
    return null;
  }
  return !rawYear && date > today ? `${year - 1}${date.slice(4)}` : date;
}

function parseDateToken(token: string, today: IsoDate): IsoDate | null {
  const offset = relativeDays[normalizeText(token)];
  if (offset !== undefined) {
    return addDays(today, offset);
  }
  return parseDayMonth(token, today);
}

function parseAmountToken(token: string): { cents: Cents; income: boolean } | null {
  const sign = token[0];
  const income = sign === '+';
  const unsigned = sign === '+' || sign === '-' ? token.slice(1) : token;
  const cents = parseMoney(unsigned.replace(/^R\$/i, ''));
  return cents === null || cents === 0 ? null : { cents, income };
}

export function parseQuickAdd(input: string, today: IsoDate): QuickAddResult {
  const tokens = input.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) {
    return { ok: false, reason: 'empty' };
  }

  let amount: { cents: Cents; income: boolean } | null = null;
  let occurredOn: IsoDate | null = null;
  const descriptionTokens: string[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i] ?? '';
    const withCurrency = /^R\$$/i.test(token) && tokens[i + 1] ? `R$${tokens[i + 1]}` : null;
    if (!amount && withCurrency) {
      amount = parseAmountToken(withCurrency);
      if (amount) {
        i++;
        continue;
      }
    }
    if (!amount) {
      amount = parseAmountToken(token);
      if (amount) {
        continue;
      }
    }
    if (!occurredOn) {
      occurredOn = parseDateToken(token, today);
      if (occurredOn) {
        continue;
      }
    }
    descriptionTokens.push(token);
  }

  if (!amount) {
    return { ok: false, reason: 'missing-amount' };
  }

  return {
    ok: true,
    amountCents: amount.income ? amount.cents : -amount.cents,
    kind: amount.income ? 'income' : 'expense',
    description: descriptionTokens.join(' '),
    occurredOn: occurredOn ?? today,
  };
}
