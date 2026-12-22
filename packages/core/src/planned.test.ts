import { describe, expect, it } from 'vitest';
import { matchPlanned } from './planned';

const line = (occurredOn: string, amountCents: number, description: string) => ({
  occurredOn,
  amountCents,
  description,
});
const entry = (
  id: string,
  occurredOn: string,
  amountCents: number,
  description: string,
  isAhead = true,
) => ({ id, occurredOn, amountCents, description, isAhead });

describe('matchPlanned', () => {
  it('is sure when the name matches and the amount is close', () => {
    expect(
      matchPlanned(
        [line('2026-12-12', -18740, 'Pagamento de boleto efetuado - ENERGIA EXEMPLO SA')],
        [entry('light', '2026-12-10', -20000, 'Energia')],
      ),
    ).toEqual([{ id: 'light', isSure: true }]);
  });

  it('only offers a match by amount alone, or one written after the fact', () => {
    expect(
      matchPlanned(
        [line('2026-12-12', -5000, 'LOJA A'), line('2026-12-12', -6000, 'MERCADO B')],
        [
          entry('gift', '2026-12-10', -5000, 'Presente'),
          entry('market', '2026-12-09', -6500, 'Mercado', false),
        ],
      ),
    ).toEqual([
      { id: 'gift', isSure: false },
      { id: 'market', isSure: false },
    ]);
  });

  it('gives each planned entry to the closest line only', () => {
    const planned = [entry('gym', '2026-12-10', -9900, 'Academia')];
    expect(
      matchPlanned(
        [line('2026-12-08', -9000, 'ACADEMIA X'), line('2026-12-11', -9900, 'ACADEMIA X')],
        planned,
      ),
    ).toEqual([null, { id: 'gym', isSure: true }]);
  });

  it('ignores far dates, other names, far amounts and the other direction', () => {
    expect(
      matchPlanned(
        [
          line('2026-12-20', -9900, 'ACADEMIA X'),
          line('2026-12-10', -9000, 'PADARIA X'),
          line('2026-12-10', -20000, 'ACADEMIA X'),
          line('2026-12-10', 9900, 'ACADEMIA X'),
        ],
        [entry('gym', '2026-12-10', -9900, 'Academia')],
      ),
    ).toEqual([null, null, null, null]);
  });
});
