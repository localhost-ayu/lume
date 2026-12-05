import { isValidIsoDate, type Cents, type IsoDate } from '@lume/core';

function splitDecimals(text: string): { integer: string; decimals: string } | null {
  const separatorIndex = Math.max(text.lastIndexOf(','), text.lastIndexOf('.'));
  if (separatorIndex < 0) {
    return { integer: text, decimals: '' };
  }
  const decimals = text.slice(separatorIndex + 1);
  if (decimals.length === 1 || decimals.length === 2) {
    return { integer: text.slice(0, separatorIndex), decimals };
  }
  return decimals.length === 3 ? { integer: text, decimals: '' } : null;
}

export function parseStatementAmount(raw: string): Cents | null {
  let text = raw.replace(/R\$|\s/g, '');
  const negative = /^\(.*\)$/.test(text) || text.startsWith('-') || text.endsWith('-');
  text = text.replace(/[()+-]/g, '');
  if (!/^\d[\d.,]*$/.test(text)) {
    return null;
  }
  const parts = splitDecimals(text);
  if (!parts) {
    return null;
  }
  const cents =
    Number(parts.integer.replace(/[.,]/g, '')) * 100 + Number(parts.decimals.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents)) {
    return null;
  }
  return negative && cents !== 0 ? -cents : cents;
}

function isoFrom(year: string, month: string, day: string): IsoDate | null {
  const iso = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  return isValidIsoDate(iso) ? iso : null;
}

export function closestStatementDate(raw: string): IsoDate | null {
  const parts = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/.exec(raw.trim());
  if (!parts) {
    return null;
  }
  const year = Number((parts[3] ?? '').length === 2 ? `20${parts[3]}` : parts[3]);
  const month = Number(parts[2]);
  const day = Number(parts[1]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return isoFrom(String(year), String(month), String(Math.min(day, lastDay)));
}

export function parseStatementDate(raw: string): IsoDate | null {
  const text = raw.trim();
  const iso = /^(\d{4})-?(\d{2})-?(\d{2})/.exec(text);
  if (iso) {
    return isoFrom(iso[1] ?? '', iso[2] ?? '', iso[3] ?? '');
  }
  const brazilian = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/.exec(text);
  if (brazilian) {
    const year = brazilian[3] ?? '';
    return isoFrom(year.length === 2 ? `20${year}` : year, brazilian[2] ?? '', brazilian[1] ?? '');
  }
  return null;
}

export function closestStatementAmount(raw: string): Cents | null {
  const text = raw.trim();
  if (!/\d/.test(text)) {
    return null;
  }
  const debit = /\s?D$/i.test(text);
  const cleaned = text
    .replace(/\s?[DC]$/i, '')
    .replace(/(?<=\d)[oO]|[oO](?=\d)/g, '0')
    .replace(/[^\d.,()+-]/g, '');
  const value = parseStatementAmount(cleaned);
  if (value === null) {
    return null;
  }
  return debit && value > 0 ? -value : value;
}

const brokenText = /[ÂÃ][\u0080-¿ŒœŠšŸŽžƒˆ˜–—‘-‚“-„†-•…‰‹›€™]|â€/;

let windows1252Bytes: Map<string, number> | null = null;

function windows1252Byte(character: string): number | null {
  if (!windows1252Bytes) {
    const decoder = new TextDecoder('windows-1252');
    windows1252Bytes = new Map();
    for (let byte = 0; byte < 256; byte += 1) {
      windows1252Bytes.set(decoder.decode(new Uint8Array([byte])), byte);
    }
  }
  return windows1252Bytes.get(character) ?? null;
}

export function repairBrokenText(text: string): string | null {
  if (!brokenText.test(text)) {
    return null;
  }
  const bytes: number[] = [];
  for (const character of text) {
    const byte = windows1252Byte(character);
    if (byte === null) {
      return null;
    }
    bytes.push(byte);
  }
  try {
    const repaired = new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(bytes));
    return repaired === text ? null : repaired;
  } catch {
    return null;
  }
}
