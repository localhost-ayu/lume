import {
  financialMonth,
  isInRange,
  shiftFinancialMonth,
  type IsoDate,
  type MonthStart,
} from './dates';
import { parseMoney, type Cents } from './money';
import { countsInTotals } from './monthSummary';
import { normalizeText } from './text';

type Listed = {
  occurredOn: IsoDate;
  amountCents: Cents;
  isTransfer: boolean;
  excluded: boolean;
};

export type DayGroup<T> = {
  date: IsoDate;
  items: T[];
  outCents: Cents;
};

export function groupByDay<T extends Listed>(transactions: readonly T[]): DayGroup<T>[] {
  const groups: DayGroup<T>[] = [];
  for (const transaction of transactions) {
    let group = groups.at(-1);
    if (!group || group.date !== transaction.occurredOn) {
      group = { date: transaction.occurredOn, items: [], outCents: 0 };
      groups.push(group);
    }
    group.items.push(transaction);
    if (countsInTotals(transaction) && transaction.amountCents < 0) {
      group.outCents += -transaction.amountCents;
    }
  }
  return groups;
}

export function listTotals(transactions: readonly Listed[]): { outCents: Cents; inCents: Cents } {
  let outCents = 0;
  let inCents = 0;
  for (const transaction of transactions) {
    if (!countsInTotals(transaction)) {
      continue;
    }
    if (transaction.amountCents < 0) {
      outCents += -transaction.amountCents;
    } else {
      inCents += transaction.amountCents;
    }
  }
  return { outCents, inCents };
}

export function matchesTransaction(
  transaction: { description: string; amountCents: Cents },
  query: string,
  extraTexts: readonly string[] = [],
): boolean {
  const needle = normalizeText(query);
  if (!needle) {
    return true;
  }
  const amount = parseMoney(needle.replace(/^[-+]/, '').replace(/^r\$\s*/, ''));
  if (amount !== null && Math.abs(transaction.amountCents) === amount) {
    return true;
  }
  return [transaction.description, ...extraTexts].some((text) =>
    normalizeText(text).includes(needle),
  );
}

export type PlaceMonth = { month: IsoDate; cents: Cents };

export function placeMonths(
  transactions: readonly (Listed & { merchantKey: string | null })[],
  merchantKey: string,
  reference: IsoDate,
  months: number,
  startDay: MonthStart = 1,
): PlaceMonth[] {
  const current = financialMonth(reference, startDay);
  return Array.from({ length: months }, (_, index) => {
    const range = shiftFinancialMonth(current, index - months + 1, startDay);
    const cents = transactions
      .filter(
        (transaction) =>
          transaction.merchantKey === merchantKey &&
          countsInTotals(transaction) &&
          isInRange(transaction.occurredOn, range),
      )
      .reduce((sum, transaction) => sum + Math.abs(transaction.amountCents), 0);
    return { month: range.start, cents };
  });
}
