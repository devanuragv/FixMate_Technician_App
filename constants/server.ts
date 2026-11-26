import { Platform } from 'react-native';
import Constants from 'expo-constants';

// Leave empty to auto-detect your PC's IP from the Expo dev server.
// If auto-detect ever fails, type it here, e.g. 'http://192.168.1.10:5000'
const MANUAL_URL = '';

const PORT = 5000;

function detectHost(): string | undefined {
  const hostUri =
    Constants.expoConfig?.hostUri ?? (Constants as any).expoGoConfig?.debuggerHost;
  return hostUri?.split(':')[0];
}

const host = detectHost() || (Platform.OS === 'android' ? '10.0.2.2' : 'localhost');

export const SERVER_URL = (MANUAL_URL || `http://${host}:${PORT}`).replace(/\/+$/, ''); // no /api
export const API_URL = `${SERVER_URL}/api`;
export const SOCKET_URL = SERVER_URL;
export const API_BASE_URL = API_URL;