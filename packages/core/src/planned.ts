import { daysBetween } from './dates';
import type { DatedAmount } from './dedupe';
import { merchantKey } from './merchant';
import { normalizeText } from './text';

export type PlannedEntry = DatedAmount & { id: string; description: string; isAhead: boolean };

export type PlannedMatch = { id: string; isSure: boolean };

export const plannedWindowDays = 5;
const plannedAmountDrift = 0.3;
const commonWords = new Set(
  'pix para por com dos das boleto pagamento pagto cartao conta compra debito credito'.split(' '),
);

function wordsOf(description: string): Set<string> {
  const text = `${normalizeText(description)} ${merchantKey(description)}`;
  return new Set(
    text.split(/[^a-z0-9]+/).filter((word) => /[a-z]{3}/.test(word) && !commonWords.has(word)),
  );
}

export function matchPlanned(
  lines: readonly (DatedAmount & { description: string })[],
  planned: readonly PlannedEntry[],
): (PlannedMatch | null)[] {
  const plannedWords = new Map(planned.map((entry) => [entry.id, wordsOf(entry.description)]));
  const options = lines.flatMap((line, index) => {
    const words = wordsOf(line.description);
    return planned.flatMap((entry) => {
      const days = Math.abs(daysBetween(entry.occurredOn, line.occurredOn));
      const drift = Math.abs(entry.amountCents - line.amountCents);
      const isNamed = [...(plannedWords.get(entry.id) ?? [])].some((word) => words.has(word));
      const isClose = drift <= Math.abs(entry.amountCents) * plannedAmountDrift;
      return days <= plannedWindowDays &&
        Math.sign(entry.amountCents) === Math.sign(line.amountCents) &&
        (drift === 0 || (isNamed && isClose))
        ? [{ index, id: entry.id, isSure: isNamed && entry.isAhead, drift, days }]
        : [];
    });
  });
  options.sort(
    (a, b) => Number(b.isSure) - Number(a.isSure) || a.drift - b.drift || a.days - b.days,
  );
  const matches: (PlannedMatch | null)[] = lines.map(() => null);
  const used = new Set<string>();
  for (const { index, id, isSure } of options) {
    if (!matches[index] && !used.has(id)) {
      matches[index] = { id, isSure };
      used.add(id);
    }
  }
  return matches;
}
