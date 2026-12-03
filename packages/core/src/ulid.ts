const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const timeLength = 10;
const randomLength = 16;
const maxTime = 2 ** 48 - 1;

declare const crypto: { getRandomValues<T extends Uint8Array>(bytes: T): T };

export type RandomSource = (bytes: Uint8Array) => Uint8Array;

const defaultRandom: RandomSource = (bytes) => crypto.getRandomValues(bytes);

function encodeTime(time: number): string {
  if (!Number.isInteger(time) || time < 0 || time > maxTime) {
    throw new RangeError(`Invalid ULID time: ${time}`);
  }
  let remaining = time;
  let encoded = '';
  for (let i = 0; i < timeLength; i++) {
    encoded = alphabet[remaining % 32] + encoded;
    remaining = Math.floor(remaining / 32);
  }
  return encoded;
}

function encodeRandom(random: RandomSource): string {
  const bytes = random(new Uint8Array(randomLength));
  let encoded = '';
  for (const byte of bytes) {
    encoded += alphabet[byte % 32];
  }
  return encoded;
}

export function createUlid(
  time: number = Date.now(),
  random: RandomSource = defaultRandom,
): string {
  return encodeTime(time) + encodeRandom(random);
}

export function ulidTime(ulid: string): number {
  return [...ulid.slice(0, timeLength)].reduce(
    (time, char) => time * 32 + alphabet.indexOf(char),
    0,
  );
}
