import { describe, expect, it } from 'vitest';
import { dedupeHash, dedupeHashes, hashText } from './dedupe';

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
