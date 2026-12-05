import type { CategoryKind } from './categories';
import { addDays, isValidIsoDate, type IsoDate } from './dates';
import { parseMoney, type Cents } from './money';
import { normalizeText } from './text';

export type QuickAddTokenKind = 'amount' | 'date' | 'account' | 'tag' | 'text' | 'space';

export type QuickAddToken = { text: string; kind: QuickAddTokenKind };

export type QuickAddAccount = { id: string; name: string };

export type QuickAddResult = { tokens: QuickAddToken[] } & (
  | {
      ok: true;
      amountCents: Cents;
      kind: Exclude<CategoryKind, 'transfer'>;
      description: string;
      occurredOn: IsoDate;
      dateWritten: boolean;
      accountId: string | null;
      tags: string[];
    }
  | { ok: false; reason: 'empty' | 'missing-amount' }
);

const relativeDays: Record<string, number> = {
  hoje: 0,
  today: 0,
  ontem: -1,
  yesterday: -1,
  anteontem: -2,
};

const incomeWords = new Set(['recebi', 'reembolso', 'salario', 'freela', 'received', 'refund']);
const silentWords = new Set(['recebi', 'received']);
const accountWordMinimum = 3;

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

function parseAmountToken(token: string): { cents: Cents; sign: '+' | '-' | '' } | null {
  const first = token[0];
  const sign = first === '+' || first === '-' ? first : '';
  const unsigned = sign ? token.slice(1) : token;
  const cents = parseMoney(unsigned.replace(/^R\$/i, ''));
  return cents === null || cents === 0 ? null : { cents, sign };
}

function accountMatcher(accounts: readonly QuickAddAccount[]) {
  const byWord = new Map<string, string | null>();
  for (const account of accounts) {
    const name = normalizeText(account.name);
    byWord.set(name, account.id);
    const first = name.split(' ')[0] ?? '';
    if (first.length >= accountWordMinimum && first !== name) {
      byWord.set(first, byWord.has(first) ? null : account.id);
    }
  }
  return (token: string) => byWord.get(normalizeText(token)) ?? null;
}

export function parseQuickAdd(
  input: string,
  today: IsoDate,
  accounts: readonly QuickAddAccount[] = [],
): QuickAddResult {
  const tokens: QuickAddToken[] = input
    .split(/(\s+)/)
    .filter(Boolean)
    .map((text) => ({ text, kind: /^\s+$/.test(text) ? 'space' : 'text' }));
  const words = tokens.filter((token) => token.kind !== 'space');
  if (words.length === 0) {
    return { ok: false, reason: 'empty', tokens };
  }

  const findAccount = accountMatcher(accounts);
  let amount: { cents: Cents; sign: '+' | '-' | '' } | null = null;
  let occurredOn: IsoDate | null = null;
  let accountId: string | null = null;
  let incomeWord = false;
  const tags: string[] = [];
  const descriptionTokens: string[] = [];

  for (let i = 0; i < words.length; i++) {
    const word = words[i]!;
    const next = words[i + 1];
    if (!amount && /^R\$$/i.test(word.text) && next) {
      amount = parseAmountToken(`R$${next.text}`);
      if (amount) {
        word.kind = 'amount';
        next.kind = 'amount';
        i++;
        continue;
      }
    }
    if (!amount) {
      amount = parseAmountToken(word.text);
      if (amount) {
        word.kind = 'amount';
        continue;
      }
    }
    if (!occurredOn) {
      occurredOn = parseDateToken(word.text, today);
      if (occurredOn) {
        word.kind = 'date';
        continue;
      }
    }
    if (word.text.length > 1 && word.text.startsWith('#')) {
      word.kind = 'tag';
      tags.push(word.text.slice(1));
      continue;
    }
    if (!accountId) {
      accountId = findAccount(word.text);
      if (accountId) {
        word.kind = 'account';
        continue;
      }
    }
    const normalized = normalizeText(word.text);
    if (incomeWords.has(normalized)) {
      incomeWord = true;
    }
    if (!silentWords.has(normalized)) {
      descriptionTokens.push(word.text);
    }
  }

  if (!amount) {
    return { ok: false, reason: 'missing-amount', tokens };
  }

  const income = amount.sign === '+' || (amount.sign === '' && incomeWord);
  return {
    ok: true,
    tokens,
    amountCents: income ? amount.cents : -amount.cents,
    kind: income ? 'income' : 'expense',
    description: descriptionTokens.join(' '),
    occurredOn: occurredOn ?? today,
    dateWritten: occurredOn !== null,
    accountId,
    tags,
  };
}
