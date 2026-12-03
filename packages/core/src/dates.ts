export type IsoDate = string;

export type DateRange = {
  start: IsoDate;
  end: IsoDate;
};

const isoDatePattern = /^(\d{4})-(\d{2})-(\d{2})$/;

function toUtcDate(date: IsoDate): Date {
  const match = isoDatePattern.exec(date);
  if (!match) {
    throw new RangeError(`Invalid ISO date: ${date}`);
  }
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

function fromUtcDate(date: Date): IsoDate {
  return date.toISOString().slice(0, 10);
}

export function isValidIsoDate(date: string): boolean {
  return isoDatePattern.test(date) && fromUtcDate(toUtcDate(date)) === date;
}

export function toIsoDate(date: Date): IsoDate {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDays(date: IsoDate, days: number): IsoDate {
  const result = toUtcDate(date);
  result.setUTCDate(result.getUTCDate() + days);
  return fromUtcDate(result);
}

function clampedDate(year: number, monthIndex: number, day: number): Date {
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, monthIndex, Math.min(day, lastDay)));
}

export function financialMonth(reference: IsoDate, startDay = 1): DateRange {
  if (!Number.isInteger(startDay) || startDay < 1 || startDay > 31) {
    throw new RangeError(`Invalid month start day: ${startDay}`);
  }
  const date = toUtcDate(reference);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const startThisMonth = clampedDate(year, month, startDay);
  const startMonth = date >= startThisMonth ? month : month - 1;
  return {
    start: fromUtcDate(clampedDate(year, startMonth, startDay)),
    end: fromUtcDate(clampedDate(year, startMonth + 1, startDay)),
  };
}

export function shiftFinancialMonth(range: DateRange, months: number, startDay = 1): DateRange {
  const start = toUtcDate(range.start);
  const shifted = clampedDate(start.getUTCFullYear(), start.getUTCMonth() + months, startDay);
  return financialMonth(fromUtcDate(shifted), startDay);
}

export function isInRange(date: IsoDate, range: DateRange): boolean {
  return date >= range.start && date < range.end;
}

export function daysInRange(range: DateRange): IsoDate[] {
  const days: IsoDate[] = [];
  for (let day = range.start; day < range.end; day = addDays(day, 1)) {
    days.push(day);
  }
  return days;
}

const dayMs = 24 * 60 * 60 * 1000;

export function daysBetween(from: IsoDate, to: IsoDate): number {
  return Math.round((toUtcDate(to).getTime() - toUtcDate(from).getTime()) / dayMs);
}

export function addMonths(date: IsoDate, months: number, anchorDay?: number): IsoDate {
  const source = toUtcDate(date);
  const day = anchorDay ?? source.getUTCDate();
  return fromUtcDate(clampedDate(source.getUTCFullYear(), source.getUTCMonth() + months, day));
}
