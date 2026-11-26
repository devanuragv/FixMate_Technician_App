import { useCallback, useEffect, useMemo, useState } from 'react';
// @ts-ignore - JS service
import * as notificationService from '../services/notificationService';

type Notification = Record<string, any>;

// ASSUMPTION: notificationService exposes getNotifications(), markAsRead(id), markAllAsRead().
export default function useNotifications() {
  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    isRefresh ? setRefreshing(true) : setLoading(true);
    setError(null);
    try {
      const data = await (notificationService as any).getNotifications();
      setItems(Array.isArray(data) ? data : data?.notifications || []);
    } catch (e: any) {
      setError(e?.response?.data?.message || e?.message || 'Could not load notifications.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const markRead = useCallback(async (id: string) => {
    setItems((prev) => prev.map((n) => ((n._id || n.id) === id ? { ...n, read: true } : n)));
    try {
      await (notificationService as any).markAsRead(id);
    } catch {}
  }, []);

  const markAllRead = useCallback(async () => {
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    try {
      await (notificationService as any).markAllAsRead();
    } catch {}
  }, []);

  const addLocal = useCallback((n: Notification) => setItems((prev) => [n, ...prev]), []);

  const unreadCount = useMemo(() => items.filter((n) => !n.read).length, [items]);

  return { items, unreadCount, loading, refreshing, error, refresh: () => load(true), markRead, markAllRead, addLocal };
}