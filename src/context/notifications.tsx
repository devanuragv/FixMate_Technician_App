import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Local server (must end with /api)
import { API_URL } from '../../constants/server';
const TOKEN_KEY = 'technicianToken';

// How often to check for new notifications while the app is open.
const POLL_MS = 8000;

export type NotificationType = 'info' | 'success' | 'warning' | 'promo';

export type FirestoreDate =
  | string
  | number
  | { _seconds?: number; seconds?: number }
  | null
  | undefined;

export interface TechnicianNotification {
  id: string;
  title: string;
  message: string;
  type: NotificationType;
  read: boolean;
  createdAt: FirestoreDate;
}

type NotificationsContextValue = {
  notifications: TechnicianNotification[];
  unreadCount: number;
  loading: boolean;
  error: string | null;
  /** Newest notification that arrived while the app was open (for the banner). */
  latestNew: TechnicianNotification | null;
  dismissNew: () => void;
  reload: () => Promise<void>;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
};

const NotificationsContext = createContext<NotificationsContextValue | null>(null);

async function authFetch(path: string, options: RequestInit = {}) {
  const token = await AsyncStorage.getItem(TOKEN_KEY);

  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  });

  const data = await res.json();

  if (!res.ok || !data.success) {
    throw new Error(data.message || 'Request failed');
  }

  return data;
}

export function NotificationsProvider({ children }: { children: React.ReactNode }) {
  const [notifications, setNotifications] = useState<TechnicianNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [latestNew, setLatestNew] = useState<TechnicianNotification | null>(null);

  // null until the first load finishes, so existing unread items
  // don't pop up as "new" when the app opens.
  const seenIds = useRef<Set<string> | null>(null);
  const inFlight = useRef(false);

  const reload = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;

    try {
      const data = await authFetch('/notifications/technician');
      const list: TechnicianNotification[] = data.notifications || [];

      if (seenIds.current === null) {
        seenIds.current = new Set(list.map((n) => n.id));
      } else {
        const fresh = list.filter((n) => !n.read && !seenIds.current!.has(n.id));
        if (fresh.length > 0) {
          setLatestNew(fresh[0]); // list is newest-first
        }
        list.forEach((n) => seenIds.current!.add(n.id));
      }

      setNotifications(list);
      setUnreadCount(data.unreadCount ?? list.filter((n) => !n.read).length);
      setError(null);
    } catch (e: any) {
      setError(e?.message || 'Unable to load notifications');
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }, []);

  // Poll while the app is in the foreground + refresh the moment it returns.
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;

    const start = () => {
      if (timer) return;
      reload();
      timer = setInterval(reload, POLL_MS);
    };

    const stop = () => {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    };

    start();

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') start();
      else stop();
    });

    return () => {
      stop();
      sub.remove();
    };
  }, [reload]);

  const markRead = useCallback(
    async (id: string) => {
      const target = notifications.find((n) => n.id === id);
      if (!target || target.read) return;

      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));

      try {
        await authFetch(`/notifications/technician/${id}/read`, { method: 'PUT' });
      } catch {
        reload();
      }
    },
    [notifications, reload]
  );

  const markAllRead = useCallback(async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnreadCount(0);

    try {
      await authFetch('/notifications/technician/read-all', { method: 'PUT' });
    } catch {
      reload();
    }
  }, [reload]);

  const dismissNew = useCallback(() => setLatestNew(null), []);

  const value = useMemo(
    () => ({
      notifications,
      unreadCount,
      loading,
      error,
      latestNew,
      dismissNew,
      reload,
      markRead,
      markAllRead,
    }),
    [notifications, unreadCount, loading, error, latestNew, dismissNew, reload, markRead, markAllRead]
  );

  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}

export function useNotifications() {
  const ctx = useContext(NotificationsContext);
  if (!ctx) {
    throw new Error('useNotifications must be used inside <NotificationsProvider>');
  }
  return ctx;
}