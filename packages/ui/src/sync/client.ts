import {
  parseChangePackage,
  type ChangePackage,
  type LumeStore,
  type SyncChange,
  type SyncConfig,
} from '@lume/db';
import {
  inviteLookup,
  newInviteCode,
  newSpaceKey,
  seal,
  unseal,
  unwrapSpaceKey,
  wrapSpaceKey,
} from './sealing';

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

export type SyncProblem =
  'network' | 'auth' | 'invite' | 'space-limit' | 'newer' | 'broken' | 'server' | 'url';

export class SyncError extends Error {
  constructor(readonly problem: SyncProblem) {
    super(problem);
  }
}

export type ServerDevice = {
  id: string;
  name: string;
  createdAt: string;
  lastSeenAt: string;
  revokedAt: string | null;
  current: boolean;
};

const chunkChars = 900_000;

export function serverUrl(input: string): string | null {
  const text = input.trim().replace(/\/+$/, '');
  if (!text) {
    return null;
  }
  try {
    const url = new URL(/^[a-z]+:\/\//i.test(text) ? text : `https://${text}`);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) {
      return null;
    }
    return url.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

async function request<T>(
  fetcher: Fetcher,
  base: string,
  path: string,
  options: { method?: string; token?: string; body?: unknown } = {},
): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  const init: RequestInit = { method: options.method ?? 'GET', headers };
  if (options.body !== undefined) {
    init.body = JSON.stringify(options.body);
  }
  let response: Response;
  try {
    response = await fetcher(`${base}${path}`, init);
  } catch {
    throw new SyncError('network');
  }
  if (response.status === 401) {
    throw new SyncError('auth');
  }
  if (response.status === 403) {
    throw new SyncError('space-limit');
  }
  if (!response.ok) {
    throw new SyncError(
      path === '/invites/redeem' && response.status === 404 ? 'invite' : 'server',
    );
  }
  const text = await response.text();
  return (text ? JSON.parse(text) : null) as T;
}

function freshConfig(
  url: string,
  joined: { spaceId: string; deviceId: string; token: string },
  key: string,
): SyncConfig {
  return {
    url,
    spaceId: joined.spaceId,
    serverDeviceId: joined.deviceId,
    token: joined.token,
    key,
    cursor: 0,
    pushedSeq: 0,
    lastSyncAt: null,
    lastError: null,
  };
}

export async function createSpace(
  fetcher: Fetcher,
  url: string,
  deviceName: string,
): Promise<SyncConfig> {
  const created = await request<{ spaceId: string; deviceId: string; token: string }>(
    fetcher,
    url,
    '/spaces',
    { method: 'POST', body: { deviceName } },
  );
  return freshConfig(url, created, newSpaceKey());
}

export async function createInvite(
  fetcher: Fetcher,
  config: SyncConfig,
): Promise<{ code: string; expiresAt: string }> {
  const code = newInviteCode();
  const [codeHash, wrappedKey] = await Promise.all([
    inviteLookup(code),
    wrapSpaceKey(config.key, code),
  ]);
  const { expiresAt } = await request<{ expiresAt: string }>(fetcher, config.url, '/invites', {
    method: 'POST',
    token: config.token,
    body: { codeHash, wrappedKey },
  });
  return { code, expiresAt };
}

export async function redeemInvite(
  fetcher: Fetcher,
  url: string,
  code: string,
  deviceName: string,
): Promise<SyncConfig> {
  const joined = await request<{
    spaceId: string;
    deviceId: string;
    token: string;
    wrappedKey: string;
  }>(fetcher, url, '/invites/redeem', {
    method: 'POST',
    body: { codeHash: await inviteLookup(code), deviceName },
  });
  try {
    return freshConfig(url, joined, await unwrapSpaceKey(joined.wrappedKey, code));
  } catch {
    throw new SyncError('broken');
  }
}

export async function listDevices(fetcher: Fetcher, config: SyncConfig): Promise<ServerDevice[]> {
  const { devices } = await request<{ devices: ServerDevice[] }>(fetcher, config.url, '/devices', {
    token: config.token,
  });
  return devices;
}

export async function removeDevice(
  fetcher: Fetcher,
  config: SyncConfig,
  id: string,
): Promise<void> {
  await request(fetcher, config.url, `/devices/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    token: config.token,
  });
}

export function splitChanges(changes: SyncChange[], limit = chunkChars): SyncChange[][] {
  const chunks: SyncChange[][] = [];
  let current: SyncChange[] = [];
  let size = 0;
  for (const change of changes) {
    const length = JSON.stringify(change).length;
    if (current.length > 0 && size + length > limit) {
      chunks.push(current);
      current = [];
      size = 0;
    }
    current.push(change);
    size += length;
  }
  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks;
}

export type SyncReport = { pushed: number; applied: number };

async function pullPage(fetcher: Fetcher, ownDeviceId: string, config: SyncConfig) {
  const page = await request<{
    batches: { seq: number; blob: string }[];
    cursor: number;
    more: boolean;
  }>(fetcher, config.url, `/sync/pull?after=${config.cursor}`, { token: config.token });
  const packages: ChangePackage[] = [];
  for (const batch of page.batches) {
    let data: unknown;
    try {
      data = JSON.parse(await unseal(config.key, batch.blob));
    } catch {
      throw new SyncError('broken');
    }
    const parsed = parseChangePackage(data, ownDeviceId);
    if (parsed.ok) {
      packages.push(parsed.package);
    } else if (parsed.problem !== 'own') {
      throw new SyncError(parsed.problem === 'newer' ? 'newer' : 'broken');
    }
  }
  return { packages, cursor: page.cursor, more: page.more };
}

export async function joinSpace(
  fetcher: Fetcher,
  store: LumeStore,
  joined: SyncConfig,
): Promise<SyncReport> {
  const packages: ChangePackage[] = [];
  let config = { ...joined };
  for (;;) {
    const page = await pullPage(fetcher, store.deviceId, config);
    packages.push(...page.packages);
    config = { ...config, cursor: page.cursor };
    if (!page.more) {
      break;
    }
  }
  await store.sync.join();
  let applied = 0;
  for (const pkg of packages) {
    applied += (await store.sync.apply(pkg)).applied;
  }
  const { upTo } = await store.sync.pendingPackage(0);
  await store.sync.saveConfig({
    ...config,
    pushedSeq: upTo,
    lastSyncAt: new Date().toISOString(),
    lastError: null,
  });
  return { pushed: 0, applied };
}

export async function syncOnce(
  fetcher: Fetcher,
  store: LumeStore,
  start: SyncConfig,
): Promise<SyncReport> {
  let config = { ...start };
  const report: SyncReport = { pushed: 0, applied: 0 };

  const { pkg: own, upTo } = await store.sync.pendingPackage(config.pushedSeq);
  for (const changes of splitChanges(own.changes)) {
    const pkg: ChangePackage = { ...own, changes };
    await request(fetcher, config.url, '/sync/push', {
      method: 'POST',
      token: config.token,
      body: { blob: await seal(config.key, JSON.stringify(pkg)) },
    });
    config = { ...config, pushedSeq: changes.at(-1)?.seq ?? config.pushedSeq };
    report.pushed += changes.length;
    await store.sync.saveConfig(config);
  }
  config = { ...config, pushedSeq: Math.max(config.pushedSeq, upTo) };

  for (;;) {
    const page = await pullPage(fetcher, store.deviceId, config);
    for (const pkg of page.packages) {
      report.applied += (await store.sync.apply(pkg)).applied;
    }
    config = { ...config, cursor: page.cursor };
    if (!page.more) {
      break;
    }
    await store.sync.saveConfig(config);
  }

  await store.sync.saveConfig({ ...config, lastSyncAt: new Date().toISOString(), lastError: null });
  return report;
}
