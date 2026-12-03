import type { LumeStore } from '@lume/db';
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';

const StoreContext = createContext<LumeStore | null>(null);

export function StoreProvider({ store, children }: { store: LumeStore; children: ReactNode }) {
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

export function useStore(): LumeStore {
  const store = useContext(StoreContext);
  if (!store) {
    throw new Error('useStore must be used inside StoreProvider');
  }
  return store;
}

export type LiveQuery<T> = { data: T | undefined; error: unknown; loading: boolean };

export function useLiveQuery<T>(
  key: string,
  query: (store: LumeStore) => Promise<T>,
): LiveQuery<T> {
  const store = useStore();
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: T; error?: unknown }>();
  const queryRef = useRef(query);

  useLayoutEffect(() => {
    queryRef.current = query;
  });

  useEffect(() => store.subscribe(() => setVersion((current) => current + 1)), [store]);

  useEffect(() => {
    let active = true;
    queryRef.current(store).then(
      (data) => active && setResult({ key, data }),
      (error: unknown) => active && setResult({ key, error }),
    );
    return () => {
      active = false;
    };
  }, [store, key, version]);

  const fresh = result?.key === key;
  return {
    data: result?.data,
    error: result?.error,
    loading: !fresh,
  };
}
