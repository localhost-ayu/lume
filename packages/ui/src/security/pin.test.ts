import { describe, expect, it } from 'vitest';
import { createPinLock, isValidPin, verifyPin } from './pin';

describe('isValidPin', () => {
  it.each([
    ['1234', true],
    ['12345678', true],
    ['123', false],
    ['123456789', false],
    ['12a4', false],
    ['', false],
  ])('%j is %s', (pin, valid) => {
    expect(isValidPin(pin)).toBe(valid);
  });
});

describe('pin lock', () => {
  it('accepts the right PIN and refuses others', async () => {
    const lock = await createPinLock('2468', 1_000);
    expect(lock.hash).not.toContain('2468');
    expect(await verifyPin('2468', lock)).toBe(true);
    expect(await verifyPin('2469', lock)).toBe(false);
    expect(await verifyPin('24', lock)).toBe(false);
  });

  it('uses a new salt every time', async () => {
    const first = await createPinLock('2468', 1_000);
    const second = await createPinLock('2468', 1_000);
    expect(first.salt).not.toBe(second.salt);
    expect(first.hash).not.toBe(second.hash);
  });

  it('refuses to create a lock with an invalid PIN', async () => {
    await expect(createPinLock('12')).rejects.toBeInstanceOf(RangeError);
  });
});
