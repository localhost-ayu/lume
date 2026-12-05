import { describe, expect, it } from 'vitest';
import {
  inviteLookup,
  newInviteCode,
  newSpaceKey,
  normalizeInviteCode,
  seal,
  unseal,
  unwrapSpaceKey,
  wrapSpaceKey,
} from './sealing';

describe('sealing', () => {
  it('round-trips text with the space key and hides it', async () => {
    const key = newSpaceKey();
    const text = JSON.stringify({ description: 'padaria', amount: -1500 }).repeat(5000);
    const sealed = await seal(key, text);
    expect(sealed.startsWith('s1.')).toBe(true);
    expect(sealed).not.toContain('padaria');
    expect(await unseal(key, sealed)).toBe(text);
  });

  it('refuses another key and tampered text', async () => {
    const sealed = await seal(newSpaceKey(), 'segredo');
    await expect(unseal(newSpaceKey(), sealed)).rejects.toThrow();
    await expect(unseal(newSpaceKey(), 'x1.abc')).rejects.toThrow();
  });
});

describe('invite codes', () => {
  it('makes readable codes in two groups of five', () => {
    const code = newInviteCode();
    expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}$/);
    expect(normalizeInviteCode(code)).toBe(code);
  });

  it('forgives case, spaces and look-alike letters', () => {
    expect(normalizeInviteCode(' abcde fghjk ')).toBe('ABCDE-FGHJK');
    expect(normalizeInviteCode('o0il1-23456')).toBe('00111-23456');
    expect(normalizeInviteCode('ABCDE')).toBeNull();
    expect(normalizeInviteCode('ABCDE-FGHJU')).toBeNull();
  });

  it('wraps the space key so only the code opens it', async () => {
    const key = newSpaceKey();
    const wrapped = await wrapSpaceKey(key, 'ABCDE-FGHJK', 1000);
    expect(wrapped).not.toContain(key);
    expect(await unwrapSpaceKey(wrapped, 'ABCDE-FGHJK')).toBe(key);
    await expect(unwrapSpaceKey(wrapped, 'ABCDE-FGHJM')).rejects.toThrow();
  });

  it('derives the same lookup for the same code and another for a different one', async () => {
    const lookup = await inviteLookup('ABCDE-FGHJK', 1000);
    expect(lookup).toMatch(/^[0-9a-f]{64}$/);
    expect(await inviteLookup('ABCDE-FGHJK', 1000)).toBe(lookup);
    expect(await inviteLookup('ABCDE-FGHJM', 1000)).not.toBe(lookup);
  });
});
