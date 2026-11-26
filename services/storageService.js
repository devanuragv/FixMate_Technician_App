import AsyncStorage from '@react-native-async-storage/async-storage';
import { STORAGE_KEYS } from '../constants/storageKeys';

export const saveItem = async (key, value) => {
  try {
    await AsyncStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
  } catch (e) {
    console.warn('storage save failed', key, e);
  }
};

export const getItem = async (key) => {
  try {
    return await AsyncStorage.getItem(key);
  } catch (e) {
    return null;
  }
};

export const getJSON = async (key) => {
  const raw = await getItem(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

export const removeItem = async (key) => {
  try {
    await AsyncStorage.removeItem(key);
  } catch (e) {}
};

// ---- Auth helpers ----
export const saveToken = (token) => saveItem(STORAGE_KEYS.TOKEN, token);
export const getToken = () => getItem(STORAGE_KEYS.TOKEN);
export const saveUser = (user) => saveItem(STORAGE_KEYS.USER, user);
export const getUser = () => getJSON(STORAGE_KEYS.USER);

export const clearSession = async () => {
  await Promise.all([removeItem(STORAGE_KEYS.TOKEN), removeItem(STORAGE_KEYS.USER)]);
};

export default { saveItem, getItem, getJSON, removeItem, saveToken, getToken, saveUser, getUser, clearSession };