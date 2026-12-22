import { merchantKey as toMerchantKey } from './merchant';
import {
  nextOccurrence,
  recurrenceKey,
  toleranceFor,
  type Cadence,
  type RecurrenceCandidate,
  type RecurrenceSample,
} from './recurrence';

export type KnownSubscription = {
  name: string;
  patterns: readonly string[];
  cadence: Cadence;
};

export const knownSubscriptions: readonly KnownSubscription[] = [
  { name: 'Netflix', patterns: ['netflix'], cadence: 'monthly' },
  { name: 'Spotify', patterns: ['spotify'], cadence: 'monthly' },
  {
    name: 'YouTube Premium',
    patterns: ['youtube premium', 'youtube member', 'youtubepremium'],
    cadence: 'monthly',
  },
  {
    name: 'Amazon Prime',
    patterns: ['amazon prime', 'amazonprime', 'prime video', 'primevideo'],
    cadence: 'monthly',
  },
  { name: 'Disney+', patterns: ['disney plus', 'disneyplus', 'disney'], cadence: 'monthly' },
  { name: 'Max', patterns: ['hbo max', 'hbomax'], cadence: 'monthly' },
  { name: 'Globoplay', patterns: ['globoplay'], cadence: 'monthly' },
  { name: 'Paramount+', patterns: ['paramount'], cadence: 'monthly' },
  { name: 'Crunchyroll', patterns: ['crunchyroll'], cadence: 'monthly' },
  { name: 'Deezer', patterns: ['deezer'], cadence: 'monthly' },
  {
    name: 'Apple',
    patterns: ['apple bill', 'icloud', 'apple music', 'apple tv'],
    cadence: 'monthly',
  },
  { name: 'Google One', patterns: ['google one', 'google storage'], cadence: 'monthly' },
  { name: 'Xbox Game Pass', patterns: ['xbox', 'game pass', 'gamepass'], cadence: 'monthly' },
  { name: 'PlayStation Plus', patterns: ['playstation', 'psn'], cadence: 'monthly' },
  { name: 'Nintendo Switch Online', patterns: ['nintendo'], cadence: 'monthly' },
  { name: 'Fortnite Crew', patterns: ['fortnite'], cadence: 'monthly' },
  { name: 'Discord Nitro', patterns: ['discord nitro'], cadence: 'monthly' },
  { name: 'Twitch', patterns: ['twitch'], cadence: 'monthly' },
  { name: 'ChatGPT', patterns: ['openai', 'chatgpt'], cadence: 'monthly' },
  { name: 'Microsoft 365', patterns: ['microsoft 365', 'msft', 'office 365'], cadence: 'monthly' },
  { name: 'Adobe', patterns: ['adobe'], cadence: 'monthly' },
  { name: 'Canva', patterns: ['canva'], cadence: 'monthly' },
  { name: 'Duolingo', patterns: ['duolingo'], cadence: 'monthly' },
  { name: 'Wellhub', patterns: ['wellhub', 'gympass'], cadence: 'monthly' },
  { name: 'Smart Fit', patterns: ['smart fit', 'smartfit'], cadence: 'monthly' },
];

function containsWords(merchantKey: string, pattern: string): boolean {
  return ` ${merchantKey} `.includes(` ${pattern} `);
}

export type CustomSubscription = {
  name: string;
  cadence: Cadence;
};

export function subscriptionList(custom: readonly CustomSubscription[] = []): KnownSubscription[] {
  const own = custom.flatMap((item) => {
    const pattern = toMerchantKey(item.name);
    return pattern ? [{ name: item.name.trim(), patterns: [pattern], cadence: item.cadence }] : [];
  });
  return [...own, ...knownSubscriptions];
}

export function findSubscription(
  merchantKey: string,
  list: readonly KnownSubscription[] = knownSubscriptions,
): KnownSubscription | null {
  if (!merchantKey) {
    return null;
  }
  return (
    list.find((subscription) =>
      subscription.patterns.some((pattern) => containsWords(merchantKey, pattern)),
    ) ?? null
  );
}

const chargesPerYear: Record<Cadence, number> = { weekly: 52, monthly: 12, yearly: 1 };

export type RadarItem<T> = { name: string; yearlyCents: number; recurrences: T[] };

export function subscriptionRadar<
  T extends { merchantKey: string; cadence: Cadence; expectedAmountCents: number },
>(recurrences: readonly T[], list: readonly KnownSubscription[] = knownSubscriptions) {
  const byName = new Map<string, RadarItem<T>>();
  for (const recurrence of recurrences) {
    const name = findSubscription(recurrence.merchantKey, list)?.name;
    if (!name || recurrence.expectedAmountCents >= 0) {
      continue;
    }
    const item = byName.get(name) ?? { name, yearlyCents: 0, recurrences: [] };
    item.yearlyCents -= recurrence.expectedAmountCents * chargesPerYear[recurrence.cadence];
    item.recurrences.push(recurrence);
    byName.set(name, item);
  }
  const items = [...byName.values()].sort((a, b) => b.yearlyCents - a.yearlyCents);
  const yearlyCents = items.reduce((sum, item) => sum + item.yearlyCents, 0);
  return { items, yearlyCents, monthlyCents: Math.round(yearlyCents / 12) };
}

export function detectSubscriptions(
  samples: readonly RecurrenceSample[],
  knownKeys: ReadonlySet<string> = new Set(),
  list: readonly KnownSubscription[] = knownSubscriptions,
): RecurrenceCandidate[] {
  const latestByKey = new Map<
    string,
    { sample: RecurrenceSample; subscription: KnownSubscription }
  >();
  for (const sample of samples) {
    if (sample.amountCents >= 0) {
      continue;
    }
    const subscription = findSubscription(sample.merchantKey, list);
    if (!subscription) {
      continue;
    }
    const key = recurrenceKey(sample.accountId, sample.merchantKey, sample.amountCents);
    if (knownKeys.has(key)) {
      continue;
    }
    const current = latestByKey.get(key);
    if (!current || current.sample.occurredOn < sample.occurredOn) {
      latestByKey.set(key, { sample, subscription });
    }
  }
  return [...latestByKey.entries()].map(([key, { sample, subscription }]) => ({
    key,
    accountId: sample.accountId,
    merchantKey: sample.merchantKey,
    description: subscription.name,
    categoryId: sample.categoryId,
    cadence: subscription.cadence,
    expectedAmountCents: sample.amountCents,
    toleranceCents: toleranceFor(sample.amountCents),
    lastOccurredOn: sample.occurredOn,
    nextExpectedOn: nextOccurrence(sample.occurredOn, subscription.cadence),
    transactionIds: [sample.id],
    subscription: subscription.name,
  }));
}
