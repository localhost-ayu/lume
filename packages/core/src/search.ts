import type { IsoDate } from './dates';
import type { Cents } from './money';
import { normalizeText } from './text';

export type SearchAccountKind = 'checking' | 'credit_card' | 'cash' | 'savings';

export type SearchVocabulary = {
  categories: readonly { id: string; name: string }[];
  accounts: readonly { id: string; name: string; kind: SearchAccountKind }[];
  today?: IsoDate;
};

export type SearchToken =
  | { type: 'text'; word: string; value: string }
  | { type: 'amount'; word: string; op: '>' | '<'; cents: Cents }
  | { type: 'month'; word: string; month: number; year: number | null }
  | { type: 'year'; word: string; year: number }
  | { type: 'tag'; word: string; value: string }
  | { type: 'account'; word: string; accountIds: string[] }
  | { type: 'category'; word: string; categoryId: string }
  | { type: 'direction'; word: string; direction: 'in' | 'out' };

export type SearchTokenType = SearchToken['type'];

export type SearchItem = {
  description: string;
  categoryId: string | null;
  categoryName: string;
  splits?: readonly { categoryId: string | null; categoryName: string; amountCents: Cents }[];
  accountId: string;
  tagNames: readonly string[];
  amountCents: Cents;
  occurredOn: string;
};

const monthWords: Record<string, number> = {};
[
  ['jan', 'janeiro', 'january'],
  ['fev', 'fevereiro', 'feb', 'february'],
  ['mar', 'marco', 'march'],
  ['abr', 'abril', 'apr', 'april'],
  ['mai', 'maio', 'may'],
  ['jun', 'junho', 'june'],
  ['jul', 'julho', 'july'],
  ['ago', 'agosto', 'aug', 'august'],
  ['set', 'setembro', 'sep', 'september'],
  ['out', 'outubro', 'oct', 'october'],
  ['nov', 'novembro', 'november'],
  ['dez', 'dezembro', 'dec', 'december'],
].forEach((words, index) => words.forEach((word) => (monthWords[word] = index + 1)));

export function monthNumber(word: string): number | null {
  return monthWords[normalizeText(word)] ?? null;
}

const kindWords: Record<string, SearchAccountKind> = {
  cartao: 'credit_card',
  credito: 'credit_card',
  card: 'credit_card',
  corrente: 'checking',
  checking: 'checking',
  reserva: 'savings',
  poupanca: 'savings',
  savings: 'savings',
  dinheiro: 'cash',
  cash: 'cash',
};

const outWords = new Set(['gasto', 'gastos', 'saida', 'saidas', 'expense', 'expenses']);
const inWords = new Set(['entrada', 'entradas', 'income']);

const yearPattern = /^20\d{2}$/;
const amountPattern = /^(>=|<=|>|<)(\d+(?:[.,]\d{1,2})?)$/;

export function searchWords(query: string): string[] {
  return query.trim() ? query.trim().split(/\s+/) : [];
}

function parseWord(word: string, vocabulary: SearchVocabulary): SearchToken {
  const normalized = normalizeText(word);
  const amount = normalized.match(amountPattern);
  if (amount) {
    const op = amount[1]?.startsWith('>') ? '>' : '<';
    const cents = Math.round(Number((amount[2] ?? '0').replace(',', '.')) * 100);
    return { type: 'amount', word, op, cents };
  }
  if (normalized.startsWith('#') && normalized.length > 1) {
    return { type: 'tag', word, value: normalized.slice(1) };
  }
  const month = monthWords[normalized];
  if (month) {
    return { type: 'month', word, month, year: null };
  }
  if (yearPattern.test(normalized)) {
    return { type: 'year', word, year: Number(normalized) };
  }
  if (outWords.has(normalized) || inWords.has(normalized)) {
    return { type: 'direction', word, direction: outWords.has(normalized) ? 'out' : 'in' };
  }
  const spaced = normalized.replace(/[-_]/g, ' ');
  const category = vocabulary.categories.find((item) => normalizeText(item.name) === spaced);
  if (category) {
    return { type: 'category', word, categoryId: category.id };
  }
  const named = vocabulary.accounts.filter((item) => normalizeText(item.name) === spaced);
  const kind = kindWords[normalized];
  const accountIds = named.length
    ? named.map((item) => item.id)
    : kind
      ? vocabulary.accounts.filter((item) => item.kind === kind).map((item) => item.id)
      : [];
  if (accountIds.length > 0) {
    return { type: 'account', word, accountIds };
  }
  return { type: 'text', word, value: normalized };
}

function latestYear(month: number, today: IsoDate): number {
  const year = Number(today.slice(0, 4));
  return month <= monthOf(today) ? year : year - 1;
}

export function parseSearch(query: string, vocabulary: SearchVocabulary): SearchToken[] {
  const tokens = searchWords(query).map((word) => parseWord(word, vocabulary));
  const { today } = vocabulary;
  if (!today || tokens.some((token) => token.type === 'year')) {
    return tokens;
  }
  return tokens.map((token) =>
    token.type === 'month' ? { ...token, year: latestYear(token.month, today) } : token,
  );
}

function monthOf(isoDate: string): number {
  return Number(isoDate.slice(5, 7));
}

function yearOf(isoDate: string): number {
  return Number(isoDate.slice(0, 4));
}

