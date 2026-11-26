export const JOB_STATUS = {
  PENDING: 'pending',
  ACCEPTED: 'accepted',
  ON_THE_WAY: 'on_the_way',
  IN_PROGRESS: 'in_progress',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
  REJECTED: 'rejected',
};

export const JOB_STATUS_LABELS = {
  pending: 'New request',
  accepted: 'Accepted',
  on_the_way: 'On the way',
  in_progress: 'In progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
  rejected: 'Rejected',
};

// Next step a technician can take from each status
export const NEXT_STATUS = {
  accepted: 'on_the_way',
  on_the_way: 'in_progress',
  in_progress: 'completed',
};

export const NEXT_STATUS_ACTION = {
  accepted: 'Start travelling',
  on_the_way: 'Start job',
  in_progress: 'Mark as completed',
};

export const ACTIVE_STATUSES = ['accepted', 'on_the_way', 'in_progress'];
export const HISTORY_STATUSES = ['completed', 'cancelled', 'rejected'];