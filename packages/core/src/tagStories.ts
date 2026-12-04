import type { IsoDate } from './dates';
import type { Cents } from './money';

export type TaggedTransaction = {
  tagId: string;
  transactionId: string;
  occurredOn: IsoDate;
  amountCents: Cents;
  description: string;
  categoryId: string | null;
};

export type TagStory = {
  tagId: string;
  spentCents: Cents;
  count: number;
  firstOn: IsoDate | null;
  lastOn: IsoDate | null;
  byCategory: { categoryId: string | null; cents: Cents }[];
  latest: TaggedTransaction[];
};

const latestLimit = 4;

export function tagStories(
  tagIds: readonly string[],
  rows: readonly TaggedTransaction[],
): TagStory[] {
  return tagIds.map((tagId) => {
    const own = rows
      .filter((row) => row.tagId === tagId)
      .sort((a, b) => a.occurredOn.localeCompare(b.occurredOn));
    const categories = new Map<string | null, Cents>();
    let spentCents = 0;
    for (const row of own) {
      if (row.amountCents < 0) {
        spentCents -= row.amountCents;
        categories.set(row.categoryId, (categories.get(row.categoryId) ?? 0) - row.amountCents);
      }
    }
    return {
      tagId,
      spentCents,
      count: own.length,
      firstOn: own[0]?.occurredOn ?? null,
      lastOn: own.at(-1)?.occurredOn ?? null,
      byCategory: [...categories]
        .map(([categoryId, cents]) => ({ categoryId, cents }))
        .sort((a, b) => b.cents - a.cents),
      latest: own.slice(-latestLimit).reverse(),
    };
  });
}

export type MergeSuggestion = { sourceId: string; targetId: string; together: number };

export const minimumTogether = 3;

export function mergeSuggestions(
  stories: readonly TagStory[],
  rows: readonly TaggedTransaction[],
  dismissed: ReadonlySet<string> = new Set(),
): MergeSuggestion[] {
  const tagsByTransaction = new Map<string, string[]>();
  for (const row of rows) {
    tagsByTransaction.set(row.transactionId, [
      ...(tagsByTransaction.get(row.transactionId) ?? []),
      row.tagId,
    ]);
  }
  const pairs = new Map<string, number>();
  for (const tags of tagsByTransaction.values()) {
    const sorted = [...new Set(tags)].sort();
    for (let i = 0; i < sorted.length; i++) {
      for (let j = i + 1; j < sorted.length; j++) {
        const key = `${sorted[i]}|${sorted[j]}`;
        pairs.set(key, (pairs.get(key) ?? 0) + 1);
      }
    }
  }
  const sizeOf = new Map(stories.map((story) => [story.tagId, story.spentCents]));
  return [...pairs]
    .filter(([key, together]) => together >= minimumTogether && !dismissed.has(key))
    .map(([key, together]) => {
      const [first = '', second = ''] = key.split('|');
      const firstBigger = (sizeOf.get(first) ?? 0) >= (sizeOf.get(second) ?? 0);
      return {
        sourceId: firstBigger ? second : first,
        targetId: firstBigger ? first : second,
        together,
      };
    })
    .sort((a, b) => b.together - a.together);
}

export function pairKey(a: string, b: string): string {
  return [a, b].sort().join('|');
}

export type Bubble = { x: number; y: number; r: number };

export function bubbleRadius(spentCents: Cents): number {
  return 26 + Math.sqrt(Math.max(0, spentCents) / 100) * 1.43;
}

function overlaps(candidate: Bubble, placed: readonly Bubble[], gap: number): boolean {
  return placed.some(
    (other) =>
      Math.hypot(candidate.x - other.x, candidate.y - other.y) < candidate.r + other.r + gap,
  );
}

export function bubbleLayout(
  radii: readonly number[],
  width: number,
  height: number,
  gap = 10,
): Bubble[] {
  const order = radii.map((r, index) => ({ r, index })).sort((a, b) => b.r - a.r);
  const total = order.reduce((sum, item) => sum + Math.PI * (item.r + gap) ** 2, 0);
  const scale = Math.min(1, Math.sqrt((width * height * 0.55) / Math.max(total, 1)));
  const placed: Bubble[] = [];
  const result: Bubble[] = new Array(radii.length);
  const center = { x: width / 2, y: height / 2 };
  for (const { r: raw, index } of order) {
    const r = raw * scale;
    let spot: Bubble = { ...center, r };
    for (let step = 0; step < 2000; step++) {
      const angle = step * 0.5;
      const distance = step * 1.5;
      const candidate = {
        x: center.x + Math.cos(angle) * distance * (width / height),
        y: center.y + Math.sin(angle) * distance,
        r,
      };
      const inside =
        candidate.x - r >= 0 &&
        candidate.x + r <= width &&
        candidate.y - r >= 0 &&
        candidate.y + r <= height;
      if (inside && !overlaps(candidate, placed, gap)) {
        spot = candidate;
        break;
      }
    }
    const rounded = {
      x: Math.round(spot.x),
      y: Math.round(spot.y),
      r: Math.round(spot.r),
    };
    placed.push(rounded);
    result[index] = rounded;
  }
  return result;
}
