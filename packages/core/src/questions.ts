import type { IsoDate } from './dates';
import { monthNumber } from './search';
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
    'meu minha meus minhas mes ano conta contas ' +
    'how much did i we have the on in at for my from month year'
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
    [/\b(?:n?este mes|n?esse mes|this month)\b/, monthWords(month, year)],
    [
      /\b(?:mes passado|ultimo mes|last month)\b/,
      month === 0 ? monthWords(11, year - 1) : monthWords(month - 1, year),
    ],
    [/\b(?:n?este ano|n?esse ano|this year)\b/, [String(year)]],
    [/\b(?:ano passado|last year)\b/, [String(year - 1)]],
  ];
  const found = periods.find(([pattern]) => pattern.test(text));
  return found ? { text: text.replace(found[0], ' '), words: found[1] } : { text, words: [] };
}

export function questionSearch(question: string, today: IsoDate): string | null {
  const clean = normalizeText(question)
    .replace(/[?!]|[.,](?!\d)/g, ' ')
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
  if (months.length > 0 && period.words.length > 0) {
    return null;
  }
  return [spent ? 'gastos' : 'entradas', ...subject, ...period.words].join(' ');
}
