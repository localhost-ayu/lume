import { describe, expect, it } from 'vitest';
import { createUlid, ulidTime } from './ulid';

describe('createUlid', () => {
  it('produces 26 Crockford base32 characters', () => {
    expect(createUlid()).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
  });

  it('encodes the timestamp in the first 10 characters', () => {
    const time = Date.UTC(2026, 11, 3);
    expect(ulidTime(createUlid(time))).toBe(time);
  });

  it('sorts lexicographically by time', () => {
    const earlier = createUlid(1_000);
    const later = createUlid(2_000);
    expect(earlier < later).toBe(true);
  });

  it('uses the given random source', () => {
    const zeros = createUlid(0, (bytes) => bytes.fill(0));
    expect(zeros).toBe('0'.repeat(26));
  });

  it('rejects invalid times', () => {
    expect(() => createUlid(-1)).toThrow(RangeError);
    expect(() => createUlid(2 ** 48)).toThrow(RangeError);
  });
});
