import { describe, expect, it } from 'vitest';
import { questionSearch } from './questions';

const today = '2027-01-10';

describe('questionSearch', () => {
  it.each([
    ['Quanto gastei com mercado em novembro?', 'gastos mercado novembro'],
    ['quanto foi gasto no uber este mês', 'gastos uber jan 2027'],
    ['quanto gastei mês passado?', 'gastos dez 2026'],
    ['quanto entrou no ano passado', 'entradas 2026'],
    ['Quanto recebi em outubro de 2025?', 'entradas outubro 2025'],
    ['how much did I spend on food last month?', 'gastos food dec 2026'],
  ])('%s', (question, search) => {
    expect(questionSearch(question, today)).toBe(search);
  });

  it.each(['mercado novembro', 'quanto tenho na conta', 'quanto falta para o salário', ''])(
    'does not pretend to understand "%s"',
    (question) => expect(questionSearch(question, today)).toBeNull(),
  );
});
