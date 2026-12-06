import { addDays, type DateRange } from '@lume/core';
import { formatShortcut } from '@lume/ui';
const dateFormatters = new Map<string, Intl.DateTimeFormat>();

function formatter(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${locale}:${JSON.stringify(options)}`;
  let cached = dateFormatters.get(key);
  if (!cached) {
    cached = new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' });
    dateFormatters.set(key, cached);
  }
  return cached;
}

function utc(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00Z`);
}

function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase() + text.slice(1);
}

export function formatDate(isoDate: string, locale: string): string {
  const parts = formatter(locale, { day: '2-digit', month: 'short' }).formatToParts(utc(isoDate));
  const day = parts.find((part) => part.type === 'day')?.value ?? '';
  const month = (parts.find((part) => part.type === 'month')?.value ?? '').replace('.', '');
  return locale === 'en' ? `${month} ${day}` : `${day} ${month}`;
}

export function formatMonth(isoDate: string, locale: string): string {
  const parts = formatter(locale, { month: 'long', year: 'numeric' }).formatToParts(utc(isoDate));
  const month = parts.find((part) => part.type === 'month')?.value ?? '';
  const year = parts.find((part) => part.type === 'year')?.value ?? '';
  return `${capitalize(month)} ${year}`;
}

export function centsToInput(cents: number, locale: string): string {
  const value = (Math.abs(cents) / 100).toFixed(2);
  return locale === 'pt-BR' ? value.replace('.', ',') : value;
}

export function customValueToInput(type: string, stored: string, locale: string): string {
  return type === 'number' && locale === 'pt-BR' ? stored.replace('.', ',') : stored;
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent);

export function shortcutLabel(combo: string): string {
  return formatShortcut(combo, isMac);
}

export function formatMonthName(isoDate: string, locale: string): string {
  const parts = formatter(locale, { month: 'long' }).formatToParts(utc(isoDate));
  return parts.find((part) => part.type === 'month')?.value ?? '';
}

export function formatMonthHeading(isoDate: string, today: string, locale: string): string {
  const name = formatMonthName(isoDate, locale);
  return isoDate.slice(0, 4) === today.slice(0, 4) ? name : `${name} ${isoDate.slice(0, 4)}`;
}

export function formatPeriod(range: DateRange, locale: string): string | null {
  if (range.start.endsWith('-01')) {
    return null;
  }
  return `${formatDate(range.start, locale)} – ${formatDate(addDays(range.end, -1), locale)}`;
}

export function dayOfMonth(isoDate: string): string {
  return isoDate.slice(8, 10);
}
