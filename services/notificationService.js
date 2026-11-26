// services/notificationService.js
// On-device notification feed for the technician app.
// The backend /notifications routes only support customers, so this
// service creates notifications locally from events the app already
// sees (new requests, job changes, chat messages) and keeps them in
// AsyncStorage. Nothing here calls the backend.
import AsyncStorage from "@react-native-async-storage/async-storage";

const STORAGE_KEY = "fixmate_technician_notifications";
const MAX_ITEMS = 100;

let items = []; // newest first
let loaded = false;
const listeners = new Set();

// Used to detect what changed between two polls. null = not seeded yet.
let seenRequestIds = null;
let lastJobStatuses = null;

const emit = () => listeners.forEach((fn) => fn(items));

const persist = async () => {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch (e) {
    // Storage failure should never break the app.
  }
};

// ---------- store ----------

export const loadNotifications = async () => {
  if (!loaded) {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      items = raw ? JSON.parse(raw) : [];
    } catch (e) {
      items = [];
    }
    loaded = true;
  }
  return items;
};

// Screens subscribe to get live updates (badge count, list).
// Returns an unsubscribe function: use it in a useEffect cleanup.
export const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

// notification: { id, key, title, message, type, read, createdAt (ms) }
// type: "info" | "success" | "warning"
// key (optional) prevents duplicates, e.g. "request-<bookingId>".
export const addNotification = async ({
  title,
  message,
  type = "info",
  key,
}) => {
  await loadNotifications();
  if (key && items.some((n) => n.key === key)) return null;

  const notification = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    key: key || null,
    title,
    message,
    type,
    read: false,
    createdAt: Date.now(),
  };

  items = [notification, ...items].slice(0, MAX_ITEMS);
  emit();
  persist();
  return notification;
};

export const getNotifications = async () => loadNotifications();

export const markAsRead = async (id) => {
  await loadNotifications();
  items = items.map((n) => (n.id === id ? { ...n, read: true } : n));
  emit();
  persist();
};

export const markAllAsRead = async () => {
  await loadNotifications();
  items = items.map((n) => ({ ...n, read: true }));
  emit();
  persist();
};

export const countUnread = (list = items) =>
  list.filter((n) => !n.read).length;

// Call on logout so the next technician starts clean.
export const clearNotifications = async () => {
  items = [];
  loaded = true;
  seenRequestIds = null;
  lastJobStatuses = null;
  emit();
  try {
    await AsyncStorage.removeItem(STORAGE_KEY);
  } catch (e) {}
};

// ---------- event helpers ----------

// Call with the result of getNewRequests() after every poll.
// The first call only records what already exists, so opening the app
// doesn't flood the feed. Returns how many new requests arrived.
export const notifyNewRequests = async (requests) => {
  const currentIds = new Set(requests.map((r) => r.id));

  if (seenRequestIds === null) {
    seenRequestIds = currentIds;
    return 0;
  }

  const fresh = requests.filter((r) => !seenRequestIds.has(r.id));
  seenRequestIds = currentIds;

  for (const r of fresh) {
    await addNotification({
      key: `request-${r.id}`,
      title: "New service request",
      message: `${r.service} • ${r.distance} km away${
        r.estimatedEarning ? ` • ~₹${r.estimatedEarning}` : ""
      }`,
      type: "info",
    });
  }
  return fresh.length;
};

// Call with the result of getMyJobs() after every refresh.
// Only reports changes the technician did NOT make themselves:
// the customer cancelling, or an admin taking the job away.
export const notifyJobChanges = async (jobs) => {
  const current = {};
  jobs.forEach((j) => {
    current[j.id] = j.status;
  });

  if (lastJobStatuses === null) {
    lastJobStatuses = current;
    return;
  }

  const ACTIVE = ["Assigned", "On The Way", "In Progress"];

  for (const [id, oldStatus] of Object.entries(lastJobStatuses)) {
    const newStatus = current[id];

    if (newStatus === "Cancelled" && oldStatus !== "Cancelled") {
      const job = jobs.find((j) => j.id === id);
      await addNotification({
        key: `cancelled-${id}`,
        title: "Job cancelled",
        message: `${job?.customerName || "The customer"} cancelled the ${
          job?.service || "service"
        } booking.`,
        type: "warning",
      });
    } else if (newStatus === undefined && ACTIVE.includes(oldStatus)) {
      // Active job disappeared from my list (e.g. reassigned by admin).
      await addNotification({
        key: `unassigned-${id}`,
        title: "Job no longer assigned",
        message: "One of your active jobs was removed from your list.",
        type: "warning",
      });
    }
  }

  lastJobStatuses = current;
};

// Call from the chat socket handler for messages from the customer
// when that chat screen is not open.
export const notifyChatMessage = (bookingId, message, customerName) =>
  addNotification({
    key: `chat-${message.id}`,
    title: customerName ? `Message from ${customerName}` : "New message",
    message: String(message.text || "").slice(0, 120),
    type: "info",
  });