export type PinLock = {
  salt: string;
  hash: string;
  iterations: number;
};

const defaultIterations = 210_000;
const pinPattern = /^\d{4,8}$/;

export function isValidPin(pin: string): boolean {
  return pinPattern.test(pin);
}

function toBase64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
}

async function derive(
  pin: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    key,
    256,
  );
  return toBase64(new Uint8Array(bits));
}

export async function createPinLock(pin: string, iterations = defaultIterations): Promise<PinLock> {
  if (!isValidPin(pin)) {
    throw new RangeError('PIN must have 4 to 8 digits');
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { salt: toBase64(salt), hash: await derive(pin, salt, iterations), iterations };
}

export async function verifyPin(pin: string, lock: PinLock): Promise<boolean> {
  if (!isValidPin(pin)) {
    return false;
  }
  const hash = await derive(pin, fromBase64(lock.salt), lock.iterations);
  return hash.length === lock.hash.length && hash === lock.hash;
}
