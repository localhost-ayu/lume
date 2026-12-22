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
  const totalCents = transactions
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
    totalCents,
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
};

export function closedStatementRange(today: IsoDate, closingDay: number): DateRange {
  const open = openStatementRange(today, closingDay);
  return financialMonth(addDays(open.start, -1), closingDay);
}

function chargedIn(transactions: readonly CardTransaction[], range: DateRange): number {
  return transactions
    .filter((transaction) => isInRange(transaction.occurredOn, range) && !isPayment(transaction))
    .reduce((sum, transaction) => sum - transaction.amountCents, 0);
}

export function statementHistory(
  transactions: readonly CardTransaction[],
  today: IsoDate,
  closingDay: number,
  count: number,
): { range: DateRange; totalCents: number }[] {
  const statements: { range: DateRange; totalCents: number }[] = [];
  let range = closedStatementRange(today, closingDay);
  for (let index = 0; index < count; index++) {
    statements.unshift({ range, totalCents: chargedIn(transactions, range) });
    range = closedStatementRange(range.start, closingDay);
  }
  const first = statements.findIndex((statement) => statement.totalCents !== 0);
  return first < 0 ? [] : statements.slice(first);
}

export function dueBill(
  transactions: readonly CardTransaction[],
  today: IsoDate,
  closingDay: number,
  dueDay: number | null,
): DueBill {
  const range = closedStatementRange(today, closingDay);
  const charged = chargedIn(transactions, range);
  const paid = transactions
    .filter((transaction) => transaction.occurredOn >= range.end && isPayment(transaction))
    .reduce((sum, transaction) => sum + transaction.amountCents, 0);
  return {
    range,
    dueOn: dueDay === null ? null : statementDueDate(range, dueDay),
    owedCents: Math.max(0, charged - paid),
  };
}
