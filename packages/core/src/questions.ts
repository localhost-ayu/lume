import { addDays, addMonths, type IsoDate } from './dates';
import type { Cents } from './money';
import { countsInTotals } from './monthSummary';
import {
  filterSearch,
  matchedCents,
  monthNumber,
  parseSearch,
  type SearchItem,
  type SearchToken,
  type SearchVocabulary,
} from './search';
import { normalizeText } from './text';

const spentWords = new Set(
  'gastei gasto gastos gastamos paguei pagamos saiu spend spent pay paid'.split(' '),
);
const earnedWords = new Set(
  'recebi recebemos entrou ganhei ganhamos earn earned receive received get'.split(' '),
);
const fillers = new Set(
  (
    'quanto eu nos foi ja que com o a os as um uma no na nos nas em de do da dos das ao pelo pela ' +
    'meu minha meus minhas conta contas e ' +
    'how much did i we have the on in at for my from and'
  ).split(' '),
);

// Words that change what is being asked. Dropping them would answer another question.
const unclear = new Set(
  (
    'mes meses ano anos semana semanas hoje ontem desde ate entre ' +
    'month months year years week weeks today yesterday since until through between'
  ).split(' '),
);

const monthNames = {
  pt: 'jan fev mar abr mai jun jul ago set out nov dez'.split(' '),
  en: 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' '),
};

function periodWords(text: string, today: IsoDate): { text: string; words: string[] } {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7)) - 1;
  const names = /\bhow\b/.test(text) ? monthNames.en : monthNames.pt;
  const monthWords = (index: number, of: number) => [names[index] ?? '', String(of)];
  const periods: [RegExp, string[]][] = [
    [
      /\b(?:mes passado|ultimo mes|last month)\b/,
      month === 0 ? monthWords(11, year - 1) : monthWords(month - 1, year),
    ],
    [/\b(?:ano passado|last year)\b/, [String(year - 1)]],
    [/\b(?:n?este mes|n?esse mes|no mes|this month)\b/, monthWords(month, year)],
    [/\b(?:n?este ano|n?esse ano|no ano|this year)\b/, [String(year)]],
  ];
  const found = periods.find(([pattern]) => pattern.test(text));
  return found ? { text: text.replace(found[0], ' '), words: found[1] } : { text, words: [] };
}

export function questionSearch(question: string, today: IsoDate): string | null {
  const clean = normalizeText(question)
    .replace(/[?!]|[.,](?!\d)/g, ' ')
    .replace(/\b(?:mes|ano|month|year) (?:de|of)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!/^(?:quanto|how much)\b/.test(clean)) {
    return null;
  }
  const period = periodWords(clean, today);
  const words = period.text.split(' ').filter(Boolean);
  const spent = words.some((word) => spentWords.has(word));
  const earned = words.some((word) => earnedWords.has(word));
  if (spent === earned) {
    return null;
  }
  const subject = words.filter(
    (word) => !fillers.has(word) && !spentWords.has(word) && !earnedWords.has(word),
  );
  const months = subject.filter((word) => monthNumber(word) !== null);
  const isRange = months.length > 1 && words.some((word) => word === 'a' || word === 'to');
  if (
    isRange ||
    subject.some((word) => unclear.has(word)) ||
    (months.length > 0 && period.words.length > 0)
  ) {
    return null;
  }
  return [spent ? 'gastos' : 'entradas', ...subject, ...period.words].join(' ');
}

export type QuestionItem = SearchItem & {
  isTransfer?: boolean;
  excluded?: boolean;
  pendingBillPayment?: boolean;
};

export type Answer = {
  query: string;
  cents: Cents;
  count: number;
  direction: 'in' | 'out';
  month: { start: IsoDate; end: IsoDate } | null;
};

function calendarMonth(tokens: readonly SearchToken[]): Answer['month'] {
  const months = tokens.filter((token) => token.type === 'month');
  const years = tokens.filter((token) => token.type === 'year');
  const year = months[0]?.year ?? years[0]?.year;
  if (months.length !== 1 || years.length > 1 || !months[0] || !year) {
    return null;
  }
  const start = `${year}-${String(months[0].month).padStart(2, '0')}-01`;
  return { start, end: addDays(addMonths(start, 1), -1) };
}

export function answerQuestion(
  question: string,
  items: readonly QuestionItem[],
  vocabulary: SearchVocabulary & { today: IsoDate },
): Answer | null {
  const query = questionSearch(question, vocabulary.today);
  if (!query) {
    return null;
  }
  const tokens = parseSearch(query, vocabulary);
  const found = filterSearch(items.filter(countsInTotals), tokens);
  if (found.length === 0 && tokens.some((token) => token.type === 'text')) {
    return null;
  }
  return {
    query,
    cents: Math.abs(found.reduce((sum, item) => sum + matchedCents(item, tokens), 0)),
    count: found.length,
    direction: tokens.some((token) => token.type === 'direction' && token.direction === 'in')
      ? 'in'
      : 'out',
    month: calendarMonth(tokens),
  };
}
