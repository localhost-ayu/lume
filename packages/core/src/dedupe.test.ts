import { describe, expect, it } from 'vitest';
import {
  crossAccountMatches,
  dedupeHash,
  dedupeHashes,
  hashText,
  matchManualDuplicates,
} from './dedupe';

const coffee = {
  accountId: 'acc',
  occurredOn: '2026-11-03',
  amountCents: -650,
  merchantKey: 'cafe',
};

describe('hashText', () => {
  it('is deterministic and 16 hex chars', () => {
    expect(hashText('lume')).toBe(hashText('lume'));
    expect(hashText('lume')).toMatch(/^[0-9a-f]{16}$/);
    expect(hashText('lume')).not.toBe(hashText('lumen'));
  });
});

describe('dedupeHashes', () => {
  it('keeps two identical purchases on the same day apart', () => {
    const [first, second] = dedupeHashes([coffee, coffee]);
    expect(first).not.toBe(second);
    expect(first).toBe(dedupeHash(coffee, 1));
  });

  it('matches the same rows exported twice', () => {
    expect(dedupeHashes([coffee, coffee])).toEqual(dedupeHashes([coffee, coffee]));
  });

  it('depends on the account', () => {
    expect(dedupeHash(coffee)).not.toBe(dedupeHash({ ...coffee, accountId: 'other' }));
  });
});

describe('matchManualDuplicates', () => {
  const manual = [
    { id: 'm1', occurredOn: '2026-11-03', amountCents: -3290 },
    { id: 'm2', occurredOn: '2026-11-04', amountCents: -3290 },
    { id: 'm3', occurredOn: '2026-11-10', amountCents: -1000 },
  ];

  it('pairs each manual transaction once, closest date first', () => {
    expect(
      matchManualDuplicates(
        [
          { occurredOn: '2026-11-04', amountCents: -3290 },
          { occurredOn: '2026-11-04', amountCents: -3290 },
          { occurredOn: '2026-11-04', amountCents: -3290 },
        ],
        manual,
      ),
    ).toEqual(['m2', 'm1', null]);
  });

  it('keeps a stand-in for the transfer line, whatever the order of the file', () => {
    const lines = [
      { occurredOn: '2026-11-15', amountCents: 15000 },
      { occurredOn: '2026-11-14', amountCents: 15000 },
      { occurredOn: '2026-11-16', amountCents: 15000, isTransfer: true },
    ];
    const standIn = { id: 's', occurredOn: '2026-11-14', amountCents: 15000, isStandIn: true };
    expect(matchManualDuplicates(lines, [standIn])).toEqual([null, null, 's']);
    expect(matchManualDuplicates(lines.slice(0, 2), [standIn])).toEqual([null, 's']);
    expect(
      matchManualDuplicates([{ occurredOn: '2026-11-16', amountCents: 15000 }], [standIn]),
    ).toEqual([null]);
  });

  it('ignores other amounts and dates beyond the tolerance', () => {
    expect(
      matchManualDuplicates(
        [
          { occurredOn: '2026-11-12', amountCents: -1000 },
          { occurredOn: '2026-11-10', amountCents: -1001 },
        ],
        manual,
      ),
    ).toEqual([null, null]);
  });
});

describe('crossAccountMatches', () => {
  const line = (day: number, amountCents: number, externalId: string | null = null) => ({
    occurredOn: `2026-11-${String(day).padStart(2, '0')}`,
    amountCents,
    merchantKey: `loja ${day}`,
    externalId,
  });
  const lines = [line(1, -100), line(2, -200), line(3, -300), line(4, -400)];

  it('names the other account that already has most lines', () => {
    const existing = lines.slice(0, 3).map((item) => ({ ...item, accountId: 'other' }));
    expect(crossAccountMatches(lines, existing, 'chosen')).toEqual({
      accountId: 'other',
      count: 3,
    });
  });

  it('matches by the bank id when there is one', () => {
    const withIds = lines.map((item, index) => ({ ...item, externalId: `F${index}` }));
    const existing = withIds.map((item) => ({ ...item, amountCents: 1, accountId: 'other' }));
    expect(crossAccountMatches(withIds, existing, 'chosen')?.count).toBe(4);
  });

  it('ignores the chosen account and small overlaps', () => {
    const same = lines.map((item) => ({ ...item, accountId: 'chosen' }));
    expect(crossAccountMatches(lines, same, 'chosen')).toBeNull();
    const two = lines.slice(0, 2).map((item) => ({ ...item, accountId: 'other' }));
    expect(crossAccountMatches(lines, two, 'chosen')).toBeNull();
  });

  it('needs half of the file', () => {
    const many = [...lines, ...lines.map((item) => ({ ...item, merchantKey: 'x' }))];
    const existing = lines.slice(0, 3).map((item) => ({ ...item, accountId: 'other' }));
    expect(crossAccountMatches(many, existing, 'chosen')).toBeNull();
  });
});
