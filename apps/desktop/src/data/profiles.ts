import { useSettings } from '@lume/ui';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { useCallback, useEffect, useState } from 'react';

export type ProfileEntry = {
  id: string;
  name: string;
  color: string | null;
  photo?: string | null;
  createdAt: number;
  hidden?: boolean;
};

export type ProfileIndex = {
  active: string;
  primary: string;
  profiles: ProfileEntry[];
};

type ProfileHost = {
  list: () => Promise<ProfileIndex>;
  create: (name: string, color: string | null) => Promise<ProfileEntry>;
  update: (
    id: string,
    name: string,
    color: string | null,
    photo: string | null,
  ) => Promise<ProfileEntry>;
  switchTo: (id: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  retirePrimary: () => Promise<void>;
};

const tauriHost: ProfileHost = {
  list: () => invoke('profiles_list'),
  create: (name, color) => invoke('profile_create', { name, color }),
  update: (id, name, color, photo) => invoke('profile_update', { id, name, color, photo }),
  switchTo: (id) => invoke('profile_switch', { id }),
  remove: (id) => invoke('profile_remove', { id }),
  retirePrimary: () => invoke('profile_retire_primary'),
};

const devKey = 'lume:dev-profiles';

const freshIndex: ProfileIndex = {
  active: 'main',
  primary: 'main',
  profiles: [{ id: 'main', name: '', color: null, createdAt: 0 }],
};

function newProfileId(): string {
  return crypto.randomUUID().replaceAll('-', '').slice(0, 16);
}

function readDevIndex(): ProfileIndex {
  try {
    const stored = JSON.parse(localStorage.getItem(devKey) ?? 'null') as ProfileIndex | null;
    return stored?.profiles.some((profile) => profile.id === 'main')
      ? { ...stored, primary: stored.primary ?? 'main' }
      : freshIndex;
  } catch {
    return freshIndex;
  }
}

function writeDevIndex(index: ProfileIndex): void {
  localStorage.setItem(devKey, JSON.stringify(index));
}

const devHost: ProfileHost = {
  list: async () => {
    const index = readDevIndex();
    return { ...index, profiles: index.profiles.filter((profile) => !profile.hidden) };
  },
  create: async (name, color) => {
    const index = readDevIndex();
    const profile = {
      id: newProfileId(),
      name: name.trim().slice(0, 40),
      color,
      createdAt: Date.now(),
    };
    writeDevIndex({ ...index, profiles: [...index.profiles, profile] });
    return profile;
  },
  update: async (id, name, color, photo) => {
    const index = readDevIndex();
    const profiles = index.profiles.map((profile) =>
      profile.id === id ? { ...profile, name: name.trim().slice(0, 40), color, photo } : profile,
    );
    writeDevIndex({ ...index, profiles });
    const updated = profiles.find((profile) => profile.id === id);
    if (!updated) {
      throw new Error(`no profile ${id}`);
    }
    return updated;
  },
  switchTo: async (id) => writeDevIndex({ ...readDevIndex(), active: id }),
  remove: async (id) => {
    const index = readDevIndex();
    const kept = id === 'main' || id === index.primary;
    writeDevIndex({
      ...index,
      active: index.active === id && !kept ? index.primary : index.active,
      profiles: index.profiles.filter((profile) => profile.id !== id || kept),
    });
  },
  retirePrimary: async () => {
    const index = readDevIndex();
    const next = { id: newProfileId(), name: '', color: null, createdAt: Date.now() };
    writeDevIndex({
      active: next.id,
      primary: next.id,
      profiles: [
        ...index.profiles.map((profile) =>
          profile.id === index.primary ? { ...profile, hidden: true } : profile,
        ),
        next,
      ],
    });
  },
};

const host: ProfileHost = isTauri() ? tauriHost : devHost;

export function profileColor(entry: ProfileEntry): number {
  const index = Number(entry.color);
  return Number.isInteger(index) && index >= 0 ? index : 0;
}

export function useProfiles() {
  const [index, setIndex] = useState<ProfileIndex | null>(null);
  const [switching, setSwitching] = useState(false);

  const refresh = useCallback(() => host.list().then(setIndex), []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const switchTo = useCallback(async (id: string) => {
    setSwitching(true);
    try {
      await host.switchTo(id);
    } finally {
      window.location.reload();
    }
  }, []);

  const create = useCallback(
    async (name: string, color: number) => {
      const profile = await host.create(name, String(color));
      await switchTo(profile.id);
    },
    [switchTo],
  );

  const remove = useCallback(async (id: string) => {
    setSwitching(true);
    try {
      await host.remove(id);
    } finally {
      window.location.reload();
    }
  }, []);

  const retirePrimary = useCallback(async () => {
    setSwitching(true);
    try {
      await host.retirePrimary();
    } finally {
      window.location.reload();
    }
  }, []);

  return { index, switching, switchTo, create, remove, retirePrimary, refresh };
}

export function useProfileIndexSync() {
  const { settings, update } = useSettings();
  const { name, avatarColor, photo } = settings.profile;

  useEffect(() => {
    let cancelled = false;
    void host.list().then((index) => {
      const entry = index.profiles.find((profile) => profile.id === index.active);
      if (cancelled || !entry) {
        return;
      }
      const trimmed = name.trim();
      if (!trimmed && entry.name) {
        void update('profile', {
          ...settings.profile,
          name: entry.name,
          avatarColor: profileColor(entry),
        });
        return;
      }
      if (
        trimmed &&
        (trimmed !== entry.name ||
          String(avatarColor) !== entry.color ||
          (photo ?? null) !== (entry.photo ?? null))
      ) {
        void host.update(entry.id, trimmed, String(avatarColor), photo ?? null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [name, avatarColor, photo, settings.profile, update]);
}