function matchesToken(item: SearchItem, token: SearchToken): boolean {
  switch (token.type) {
    case 'text':
      return normalizeText(`${item.description} ${item.categoryName}`).includes(token.value);
    case 'amount':
      return token.op === '>'
        ? Math.abs(item.amountCents) >= token.cents
        : Math.abs(item.amountCents) < token.cents;
    case 'month':
      return (
        monthOf(item.occurredOn) === token.month &&
        (token.year === null || yearOf(item.occurredOn) === token.year)
      );
    case 'year':
      return yearOf(item.occurredOn) === token.year;
    case 'tag':
      return item.tagNames.some((name) => normalizeText(name).startsWith(token.value));
    case 'account':
      return token.accountIds.includes(item.accountId);
    case 'category':
      return item.categoryId === token.categoryId;
    case 'direction':
      return token.direction === 'out' ? item.amountCents < 0 : item.amountCents > 0;
  }
}

const anyOfTypes = new Set<SearchTokenType>(['category', 'account', 'month', 'year']);

function matchesTokens(item: SearchItem, tokens: readonly SearchToken[]): boolean {
  const anyOf = new Map<SearchTokenType, boolean>();
  for (const token of tokens) {
    const matched = matchesToken(item, token);
    if (anyOfTypes.has(token.type)) {
      anyOf.set(token.type, (anyOf.get(token.type) ?? false) || matched);
    } else if (!matched) {
      return false;
    }
  }
  return [...anyOf.values()].every(Boolean);
}

function matchedParts(item: SearchItem, tokens: readonly SearchToken[]) {
  const parts = item.splits?.length ? item.splits : [item];
  return parts.filter(({ categoryId, categoryName }) =>
    matchesTokens({ ...item, categoryId, categoryName }, tokens),
  );
}

export function matchesSearch(item: SearchItem, tokens: readonly SearchToken[]): boolean {
  return matchedParts(item, tokens).length > 0;
}

export function matchedCents(item: SearchItem, tokens: readonly SearchToken[]): Cents {
  return matchedParts(item, tokens).reduce((sum, part) => sum + part.amountCents, 0);
}

export function filterSearch<T extends SearchItem>(
  items: readonly T[],
  tokens: readonly SearchToken[],
): T[] {
  return items.filter((item) => matchesSearch(item, tokens));
}

export function strongestFilter(
  items: readonly SearchItem[],
  tokens: readonly SearchToken[],
): { index: number; count: number } | null {
  let best: { index: number; count: number } | null = null;
  tokens.forEach((_, index) => {
    const count = filterSearch(
      items,
      tokens.filter((__, other) => other !== index),
    ).length;
    if (!best || count > best.count) {
      best = { index, count };
    }
  });
  return best;
}

export function withoutWord(query: string, index: number): string {
  return searchWords(query)
    .filter((_, other) => other !== index)
    .join(' ');
}

export function toggleWords(query: string, words: readonly string[]): string {
  const current = searchWords(query);
  const normalized = words.map(normalizeText);
  const present = normalized.every((word) => current.some((item) => normalizeText(item) === word));
  return present
    ? current.filter((item) => !normalized.includes(normalizeText(item))).join(' ')
    : [...current, ...words].join(' ');
}

export type AmountBin = { min: Cents; max: Cents | null };

export const amountBins: readonly AmountBin[] = [
  { min: 0, max: 2000 },
  { min: 2000, max: 5000 },
  { min: 5000, max: 10000 },
  { min: 10000, max: 20000 },
  { min: 20000, max: 50000 },
  { min: 50000, max: 100000 },
  { min: 100000, max: null },
];

export function binWords(bin: AmountBin): string[] {
  const words: string[] = [];
  if (bin.min > 0) {
    words.push(`>${bin.min / 100}`);
  }
  if (bin.max !== null) {
    words.push(`<${bin.max / 100}`);
  }
  return words;
}

export function binCounts(items: readonly SearchItem[]): number[] {
  return amountBins.map(
    (bin) =>
      items.filter((item) => {
        const value = Math.abs(item.amountCents);
        return value >= bin.min && (bin.max === null || value < bin.max);
      }).length,
  );
}

export function nameWord(name: string): string {
  return normalizeText(name).replace(/\s+/g, '-');
}

export function withoutType(tokens: readonly SearchToken[], type: SearchTokenType) {
  return tokens.filter((token) => token.type !== type);
}

export function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(
        (previous[j] ?? 0) + 1,
        (current[j - 1] ?? 0) + 1,
        (previous[j - 1] ?? 0) + cost,
      );
    }
    previous = current;
  }
  return previous[b.length] ?? 0;
}

export function closestWord(word: string, texts: readonly string[]): string | null {
  const target = normalizeText(word);
  const limit = Math.max(1, Math.floor(target.length / 3));
  const counts = new Map<string, number>();
  for (const text of texts) {
    for (const candidate of normalizeText(text).split(/[^a-z0-9]+/)) {
      if (candidate.length >= 3 && candidate !== target) {
        counts.set(candidate, (counts.get(candidate) ?? 0) + 1);
      }
    }
  }
  let best: { word: string; distance: number; count: number } | null = null;
  for (const [candidate, count] of counts) {
    const distance = candidate.startsWith(target) ? 0.5 : editDistance(target, candidate);
    if (
      distance <= limit &&
      (!best || distance < best.distance || (distance === best.distance && count > best.count))
    ) {
      best = { word: candidate, distance, count };
    }
  }
  return best?.word ?? null;
}

export function suggestQuery(
  query: string,
  items: readonly SearchItem[],
  vocabulary: SearchVocabulary,
): { word: string; query: string; count: number } | null {
  const words = searchWords(query);
  const descriptions = items.map((item) => item.description);
  const tokens = parseSearch(query, vocabulary);
  for (const [index, token] of tokens.entries()) {
    const word = token.type === 'text' ? closestWord(token.value, descriptions) : null;
    if (word) {
      const fixed = words.map((item, position) => (position === index ? word : item)).join(' ');
      const count = filterSearch(items, parseSearch(fixed, vocabulary)).length;
      if (count > 0) {
        return { word, query: fixed, count };
      }
    }
  }
  return null;
}
