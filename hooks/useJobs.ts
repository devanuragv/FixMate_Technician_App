import { useCallback, useEffect, useState } from 'react';
// @ts-ignore - JS service
import * as jobService from '../services/jobService';

type Job = Record<string, any>;
type Scope = 'available' | 'mine' | 'history';

// ASSUMPTION: jobService exposes these functions. Rename below to match your file.
//   getAvailableJobs(), getMyJobs(), getJobHistory(), acceptJob(id), rejectJob(id), updateJobStatus(id, status)
export default function useJobs(scope: Scope = 'mine') {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    isRefresh ? setRefreshing(true) : setLoading(true);
    setError(null);
    try {
      const s = jobService as any;
      const fn = scope === 'available' ? s.getAvailableJobs : scope === 'history' ? s.getJobHistory : s.getMyJobs;
      const data = await fn();
      setJobs(Array.isArray(data) ? data : data?.jobs || data?.bookings || []);
    } catch (e: any) {
      setError(e?.response?.data?.message || e?.message || 'Could not load jobs.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [scope]);

  useEffect(() => {
    load();
  }, [load]);

  const accept = useCallback(async (id: string) => {
    await (jobService as any).acceptJob(id);
    setJobs((prev) => prev.filter((j) => (j._id || j.id) !== id));
  }, []);

  const reject = useCallback(async (id: string) => {
    await (jobService as any).rejectJob(id);
    setJobs((prev) => prev.filter((j) => (j._id || j.id) !== id));
  }, []);

  const updateStatus = useCallback(async (id: string, status: string) => {
    await (jobService as any).updateJobStatus(id, status);
    setJobs((prev) => prev.map((j) => ((j._id || j.id) === id ? { ...j, status } : j)));
  }, []);

  return {
    jobs, loading, refreshing, error,
    refresh: () => load(true),
    reload: () => load(),
    accept, reject, updateStatus,
  };
}