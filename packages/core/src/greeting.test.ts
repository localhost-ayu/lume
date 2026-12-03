import { describe, expect, it } from 'vitest';
import { dayPeriod, initialsOf } from './greeting';

describe('dayPeriod', () => {
  it.each([
    [0, 'night'],
    [4, 'night'],
    [5, 'morning'],
    [11, 'morning'],
    [12, 'afternoon'],
    [17, 'afternoon'],
    [18, 'night'],
    [23, 'night'],
  ] as const)('hour %i is %s', (hour, period) => {
    expect(dayPeriod(hour)).toBe(period);
  });
});

describe('initialsOf', () => {
  it.each([
    ['', ''],
    ['   ', ''],
    ['ana', 'A'],
    ['Nathã Grazzioli Botelho', 'NB'],
    [' élida  souza ', 'ÉS'],
  ])('%j gives %j', (name, initials) => {
    expect(initialsOf(name)).toBe(initials);
  });
});
