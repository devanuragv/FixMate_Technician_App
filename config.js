// App-wide configuration for the FixMate technician app.
// The server address now lives in one place: constants/server.ts

import { SERVER_URL, SOCKET_URL as SERVER_SOCKET_URL } from '../constants/server';

// Your old config.js had API_BASE_URL WITHOUT "/api", so I map it to
// SERVER_URL to keep behavior the same.
export const API_BASE_URL = SERVER_URL;

export const SOCKET_URL = SERVER_SOCKET_URL;

export const REQUEST_TIMEOUT_MS = 15000;
export const APP_NAME = 'FixMate Technician';

// Single place for colors used by the new components. Swap these for values from theme.js if you prefer.
export const COLORS = {
  primary: '#0F5C5C',
  primaryDark: '#0A4343',
  accent: '#F2A33A',
  background: '#F5F7F7',
  surface: '#FFFFFF',
  text: '#16292B',
  muted: '#6B7C7E',
  border: '#DCE4E4',
  success: '#2E9E5B',
  warning: '#E0902B',
  danger: '#D64545',
  info: '#2F7FD1',
};

export default { API_BASE_URL, SOCKET_URL, REQUEST_TIMEOUT_MS, APP_NAME, COLORS };