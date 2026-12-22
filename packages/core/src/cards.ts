import {
  addDays,
  addMonths,
  financialMonth,
  isInRange,
  type DateRange,
  type IsoDate,
} from './dates';
import { isBillPayment } from './transfers';

export type CardStatement = {
  range: DateRange;
  dueOn: IsoDate | null;
  totalCents: number;
};

export type CardTransaction = {
  occurredOn: IsoDate;
  amountCents: number;
  isTransfer: boolean;
  description: string;
};

function isPayment(transaction: CardTransaction): boolean {
  return (
    transaction.amountCents > 0 &&
    (transaction.isTransfer || isBillPayment(transaction.description))
  );
}

export function isValidMonthDay(day: number): boolean {
  return Number.isInteger(day) && day >= 1 && day <= 31;
}

export function openStatementRange(today: IsoDate, closingDay: number): DateRange {
  return financialMonth(today, closingDay);
}

export function statementDueDate(range: DateRange, dueDay: number): IsoDate {
  const sameMonth = addMonths(range.end, 0, dueDay);
  return sameMonth >= range.end ? sameMonth : addMonths(range.end, 1, dueDay);
}

export function openStatement(
  transactions: readonly CardTransaction[],
  today: IsoDate,
  closingDay: number,
  dueDay: number | null,
): CardStatement {
  const range = openStatementRange(today, closingDay);
  const spentCents = transactions
    .filter(
      (transaction) =>
        !transaction.isTransfer &&
        !isPayment(transaction) &&
        isInRange(transaction.occurredOn, range),
    )
    .reduce((sum, transaction) => sum - transaction.amountCents, 0);
  return {
    range,
    dueOn: dueDay === null ? null : statementDueDate(range, dueDay),
    totalCents: spentCents - dueBill(transactions, today, closingDay, dueDay).paidAheadCents,
  };
}

export function limitUsage(totalCents: number, limitCents: number): number {
  if (limitCents <= 0) {
    return 0;
  }
  return Math.max(0, totalCents) / limitCents;
}

export type DueBill = {
  range: DateRange;
  dueOn: IsoDate | null;
  owedCents: number;
  paidAheadCents: number;
};

export function closedStatementRange(today: IsoDate, closingDay: number): DateRange {
  const open = openStatementRange(today, closingDay);
  return financialMonth(addDays(open.start, -1), closingDay);
}

export function dueBill(
  transactions: readonly CardTransaction[],
  today: IsoDate,
  closingDay: number,
  dueDay: number | null,
): DueBill {
  const range = closedStatementRange(today, closingDay);
  const charged = transactions
    .filter((transaction) => isInRange(transaction.occurredOn, range) && !isPayment(transaction))
    .reduce((sum, transaction) => sum - transaction.amountCents, 0);
  const paid = transactions
    .filter((transaction) => transaction.occurredOn >= range.end && isPayment(transaction))
    .reduce((sum, transaction) => sum + transaction.amountCents, 0);
  // shortcut: a statement imported only in part still counts as paid ahead, until imports record the period they cover.
  const isImported =
    charged > 0 && transactions.some((transaction) => transaction.occurredOn < range.start);
  return {
    range,
    dueOn: dueDay === null ? null : statementDueDate(range, dueDay),
    owedCents: Math.max(0, charged - paid),
    paidAheadCents: isImported ? Math.max(0, paid - charged) : 0,
  };
}
