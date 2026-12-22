import { describe, expect, it } from 'vitest';
import { planEditor } from './useMonthPlan';

describe('planEditor', () => {
  it('keeps both of two quick changes and undoes just one', async () => {
    let saved: unknown;
    const edit = planEditor({
      get: async <T>() => saved as T | undefined,
      set: async (_key, value) => {
        await Promise.resolve();
        saved = value;
      },
    });
    const start = '2026-12-01';
    const [undoHome] = await Promise.all([
      edit(start, { amounts: { home: 100000 } }),
      edit(start, { amounts: { fun: 20000 } }),
    ]);
    expect(saved).toMatchObject({ [start]: { amounts: { home: 100000, fun: 20000 } } });
    await undoHome();
    expect(saved).toEqual({ [start]: { incomeCents: null, amounts: { fun: 20000 } } });
  });
});
