import { describe, expect, it } from 'vitest';
import { classifyWriteError, errorText } from './errors';

describe('classifyWriteError', () => {
  it.each([
    ['SQLITE_FULL (13): database or disk is full', 'disk-full'],
    ['database is locked', 'busy'],
    ['attempt to write a readonly database', 'read-only'],
    ['something odd', 'other'],
  ] as const)('%s → %s', (message, kind) => {
    expect(classifyWriteError(new Error(message))).toBe(kind);
  });

  it('reads errors that are not Error objects', () => {
    expect(errorText('disk is full')).toBe('disk is full');
    expect(classifyWriteError({ code: 'SQLITE_FULL' })).toBe('disk-full');
  });
});
