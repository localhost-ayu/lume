import { describe, expect, it } from 'vitest';
import { merchantKey } from './merchant';
import { recurrenceKey, withBillingDay, type RecurrenceSample } from './recurrence';
import { detectSubscriptions, findSubscription, subscriptionList } from './subscriptions';

describe('findSubscription', () => {
  it.each([
    ['NETFLIX.COM', 'Netflix'],
    ['Spotify P1A2B3C4', 'Spotify'],
    ['Google Youtube Member', 'YouTube Premium'],
    ['EPIC GAMES*FORTNITE', 'Fortnite Crew'],
    ['APPLE.COM/BILL', 'Apple'],
    ['Amazon Prime Canais', 'Amazon Prime'],
    ['Disney Plus', 'Disney+'],
    ['OPENAI *CHATGPT SUBSCR', 'ChatGPT'],
  ])('%s is %s', (raw, name) => {
    expect(findSubscription(merchantKey(raw))?.name).toBe(name);
  });

  it.each([
    'Discord Gift Bunnyraw',
    'Mercadolivre Mercado',
    'Supermercado Maximo',
    'Padaria Netflixx',
  ])('%s is not a subscription', (raw) => {
    expect(findSubscription(merchantKey(raw))).toBeNull();
  });
});

describe('detectSubscriptions', () => {
  const sample = (id: string, raw: string, occurredOn: string, amountCents: number) =>
    ({
      id,
      accountId: 'card',
      merchantKey: merchantKey(raw),
      description: raw,
      categoryId: null,
      occurredOn,
      amountCents,
    }) satisfies RecurrenceSample;

  it('suggests a monthly recurrence from a single charge', () => {
    const [candidate, ...rest] = detectSubscriptions([
      sample('1', 'NETFLIX.COM', '2026-11-20', -5_590),
      sample('2', 'Padaria', '2026-11-21', -1_200),
    ]);
    expect(rest).toHaveLength(0);
    expect(candidate).toMatchObject({
      description: 'Netflix',
      subscription: 'Netflix',
      cadence: 'monthly',
      expectedAmountCents: -5_590,
      nextExpectedOn: '2026-12-20',
      transactionIds: ['1'],
    });
  });

  it('uses the latest charge and skips known recurrences and refunds', () => {
    const samples = [
      sample('1', 'Spotify P1', '2026-10-05', -2_190),
      sample('2', 'Spotify P1', '2026-11-05', -2_190),
      sample('3', 'Spotify P1', '2026-11-06', 2_190),
    ];
    expect(detectSubscriptions(samples).map((candidate) => candidate.lastOccurredOn)).toEqual([
      '2026-11-05',
    ]);
    const known = new Set([recurrenceKey('card', merchantKey('Spotify P1'), -2_190)]);
    expect(detectSubscriptions(samples, known)).toEqual([]);
  });
});

describe('subscriptionList', () => {
  it('puts your own subscriptions first and matches them like the built-in ones', () => {
    const list = subscriptionList([
      { name: '  Clube do Café ', cadence: 'monthly' },
      { name: '***', cadence: 'yearly' },
    ]);
    expect(list[0]).toEqual({
      name: 'Clube do Café',
      patterns: ['clube do cafe'],
      cadence: 'monthly',
    });
    expect(list).toHaveLength(subscriptionList().length + 1);
    expect(findSubscription(merchantKey('PAG*CLUBE DO CAFE 12'), list)?.name).toBe('Clube do Café');
    expect(findSubscription(merchantKey('PAG*CLUBE DO CAFE 12'))).toBeNull();
  });
});

describe('withBillingDay', () => {
  it('keeps the month of the next charge', () => {
    expect(withBillingDay('2027-01-03', 15, '2026-12-03')).toBe('2027-01-15');
    expect(withBillingDay('2027-01-03', 1, '2026-12-03')).toBe('2027-01-01');
  });

  it('moves forward when the next charge is already late', () => {
    expect(withBillingDay('2026-11-20', 10, '2026-12-03')).toBe('2026-12-10');
    expect(withBillingDay('2026-11-20', 2, '2026-12-03')).toBe('2027-01-02');
  });

  it('clamps to short months', () => {
    expect(withBillingDay('2027-02-03', 31, '2027-01-20')).toBe('2027-02-28');
  });
});
