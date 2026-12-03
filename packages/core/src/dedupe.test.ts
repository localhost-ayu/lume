import { describe, expect, it } from 'vitest';
import { dedupeHash, dedupeHashes, hashText, matchManualDuplicates } from './dedupe';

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
