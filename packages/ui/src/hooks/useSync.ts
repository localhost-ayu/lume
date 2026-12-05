import type { LumeStore } from '@lume/db';
import { useCallback, useEffect, useState } from 'react';
import {
  createInvite,
  createSpace,
  joinSpace,
  listDevices,
  redeemInvite,
  removeDevice,
  syncOnce,
  SyncError,
  type Fetcher,
  type SyncProblem,
  type SyncReport,
} from '../sync/client';
import { useLiveQuery, useStore } from './store';

const autoInterval = 2 * 60_000;
const afterWriteDelay = 15_000;

const browserFetch: Fetcher = (url, init) => fetch(url, init);

const running = new WeakMap<LumeStore, Promise<SyncReport>>();

export function problemOf(error: unknown): SyncProblem {
  return error instanceof SyncError ? error.problem : 'server';
}

async function runSync(store: LumeStore, fetcher: Fetcher): Promise<SyncReport | null> {
  const current = running.get(store);
  if (current) {
    return current;
  }
  const config = await store.sync.config();
  if (!config) {
    return null;
  }
  const run = syncOnce(fetcher, store, config)
    .catch(async (error: unknown) => {
      const latest = await store.sync.config();
      if (latest) {
        await store.sync.saveConfig({ ...latest, lastError: problemOf(error) });
      }
      throw error;
    })
    .finally(() => running.delete(store));
  running.set(store, run);
  return run;
}

export function useSync(fetcher: Fetcher = browserFetch) {
  const store = useStore();
  const { data: config, loading } = useLiveQuery('sync-config', (current) => current.sync.config());
  const [busy, setBusy] = useState(false);

  const syncNow = useCallback(async () => {
    setBusy(true);
    try {
      return await runSync(store, fetcher);
    } finally {
      setBusy(false);
    }
  }, [store, fetcher]);

  const create = useCallback(
    async (url: string, deviceName: string) => {
      await store.sync.saveConfig(await createSpace(fetcher, url, deviceName));
      return syncNow();
    },
    [store, fetcher, syncNow],
  );

  const join = useCallback(
    async (url: string, code: string, deviceName: string) => {
      setBusy(true);
      try {
        return await joinSpace(fetcher, store, await redeemInvite(fetcher, url, code, deviceName));
      } finally {
        setBusy(false);
      }
    },
    [store, fetcher],
  );

  const invite = useCallback(async () => {
    const current = await store.sync.config();
    if (!current) {
      throw new SyncError('auth');
    }
    return createInvite(fetcher, current);
  }, [store, fetcher]);

  const devices = useCallback(async () => {
    const current = await store.sync.config();
    return current ? listDevices(fetcher, current) : [];
  }, [store, fetcher]);

  const remove = useCallback(
    async (id: string) => {
      const current = await store.sync.config();
      if (current) {
        await removeDevice(fetcher, current, id);
      }
    },
    [store, fetcher],
  );

  const leave = useCallback(async () => {
    const current = await store.sync.config();
    if (current) {
      await removeDevice(fetcher, current, current.serverDeviceId).catch(() => undefined);
    }
    await store.sync.saveConfig(null);
  }, [store, fetcher]);

  return {
    config: config ?? null,
    loading,
    busy,
    syncNow,
    create,
    join,
    invite,
    devices,
    remove,
    leave,
  };
}

export function useAutoSync(fetcher: Fetcher = browserFetch) {
  const store = useStore();
  const { data: config } = useLiveQuery('sync-config', (current) => current.sync.config());
  const enabled = Boolean(config);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    const quietly = () => void runSync(store, fetcher).catch(() => undefined);
    quietly();
    const interval = window.setInterval(quietly, autoInterval);
    let pending: number | undefined;
    const unsubscribe = store.subscribe(() => {
      window.clearTimeout(pending);
      pending = window.setTimeout(async () => {
        const [status, current] = await Promise.all([store.sync.status(), store.sync.config()]);
        if (current && status.lastSeq > current.pushedSeq) {
          quietly();
        }
      }, afterWriteDelay);
    });
    window.addEventListener('online', quietly);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(pending);
      unsubscribe();
      window.removeEventListener('online', quietly);
    };
  }, [enabled, store, fetcher]);
}
