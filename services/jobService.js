// services/jobService.js
import api from "./apiClient";
import { earningForService } from "../constants/earnings";

export const JOB_STATUS = {
  PENDING: "Pending",
  ASSIGNED: "Assigned",
  ON_THE_WAY: "On The Way",
  IN_PROGRESS: "In Progress",
  COMPLETED: "Completed",
};

// Next step the technician can take for a job.
export const NEXT_STATUS = {
  [JOB_STATUS.ASSIGNED]: JOB_STATUS.ON_THE_WAY,
  [JOB_STATUS.ON_THE_WAY]: JOB_STATUS.IN_PROGRESS, // needs customer OTP
  [JOB_STATUS.IN_PROGRESS]: JOB_STATUS.COMPLETED,
};

// Jobs assigned to this technician (all statuses).
export const getMyJobs = async (technicianId) => {
  const res = await api.get(`/technician/jobs/${technicianId}`);
  return res.jobs;
};

// Nearby (20 km) pending requests matching the technician's service type.
// Returns [] if the technician is Offline or has no location.
// The server only locks in the real earning on accept, so each request
// gets estimatedEarning for display only.
export const getNewRequests = async (technicianId) => {
  const res = await api.get(`/technician/new-requests/${technicianId}`);
  return res.requests.map((r) => ({
    ...r,
    estimatedEarning: earningForService(r.service),
  }));
};

export const acceptJob = (bookingId) =>
  api.put(`/technician/accept/${bookingId}`); // { bookingId, distance }

// Release an Assigned / On The Way job back to the pool.
export const cancelJob = (bookingId) =>
  api.put(`/technician/cancel-job/${bookingId}`);

// otp (4 digits from the customer) is required only for "In Progress".
export const updateJobStatus = (bookingId, status, otp) =>
  api.put(`/technician/status/${bookingId}`, {
    status,
    ...(otp ? { otp: String(otp).trim() } : {}),
  });