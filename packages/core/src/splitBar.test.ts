import { describe, expect, it } from 'vitest';
import {
  addSplitPart,
  applySplitTemplate,
  mergeSplitPart,
  moveSplitBoundary,
  splitBoundaries,
  splitTemplate,
  transferReasons,
} from './splitBar';

describe('split bar', () => {
  it('builds running boundaries', () => {
    expect(splitBoundaries([19_840, 5_400, 3_500])).toEqual([19_840, 25_240, 28_740]);
  });

  it('moves a boundary, keeping the total and a minimum per part', () => {
    expect(moveSplitBoundary([19_840, 5_400, 3_500], 0, 20_003)).toEqual([20_000, 5_240, 3_500]);
    expect(moveSplitBoundary([19_840, 5_400, 3_500], 1, 99_999)).toEqual([19_840, 8_800, 100]);
    expect(moveSplitBoundary([19_840, 5_400, 3_500], 0, 0)).toEqual([100, 25_140, 3_500]);
    expect(moveSplitBoundary([1_000, 2_000], 1, 500)).toEqual([1_000, 2_000]);
  });

  it('adds a part by halving the largest one', () => {
    expect(addSplitPart([19_840, 5_400])).toEqual({ parts: [9_920, 9_920, 5_400], index: 1 });
    expect(addSplitPart([1_000, 3_333])).toEqual({ parts: [1_000, 1_663, 1_670], index: 2 });
  });

  it('merges a part into its neighbour', () => {
    expect(mergeSplitPart([100, 200, 300], 1)).toEqual([300, 300]);
    expect(mergeSplitPart([100, 200, 300], 0)).toEqual([300, 300]);
    expect(mergeSplitPart([100], 0)).toEqual([100]);
  });

  it('remembers shares and applies them to a new total without losing cents', () => {
    const template = splitTemplate([
      { categoryId: 'food', cents: 19_840 },
      { categoryId: 'home', cents: 5_400 },
      { categoryId: 'health', cents: 3_500 },
    ]);
    expect(template.map((part) => part.categoryId)).toEqual(['food', 'home', 'health']);
    const cents = applySplitTemplate(template, 10_001);
    expect(cents.reduce((sum, value) => sum + value, 0)).toBe(10_001);
    expect(cents).toEqual([6_904, 1_879, 1_218]);
  });

  it('explains why two transactions look like a transfer', () => {
    expect(transferReasons({ daysApart: 0 }, ['PIX ENVIADO', 'PIX RECEBIDO'])).toEqual([
      { kind: 'sameAmount' },
      { kind: 'sameDay' },
      { kind: 'ownAccounts' },
    ]);
    expect(transferReasons({ daysApart: 2 }, ['PAGAMENTO DE FATURA', 'x'])).toEqual([
      { kind: 'sameAmount' },
      { kind: 'daysApart', days: 2 },
      { kind: 'billPayment' },
    ]);
  });
});
