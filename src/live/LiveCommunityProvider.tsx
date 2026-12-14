import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { fetchLiveCommunity, type LiveCommunity } from './community';

type LiveStatus = 'loading' | 'live' | 'error';

interface LiveCommunityValue {
  data: LiveCommunity | null;
  status: LiveStatus;
}

const POLL_MS = 30_000;

const LiveCommunityContext = createContext<LiveCommunityValue>({
  data: null,
  status: 'loading',
});

export function LiveCommunityProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<LiveCommunity | null>(null);
  const [status, setStatus] = useState<LiveStatus>('loading');
  const controllerRef = useRef<AbortController | null>(null);
  const lastFetchRef = useRef(0);

  useEffect(() => {
    let active = true;

    const load = async () => {
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      lastFetchRef.current = Date.now();

      try {
        const next = await fetchLiveCommunity(controller.signal);
        if (!active) return;
        setData(next);
        setStatus('live');
      } catch (error) {
        if (!active || (error instanceof Error && error.name === 'AbortError')) return;
        setStatus('error');
      }
    };

    const tick = () => {
      if (document.visibilityState === 'hidden') return;
      void load();
    };

    void load();
    const timer = window.setInterval(tick, POLL_MS);

    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastFetchRef.current > POLL_MS) {
        void load();
      }
    };

    document.addEventListener('visibilitychange', onVisible);

    return () => {
      active = false;
      controllerRef.current?.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const value = useMemo(() => ({ data, status }), [data, status]);

  return <LiveCommunityContext.Provider value={value}>{children}</LiveCommunityContext.Provider>;
}

export function useLiveCommunity(): LiveCommunityValue {
  return useContext(LiveCommunityContext);
}
