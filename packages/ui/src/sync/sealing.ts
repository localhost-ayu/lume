const inviteAlphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const inviteLength = 10;
const lookupSalt = 'lume-invite-lookup';
const wrapIterations = 200_000;

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let start = 0; start < bytes.length; start += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  }
  return btoa(binary);
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
}

function toHex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function aesKey(raw: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

async function encrypt(key: CryptoKey, plain: Uint8Array<ArrayBuffer>): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
  return `${toBase64(iv)}.${toBase64(data)}`;
}

async function decrypt(key: CryptoKey, sealed: string): Promise<Uint8Array<ArrayBuffer>> {
  const [iv, data] = sealed.split('.');
  if (!iv || !data) {
    throw new Error('sealed text is malformed');
  }
  return new Uint8Array(
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(iv) }, key, fromBase64(data)),
  );
}

async function pbkdf2(secret: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const base = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    base,
    256,
  );
  return new Uint8Array(bits);
}

export function newSpaceKey(): string {
  return toBase64(crypto.getRandomValues(new Uint8Array(32)));
}

export async function seal(spaceKey: string, text: string): Promise<string> {
  return `s1.${await encrypt(await aesKey(fromBase64(spaceKey)), new TextEncoder().encode(text))}`;
}

export async function unseal(spaceKey: string, sealed: string): Promise<string> {
  if (!sealed.startsWith('s1.')) {
    throw new Error('unknown sealing version');
  }
  const plain = await decrypt(await aesKey(fromBase64(spaceKey)), sealed.slice(3));
  return new TextDecoder().decode(plain);
}

export function newInviteCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(inviteLength));
  const code = [...bytes].map((byte) => inviteAlphabet[byte % 32]).join('');
  return `${code.slice(0, 5)}-${code.slice(5)}`;
}

export function normalizeInviteCode(input: string): string | null {
  const code = input
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
  if (code.length !== inviteLength || [...code].some((char) => !inviteAlphabet.includes(char))) {
    return null;
  }
  return `${code.slice(0, 5)}-${code.slice(5)}`;
}

export async function inviteLookup(code: string, iterations = wrapIterations): Promise<string> {
  return toHex(await pbkdf2(code, new TextEncoder().encode(lookupSalt), iterations));
}

export async function wrapSpaceKey(
  spaceKey: string,
  code: string,
  iterations = wrapIterations,
): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await aesKey(await pbkdf2(code, salt, iterations));
  return `w1.${iterations}.${toBase64(salt)}.${await encrypt(key, fromBase64(spaceKey))}`;
}

export async function unwrapSpaceKey(wrapped: string, code: string): Promise<string> {
  const [version, iterations, salt, ...rest] = wrapped.split('.');
  if (version !== 'w1' || !iterations || !salt || rest.length !== 2) {
    throw new Error('wrapped key is malformed');
  }
  const key = await aesKey(await pbkdf2(code, fromBase64(salt), Number(iterations)));
  return toBase64(await decrypt(key, rest.join('.')));
}
