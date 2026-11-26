// services/dateUtils.js
// Backend dates arrive in different shapes:
//  - REST (Firestore Timestamp): { _seconds, _nanoseconds } or { seconds, nanoseconds }
//  - Socket "new_message": ISO string
// This turns any of them into milliseconds (0 if unknown).
export const toMillis = (value) => {
  if (!value) return 0;
  if (typeof value === "object") {
    const seconds = value._seconds ?? value.seconds;
    if (seconds !== undefined) return Number(seconds) * 1000;
  }
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? 0 : t;
};