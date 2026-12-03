import { addMonths, financialMonth, isInRange, type DateRange, type IsoDate } from './dates';

export type CardStatement = {
  range: DateRange;
  dueOn: IsoDate | null;
  totalCents: number;
};

export type CardTransaction = {
  occurredOn: IsoDate;
  amountCents: number;
  isTransfer: boolean;
};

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
    .filter((transaction) => !transaction.isTransfer && isInRange(transaction.occurredOn, range))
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
