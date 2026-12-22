import { transferWindowDays } from './transfers';
import type { Cents } from './money';
import { daysBetween, type IsoDate } from './dates';

export function hashText(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

export type DedupeInput = {
  accountId: string;
  occurredOn: IsoDate;
  amountCents: Cents;
  merchantKey: string;
};

export function dedupeHash(input: DedupeInput, occurrence = 1): string {
  return hashText(
    [input.accountId, input.occurredOn, input.amountCents, input.merchantKey, occurrence].join('|'),
  );
}

export function dedupeHashes(inputs: readonly DedupeInput[]): string[] {
  const seen = new Map<string, number>();
  return inputs.map((input) => {
    const base = dedupeHash(input, 0);
    const occurrence = (seen.get(base) ?? 0) + 1;
    seen.set(base, occurrence);
    return dedupeHash(input, occurrence);
  });
}

export type DatedAmount = {
  occurredOn: IsoDate;
  amountCents: Cents;
};

export function matchManualDuplicates(
  lines: readonly (DatedAmount & { isTransfer?: boolean })[],
  manual: readonly (DatedAmount & { id: string; isStandIn?: boolean })[],
): (string | null)[] {
  const options = lines.flatMap((line, index) =>
    manual.flatMap((candidate) => {
      const distance = Math.abs(daysBetween(candidate.occurredOn, line.occurredOn));
      const isNamed = !!candidate.isStandIn && !!line.isTransfer;
      return candidate.amountCents === line.amountCents &&
        distance <= (isNamed ? transferWindowDays : 1)
        ? [{ index, id: candidate.id, distance, isNamed }]
        : [];
    }),
  );
  options.sort((a, b) => Number(b.isNamed) - Number(a.isNamed) || a.distance - b.distance);
  const matches: (string | null)[] = lines.map(() => null);
  const used = new Set<string>();
  for (const { index, id } of options) {
    if (!matches[index] && !used.has(id)) {
      matches[index] = id;
      used.add(id);
    }
  }
  return matches;
}

export type LineFingerprint = {
  occurredOn: IsoDate;
  amountCents: Cents;
  merchantKey: string;
  externalId: string | null;
};

export type CrossAccountMatch = { accountId: string; count: number };

const crossAccountMinimum = 3;
const crossAccountShare = 0.5;

function lineKey(line: LineFingerprint): string {
  return [line.occurredOn, line.amountCents, line.merchantKey].join('|');
}

export function crossAccountMatches(
  lines: readonly LineFingerprint[],
  existing: readonly (LineFingerprint & { accountId: string })[],
  chosenAccountId: string,
): CrossAccountMatch | null {
  const counts = new Map<string, number>();
  const byAccount = new Map<string, (LineFingerprint & { accountId: string })[]>();
  for (const row of existing) {
    if (row.accountId !== chosenAccountId) {
      byAccount.set(row.accountId, [...(byAccount.get(row.accountId) ?? []), row]);
    }
  }
  for (const [accountId, rows] of byAccount) {
    const externalIds = new Set(rows.flatMap((row) => (row.externalId ? [row.externalId] : [])));
    const keys = new Map<string, number>();
    for (const row of rows) {
      keys.set(lineKey(row), (keys.get(lineKey(row)) ?? 0) + 1);
    }
    let count = 0;
    for (const line of lines) {
      const key = lineKey(line);
      if (line.externalId && externalIds.has(line.externalId)) {
        count++;
      } else if ((keys.get(key) ?? 0) > 0) {
        keys.set(key, (keys.get(key) ?? 0) - 1);
        count++;
      }
    }
    counts.set(accountId, count);
  }
  const [best] = [...counts].sort((a, b) => b[1] - a[1]);
  if (!best) {
    return null;
  }
  const [accountId, count] = best;
  return count >= crossAccountMinimum && count >= lines.length * crossAccountShare
    ? { accountId, count }
    : null;
}
