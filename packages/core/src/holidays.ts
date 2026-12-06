import { addDays, type IsoDate } from './dates';

const fixedHolidays = [
  '01-01',
  '04-21',
  '05-01',
  '09-07',
  '10-12',
  '11-02',
  '11-15',
  '11-20',
  '12-25',
];

function easterSunday(year: number): IsoDate {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

const holidayCache = new Map<number, Set<IsoDate>>();

export function bankHolidays(year: number): Set<IsoDate> {
  const cached = holidayCache.get(year);
  if (cached) {
    return cached;
  }
  const easter = easterSunday(year);
  const holidays = new Set<IsoDate>([
    ...fixedHolidays.map((day) => `${year}-${day}`),
    addDays(easter, -48),
    addDays(easter, -47),
    addDays(easter, -2),
    addDays(easter, 60),
  ]);
  holidayCache.set(year, holidays);
  return holidays;
}

function weekday(date: IsoDate): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

export function isHoliday(date: IsoDate): boolean {
  return bankHolidays(Number(date.slice(0, 4))).has(date);
}

export function isBankingDay(date: IsoDate): boolean {
  const day = weekday(date);
  return day !== 0 && day !== 6 && !isHoliday(date);
}

export function isBusinessDay(date: IsoDate): boolean {
  return weekday(date) !== 0 && !isHoliday(date);
}

export function isSaturday(date: IsoDate): boolean {
  return weekday(date) === 6;
}

export function nearestBankingDay(date: IsoDate, direction: 'before' | 'after'): IsoDate {
  const step = direction === 'before' ? -1 : 1;
  let day = date;
  while (!isBankingDay(day)) {
    day = addDays(day, step);
  }
  return day;
}
