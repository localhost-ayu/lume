import { beforeEach, describe, expect, it } from 'vitest';
import { createApp, sha256Hex } from './app';
import type { D1Database } from './d1';
import { createTestD1 } from './testing/d1';

let db: D1Database;
let time: number;
const app = createApp(() => new Date(time));

type Json = Record<string, unknown>;

async function call(
  method: string,
  path: string,
  { token, body, env = {} }: { token?: string; body?: Json; env?: Json } = {},
) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const init: RequestInit = { method, headers };
  if (body) {
    init.body = JSON.stringify(body);
  }
  const response = await app.request(path, init, { DB: db, ...env });
  const text = await response.text();
  return { status: response.status, json: (text ? JSON.parse(text) : null) as Json };
}

async function space(name = 'PC') {
  const { json } = await call('POST', '/spaces', { body: { deviceName: name } });
  return json as { spaceId: string; deviceId: string; token: string };
}

async function invite(token: string, code: string) {
  return call('POST', '/invites', {
    token,
    body: { codeHash: await sha256Hex(code), wrappedKey: 'wrapped-secret' },
  });
}

beforeEach(() => {
  db = createTestD1();
  time = Date.UTC(2026, 11, 5, 12);
});

describe('spaces and invites', () => {
  it('creates a space with its first device', async () => {
    const created = await space();
    expect(created.token).toMatch(/^[0-9a-f]{64}$/);
    const { json } = await call('GET', '/devices', { token: created.token });
    expect(json.devices).toEqual([
      expect.objectContaining({ id: created.deviceId, name: 'PC', current: true, revokedAt: null }),
    ]);
  });

  it('stores only the hash of the token', async () => {
    const created = await space();
    const row = await db.prepare('SELECT token_hash FROM devices').first<{ token_hash: string }>();
    expect(row?.token_hash).toBe(await sha256Hex(created.token));
  });

  it('refuses new spaces past the limit', async () => {
    await space();
    const { status } = await call('POST', '/spaces', {
      body: { deviceName: 'Outro' },
      env: { MAX_SPACES: '1' },
    });
    expect(status).toBe(403);
  });

  it('lets a second device join once with the invite code', async () => {
    const first = await space();
    expect((await invite(first.token, 'ABCDE-FGHIJ')).status).toBe(201);
    const codeHash = await sha256Hex('ABCDE-FGHIJ');

    const joined = await call('POST', '/invites/redeem', {
      body: { codeHash, deviceName: 'Celular' },
    });
    expect(joined.status).toBe(201);
    expect(joined.json).toMatchObject({ spaceId: first.spaceId, wrappedKey: 'wrapped-secret' });

    const again = await call('POST', '/invites/redeem', {
      body: { codeHash, deviceName: 'Intruso' },
    });
    expect(again.status).toBe(404);
  });

  it('expires invites after ten minutes', async () => {
    const first = await space();
    await invite(first.token, 'ABCDE-FGHIJ');
    time += 11 * 60_000;
    const late = await call('POST', '/invites/redeem', {
      body: { codeHash: await sha256Hex('ABCDE-FGHIJ'), deviceName: 'Celular' },
    });
    expect(late.status).toBe(404);
  });
});

describe('sync', () => {
  async function pair() {
    const first = await space();
    await invite(first.token, 'ABCDE-FGHIJ');
    const { json } = await call('POST', '/invites/redeem', {
      body: { codeHash: await sha256Hex('ABCDE-FGHIJ'), deviceName: 'Celular' },
    });
    return { first, second: json as { deviceId: string; token: string } };
  }

  it('hands each device the batches of the others, in order', async () => {
    const { first, second } = await pair();
    await call('POST', '/sync/push', { token: first.token, body: { blob: 'one' } });
    await call('POST', '/sync/push', { token: second.token, body: { blob: 'mine' } });
    await call('POST', '/sync/push', { token: first.token, body: { blob: 'two' } });

    const pulled = await call('GET', '/sync/pull?after=0', { token: second.token });
    expect((pulled.json.batches as Json[]).map((batch) => batch.blob)).toEqual(['one', 'two']);
    expect(pulled.json.cursor).toBe(3);

    const nothing = await call('GET', `/sync/pull?after=3`, { token: second.token });
    expect(nothing.json).toEqual({ batches: [], cursor: 3, more: false });
  });

  it('keeps spaces apart', async () => {
    const { first } = await pair();
    const other = await space('Outro PC');
    await call('POST', '/sync/push', { token: first.token, body: { blob: 'private' } });
    const pulled = await call('GET', '/sync/pull?after=0', { token: other.token });
    expect(pulled.json.batches).toEqual([]);
  });

  it('pages large pulls', async () => {
    const { first, second } = await pair();
    for (let index = 0; index < 55; index++) {
      await call('POST', '/sync/push', { token: first.token, body: { blob: `b${index}` } });
    }
    const page = await call('GET', '/sync/pull?after=0', { token: second.token });
    expect(page.json.batches).toHaveLength(50);
    expect(page.json).toMatchObject({ more: true, cursor: 50 });
    const rest = await call('GET', '/sync/pull?after=50', { token: second.token });
    expect(rest.json).toMatchObject({ more: false, cursor: 55 });
  });

  it('refuses empty and oversized batches', async () => {
    const first = await space();
    expect((await call('POST', '/sync/push', { token: first.token, body: {} })).status).toBe(400);
    const huge = 'x'.repeat(1_500_001);
    expect(
      (await call('POST', '/sync/push', { token: first.token, body: { blob: huge } })).status,
    ).toBe(413);
  });

  it('turns a device off for good', async () => {
    const { first, second } = await pair();
    const removed = await call('DELETE', `/devices/${second.deviceId}`, { token: first.token });
    expect(removed.status).toBe(204);
    expect((await call('GET', '/sync/pull?after=0', { token: second.token })).status).toBe(401);
    const { json } = await call('GET', '/devices', { token: first.token });
    expect((json.devices as Json[])[1]).toMatchObject({ revokedAt: expect.any(String) });
  });

  it('needs a valid token', async () => {
    expect((await call('GET', '/devices')).status).toBe(401);
    expect((await call('GET', '/devices', { token: 'nope' })).status).toBe(401);
  });
});
