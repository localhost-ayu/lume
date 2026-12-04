import { describe, expect, it } from 'vitest';
import { accountsTotal, pillarHeights } from './accountsTotal';

describe('accountsTotal', () => {
  it('adds only the accounts that count in the total, card debt included as negative', () => {
    expect(
      accountsTotal([
        { valueCents: 421035, includeInTotal: true },
        { valueCents: -134260, includeInTotal: true },
        { valueCents: 8500, includeInTotal: false },
      ]),
    ).toBe(286775);
  });
});

describe('pillarHeights', () => {
  it('scales against the largest balance, stretches debt downward and keeps a minimum', () => {
    expect(pillarHeights([827000, 421035, -134260, 0], 200, 60)).toEqual([
      { negative: false, height: 200 },
      { negative: false, height: 102 },
      { negative: true, height: 21 },
      { negative: false, height: 6 },
    ]);
  });

  it('caps debt at the space below the baseline', () => {
    expect(pillarHeights([-500, 100], 200, 60)[0]).toEqual({ negative: true, height: 60 });
  });
});
