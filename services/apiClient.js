// services/apiClient.js
// Shared axios instance + token storage for every service.
import axios from "axios";
import * as SecureStore from "expo-secure-store";
import { API_URL, SOCKET_URL } from "../constants/api";

const TOKEN_KEY = "fixmate_technician_token";
const TECH_KEY = "fixmate_technician";

export const tokenStorage = {
  getToken: () => SecureStore.getItemAsync(TOKEN_KEY),
  setToken: (token) => SecureStore.setItemAsync(TOKEN_KEY, token),
  async getTechnician() {
    const raw = await SecureStore.getItemAsync(TECH_KEY);
    return raw ? JSON.parse(raw) : null;
  },
  setTechnician: (tech) =>
    SecureStore.setItemAsync(TECH_KEY, JSON.stringify(tech)),
  async clear() {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
    await SecureStore.deleteItemAsync(TECH_KEY);
  },
};

// Lets the app (e.g. AuthContext) log the user out when the token expires.
let onUnauthorized = null;
export const setUnauthorizedHandler = (fn) => {
  onUnauthorized = fn;
};

// "/uploads/..." paths are served from the server root, not from /api.
export const resolveAssetUrl = (path) => {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  return SOCKET_URL + path;
};

const api = axios.create({ baseURL: API_URL, timeout: 15000 });

api.interceptors.request.use(async (config) => {
  const token = await tokenStorage.getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (response) => response.data,
  async (error) => {
    const status = error.response?.status;
    const data = error.response?.data;

    // 401 on login means "wrong password", so only treat it as an
    // expired session when a token was actually sent.
    if (status === 401 && error.config?.headers?.Authorization) {
      await tokenStorage.clear();
      onUnauthorized?.();
    }

    const err = new Error(
      data?.message ||
        (error.request
          ? "Cannot reach the server. Check your internet connection."
          : error.message)
    );
    err.status = status;
    err.data = data; // e.g. { locationRequired: true }
    throw err;
  }
);

export default api;