// services/earningsService.js
// The backend has no earnings endpoint. Every completed booking carries
// technicianEarning + completedAt ("YYYY-MM-DD", IST), so earnings are
// derived from the jobs list.
import { getMyJobs, JOB_STATUS } from "./jobService";

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const istDate = (offsetDays = 0) =>
  new Date(Date.now() + IST_OFFSET_MS - offsetDays * 86400000)
    .toISOString()
    .slice(0, 10);

export const calculateEarnings = (jobs) => {
  const completed = jobs.filter((j) => j.status === JOB_STATUS.COMPLETED);
  const active = jobs.filter(
    (j) =>
      j.status === JOB_STATUS.ASSIGNED ||
      j.status === JOB_STATUS.ON_THE_WAY ||
      j.status === JOB_STATUS.IN_PROGRESS
  );

  const today = istDate();
  const month = today.slice(0, 7);
  const last7 = new Set(Array.from({ length: 7 }, (_, i) => istDate(i)));

  const sum = (list) => list.reduce((t, j) => t + (j.technicianEarning || 0), 0);

  return {
    total: sum(completed),
    today: sum(completed.filter((j) => j.completedAt === today)),
    thisWeek: sum(completed.filter((j) => last7.has(j.completedAt))),
    thisMonth: sum(completed.filter((j) => (j.completedAt || "").startsWith(month))),
    pending: sum(active), // locked in on accept, paid after completion
    completedCount: completed.length,
    completedJobs: [...completed].sort((a, b) =>
      (b.completedAt || "").localeCompare(a.completedAt || "")
    ),
  };
};

export const getEarnings = async (technicianId) =>
  calculateEarnings(await getMyJobs(technicianId));