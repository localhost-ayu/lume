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
  lines: readonly DatedAmount[],
  manual: readonly (DatedAmount & { id: string })[],
  toleranceDays = 1,
): (string | null)[] {
  const used = new Set<string>();
  return lines.map((line) => {
    let best: { id: string; distance: number } | null = null;
    for (const candidate of manual) {
      if (used.has(candidate.id) || candidate.amountCents !== line.amountCents) {
        continue;
      }
      const distance = Math.abs(daysBetween(candidate.occurredOn, line.occurredOn));
      if (distance <= toleranceDays && (!best || distance < best.distance)) {
        best = { id: candidate.id, distance };
      }
    }
    if (best) {
      used.add(best.id);
    }
    return best?.id ?? null;
  });
}
