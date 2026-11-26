// services/chatService.js
// Technician <-> customer chat for one booking, over Socket.IO.
// The chat room id is the booking id. The backend only lets the
// technician assigned to the booking join.
import { io } from "socket.io-client";
import { API_BASE_URL } from "../constants/api";
import { tokenStorage } from "./apiClient";
import { toMillis } from "./dateUtils";

// Socket.IO lives on the server root, not under /api.
const SERVER_ORIGIN = API_BASE_URL.replace(/\/api\/?$/, "");

let socket = null;

const getSocket = () => {
  if (!socket) {
    socket = io(SERVER_ORIGIN, {
      transports: ["websocket"],
      reconnection: true,
      // Called on every (re)connect so a fresh token is always used.
      auth: (cb) => {
        tokenStorage.getToken().then((token) => cb({ token }));
      },
    });
  }
  return socket;
};

// Call on logout so the next login gets a new connection/token.
export const disconnectChat = () => {
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }
};

/**
 * Open the chat for a booking.
 *
 * handlers:
 *  onHistory(messages)         full history, sorted oldest -> newest
 *  onMessage(message)          each new message (yours and the customer's)
 *  onError(text)               chat_error / connect_error text
 *  onConnectionChange(bool)    true when connected
 *
 * Returns { sendMessage(text), close() }. Call close() when the
 * screen unmounts.
 *
 * message: { id, senderId, senderRole: "customer" | "technician",
 *            text, createdAt }
 * Use senderRole === "technician" to tell which messages are yours.
 */
export const openChat = (
  bookingId,
  { onHistory, onMessage, onError, onConnectionChange } = {}
) => {
  const s = getSocket();

  const join = () => s.emit("join_chat", { bookingId });

  const handleConnect = () => {
    onConnectionChange?.(true);
    join(); // also re-joins automatically after a reconnect
  };
  const handleDisconnect = () => onConnectionChange?.(false);
  const handleHistory = (payload) => {
    if (payload?.bookingId !== bookingId) return;
    const sorted = [...(payload.messages || [])].sort(
      (a, b) => toMillis(a.createdAt) - toMillis(b.createdAt)
    );
    onHistory?.(sorted);
  };
  const handleNew = (payload) => {
    if (payload?.bookingId === bookingId) onMessage?.(payload.message);
  };
  const handleError = (payload) =>
    onError?.(payload?.message || "Chat error");
  const handleConnectError = (err) =>
    onError?.(err?.message || "Unable to connect to chat");

  s.on("connect", handleConnect);
  s.on("disconnect", handleDisconnect);
  s.on("chat_history", handleHistory);
  s.on("new_message", handleNew);
  s.on("chat_error", handleError);
  s.on("connect_error", handleConnectError);

  // If already connected, "connect" won't fire again, so join now.
  if (s.connected) {
    onConnectionChange?.(true);
    join();
  }

  return {
    sendMessage(text) {
      const clean = String(text || "").trim();
      if (!clean) return;
      s.emit("send_message", { bookingId, text: clean });
    },
    close() {
      s.off("connect", handleConnect);
      s.off("disconnect", handleDisconnect);
      s.off("chat_history", handleHistory);
      s.off("new_message", handleNew);
      s.off("chat_error", handleError);
      s.off("connect_error", handleConnectError);
    },
  };
};