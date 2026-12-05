import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import type { D1Database } from './d1';

export type Bindings = { DB: D1Database; MAX_SPACES?: string };

type Device = { id: string; space_id: string };

type AppEnv = { Bindings: Bindings; Variables: { device: Device } };

const nameLimit = 60;
const blobLimit = 1_500_000;
const wrappedKeyLimit = 2_000;
const pullLimit = 50;
const inviteMinutes = 10;
const defaultMaxSpaces = 4;

const hexHash = /^[0-9a-f]{64}$/;

function randomId(bytes = 16): string {
  return [...crypto.getRandomValues(new Uint8Array(bytes))]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function cleanName(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const name = value.trim().slice(0, nameLimit);
  return name === '' ? null : name;
}

async function readJson(context: Context): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await context.req.json();
    return typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function newDevice(db: D1Database, spaceId: string, name: string, now: string) {
  const deviceId = randomId();
  const token = randomId(32);
  const statement = db
    .prepare(
      `INSERT INTO devices (id, space_id, name, token_hash, created_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(deviceId, spaceId, name, await sha256Hex(token), now, now);
  return { deviceId, token, statement };
}

export function createApp(clock: () => Date = () => new Date()) {
  const app = new Hono<AppEnv>();
  const now = () => clock().toISOString();

  app.use('*', cors({ origin: '*', allowHeaders: ['Authorization', 'Content-Type'] }));

  app.get('/health', (context) => context.json({ ok: true }));

  app.post('/spaces', async (context) => {
    const db = context.env.DB;
    const body = await readJson(context);
    const name = cleanName(body.deviceName);
    if (!name) {
      return context.json({ error: 'device-name' }, 400);
    }
    const limit = Number(context.env.MAX_SPACES ?? defaultMaxSpaces);
    const count = await db
      .prepare('SELECT COUNT(*) AS count FROM spaces')
      .first<{ count: number }>();
    if ((count?.count ?? 0) >= limit) {
      return context.json({ error: 'space-limit' }, 403);
    }
    const spaceId = randomId();
    const at = now();
    const device = await newDevice(db, spaceId, name, at);
    await db.batch([
      db.prepare('INSERT INTO spaces (id, created_at) VALUES (?, ?)').bind(spaceId, at),
      device.statement,
    ]);
    return context.json({ spaceId, deviceId: device.deviceId, token: device.token }, 201);
  });

  app.post('/invites/redeem', async (context) => {
    const db = context.env.DB;
    const body = await readJson(context);
    const name = cleanName(body.deviceName);
    const codeHash = typeof body.codeHash === 'string' ? body.codeHash : '';
    if (!name || !hexHash.test(codeHash)) {
      return context.json({ error: 'invalid' }, 400);
    }
    const at = now();
    const invite = await db
      .prepare(
        `SELECT space_id, wrapped_key FROM invites
         WHERE code_hash = ? AND used_at IS NULL AND expires_at > ?`,
      )
      .bind(codeHash, at)
      .first<{ space_id: string; wrapped_key: string }>();
    if (!invite) {
      return context.json({ error: 'invite' }, 404);
    }
    const device = await newDevice(db, invite.space_id, name, at);
    await db.batch([
      db.prepare('UPDATE invites SET used_at = ? WHERE code_hash = ?').bind(at, codeHash),
      device.statement,
    ]);
    return context.json(
      {
        spaceId: invite.space_id,
        deviceId: device.deviceId,
        token: device.token,
        wrappedKey: invite.wrapped_key,
      },
      201,
    );
  });

  app.use('*', async (context, next) => {
    const header = context.req.header('Authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!token) {
      return context.json({ error: 'auth' }, 401);
    }
    const db = context.env.DB;
    const device = await db
      .prepare('SELECT id, space_id FROM devices WHERE token_hash = ? AND revoked_at IS NULL')
      .bind(await sha256Hex(token))
      .first<Device>();
    if (!device) {
      return context.json({ error: 'auth' }, 401);
    }
    await db
      .prepare('UPDATE devices SET last_seen_at = ? WHERE id = ?')
      .bind(now(), device.id)
      .run();
    context.set('device', device);
    await next();
  });

  app.post('/invites', async (context) => {
    const db = context.env.DB;
    const device = context.get('device');
    const body = await readJson(context);
    const codeHash = typeof body.codeHash === 'string' ? body.codeHash : '';
    const wrappedKey = typeof body.wrappedKey === 'string' ? body.wrappedKey : '';
    if (!hexHash.test(codeHash) || wrappedKey === '' || wrappedKey.length > wrappedKeyLimit) {
      return context.json({ error: 'invalid' }, 400);
    }
    const expiresAt = new Date(clock().getTime() + inviteMinutes * 60_000).toISOString();
    await db
      .prepare(
        `INSERT INTO invites (code_hash, space_id, wrapped_key, created_by, expires_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .bind(codeHash, device.space_id, wrappedKey, device.id, expiresAt)
      .run();
    return context.json({ expiresAt }, 201);
  });

  app.post('/sync/push', async (context) => {
    const db = context.env.DB;
    const device = context.get('device');
    const body = await readJson(context);
    const blob = typeof body.blob === 'string' ? body.blob : '';
    if (blob === '') {
      return context.json({ error: 'invalid' }, 400);
    }
    if (blob.length > blobLimit) {
      return context.json({ error: 'too-large' }, 413);
    }
    const result = await db
      .prepare(
        `INSERT INTO batches (space_id, device_id, blob, size, created_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .bind(device.space_id, device.id, blob, blob.length, now())
      .run();
    return context.json({ seq: result.meta.last_row_id }, 201);
  });

  app.get('/sync/pull', async (context) => {
    const db = context.env.DB;
    const device = context.get('device');
    const after = Math.max(0, Math.floor(Number(context.req.query('after') ?? 0)) || 0);
    const latest = await db
      .prepare('SELECT MAX(seq) AS seq FROM batches WHERE space_id = ?')
      .bind(device.space_id)
      .first<{ seq: number | null }>();
    const until = latest?.seq ?? 0;
    const { results } = await db
      .prepare(
        `SELECT seq, device_id, blob FROM batches
         WHERE space_id = ? AND seq > ? AND seq <= ? AND device_id != ?
         ORDER BY seq LIMIT ?`,
      )
      .bind(device.space_id, after, until, device.id, pullLimit + 1)
      .all<{ seq: number; device_id: string; blob: string }>();
    const page = results.slice(0, pullLimit);
    const more = results.length > pullLimit;
    return context.json({
      batches: page.map((row) => ({ seq: row.seq, deviceId: row.device_id, blob: row.blob })),
      cursor: more ? (page.at(-1)?.seq ?? after) : Math.max(after, until),
      more,
    });
  });

  app.get('/devices', async (context) => {
    const db = context.env.DB;
    const device = context.get('device');
    const { results } = await db
      .prepare(
        `SELECT id, name, created_at, last_seen_at, revoked_at FROM devices
         WHERE space_id = ? ORDER BY created_at`,
      )
      .bind(device.space_id)
      .all<{
        id: string;
        name: string;
        created_at: string;
        last_seen_at: string;
        revoked_at: string | null;
      }>();
    return context.json({
      devices: results.map((row) => ({
        id: row.id,
        name: row.name,
        createdAt: row.created_at,
        lastSeenAt: row.last_seen_at,
        revokedAt: row.revoked_at,
        current: row.id === device.id,
      })),
    });
  });

  app.delete('/devices/:id', async (context) => {
    const db = context.env.DB;
    const device = context.get('device');
    const result = await db
      .prepare(
        `UPDATE devices SET revoked_at = ?
         WHERE id = ? AND space_id = ? AND revoked_at IS NULL`,
      )
      .bind(now(), context.req.param('id'), device.space_id)
      .run();
    return result.meta.changes > 0
      ? context.body(null, 204)
      : context.json({ error: 'device' }, 404);
  });

  return app;
}
