import { io } from 'socket.io-client';
import { SOCKET_URL } from '../config';

let socket = null;

export const connectSocket = (token) => {
  if (socket?.connected) return socket;
  if (socket) socket.disconnect();

  socket = io(SOCKET_URL, {
    transports: ['websocket'],
    auth: { token },
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 1500,
  });

  return socket;
};

export const getSocket = () => socket;
export const isSocketConnected = () => !!socket?.connected;

export const disconnectSocket = () => {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
};

export const emitEvent = (event, payload, ack) => {
  if (!socket) return false;
  socket.emit(event, payload, ack);
  return true;
};

export const onEvent = (event, handler) => {
  if (!socket) return () => {};
  socket.on(event, handler);
  return () => socket && socket.off(event, handler);
};

// Chat / job rooms (event names must match backend/socket/chatSocket.js)
export const joinRoom = (roomId) => emitEvent('joinRoom', roomId);
export const leaveRoom = (roomId) => emitEvent('leaveRoom', roomId);
export const sendChatMessage = (message) => emitEvent('sendMessage', message);