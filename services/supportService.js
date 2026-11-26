import apiClient from './apiClient';

// NOTE: endpoints are assumptions - match them to your backend (issueRoutes.js).

export const reportIssue = async ({ subject, message, jobId }) => {
  const res = await apiClient.post('/api/issues', { subject, message, jobId });
  return res.data;
};

export const getMyIssues = async () => {
  const res = await apiClient.get('/api/issues/my');
  return res.data;
};

export const contactSupport = async ({ subject, message }) => {
  const res = await apiClient.post('/api/issues', { subject, message, type: 'technician_support' });
  return res.data;
};

export default { reportIssue, getMyIssues, contactSupport };