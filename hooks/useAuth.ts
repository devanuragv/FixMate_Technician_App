import { useCallback, useEffect, useState } from 'react';
import { clearSession, getToken, getUser, saveToken, saveUser } from '../services/storageService';
// @ts-ignore - JS service; adjust the function name if yours differs
import * as authService from '../services/authService';

type Technician = Record<string, any>;

export default function useAuth() {
  const [user, setUser] = useState<Technician | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Restore saved session on app start
  useEffect(() => {
    (async () => {
      const [t, u] = await Promise.all([getToken(), getUser()]);
      setToken(t);
      setUser(u);
      setLoading(false);
    })();
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    setError(null);
    setLoading(true);
    try {
      // ASSUMPTION: authService.login(email, password) -> { token, technician }
      const data = await (authService as any).login(email, password);
      const t = data.token;
      const u = data.technician || data.user;
      await saveToken(t);
      await saveUser(u);
      setToken(t);
      setUser(u);
      return true;
    } catch (e: any) {
      setError(e?.response?.data?.message || e?.message || 'Login failed. Check your details and try again.');
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    await clearSession();
    setToken(null);
    setUser(null);
  }, []);

  const updateUser = useCallback(async (patch: Technician) => {
    const next = { ...(user || {}), ...patch };
    setUser(next);
    await saveUser(next);
  }, [user]);

  return { user, token, loading, error, isLoggedIn: !!token, login, logout, updateUser };
}