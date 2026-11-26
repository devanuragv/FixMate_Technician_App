let pending: any[] = [];

export const addAcceptedJob = (job: any) => {
  pending.push(job);
};

export const takeAcceptedJobs = () => {
  const p = pending;
  pending = [];
  return p;
};