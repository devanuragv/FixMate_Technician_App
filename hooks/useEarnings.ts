import { useCallback, useEffect, useState } from 'react';
// @ts-ignore - JS service
import * as earningsService from '../services/earningsService';

type Summary = {
  today?: number;
  week?: number;
  month?: number;
  total?: number;
  completedJobs?: number;
  history?: Record<string, any>[];
  [key: string]: any;
};

// ASSUMPTION: earningsService.getEarnings() -> summary object (see backend technicianController).
export default function useEarnings() {
  const [data, setData] = useState<Summary>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    isRefresh ? setRefreshing(true) : setLoading(true);
    setError(null);
    try {
      const res = await (earningsService as any).getEarnings();
      setData(res || {});
    } catch (e: any) {
      setError(e?.response?.data?.message || e?.message || 'Could not load earnings.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return { data, loading, refreshing, error, refresh: () => load(true), reload: () => load() };
}