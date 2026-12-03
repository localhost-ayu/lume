import { isValidIsoDate } from './dates';

export type CustomFieldType = 'text' | 'number' | 'date' | 'select';

export const customFieldTypes: readonly CustomFieldType[] = ['text', 'number', 'date', 'select'];

export const maxTextLength = 200;

export type CustomValueResult = { ok: true; value: string | null } | { ok: false };

const numberPattern = /^-?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?$|^-?\d+(?:\.\d+)?$/;

function parseNumber(text: string): string | null {
  if (!numberPattern.test(text)) {
    return null;
  }
  const normalized = text.includes(',') ? text.replaceAll('.', '').replace(',', '.') : text;
  const value = Number(normalized);
  return Number.isFinite(value) ? String(value) : null;
}

export function parseCustomValue(
  type: CustomFieldType,
  raw: string,
  options: readonly string[] = [],
): CustomValueResult {
  const text = raw.trim();
  if (!text) {
    return { ok: true, value: null };
  }
  switch (type) {
    case 'text':
      return { ok: true, value: text.slice(0, maxTextLength) };
    case 'number': {
      const value = parseNumber(text);
      return value === null ? { ok: false } : { ok: true, value };
    }
    case 'date':
      return isValidIsoDate(text) ? { ok: true, value: text } : { ok: false };
    case 'select':
      return options.includes(text) ? { ok: true, value: text } : { ok: false };
  }
}

export function cleanOptions(options: readonly string[]): string[] {
  return [...new Set(options.map((option) => option.trim()).filter(Boolean))];
}
