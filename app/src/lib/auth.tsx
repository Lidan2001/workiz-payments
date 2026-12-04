import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import { ApiError, api, setAuthToken, setUnauthorizedHandler, type User } from './api';

const TOKEN_KEY = 'workiz_session_token';
const USER_KEY = 'workiz_session_user';

type AuthState = { status: 'loading' } | { status: 'out' } | { status: 'in'; user: User };

interface AuthContextValue {
  state: AuthState;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// SecureStore can throw (e.g. keychain unavailable): a failure must never crash the app.
const store = {
  get: (k: string) => SecureStore.getItemAsync(k).catch(() => null),
  set: (k: string, v: string) => SecureStore.setItemAsync(k, v).catch(() => undefined),
  del: (k: string) => SecureStore.deleteItemAsync(k).catch(() => undefined),
};

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });

  const clearSession = useCallback(async () => {
    setAuthToken(null);
    await Promise.all([store.del(TOKEN_KEY), store.del(USER_KEY)]);
    setState({ status: 'out' });
  }, []);

  // Restore the session on app start: the JWT lives in the device's secure storage (Keychain / Keystore).
  useEffect(() => {
    setUnauthorizedHandler(() => void clearSession());
    (async () => {
      const token = await store.get(TOKEN_KEY);
      if (!token) return setState({ status: 'out' });
      setAuthToken(token);
      try {
        const { user } = await api.me(); // the server decides if the token is still valid
        setState({ status: 'in', user });
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return clearSession();
        // Offline / server hiccup: keep the technician signed in using the cached profile.
        const cached = await store.get(USER_KEY);
        setState({ status: 'in', user: cached ? (JSON.parse(cached) as User) : { id: 'tech', email: '', name: 'Technician' } });
      }
    })();
    return () => setUnauthorizedHandler(null);
  }, [clearSession]);

  const signIn = useCallback(async (email: string, password: string) => {
    const { token, user } = await api.login(email.trim(), password);
    setAuthToken(token);
    await Promise.all([store.set(TOKEN_KEY, token), store.set(USER_KEY, JSON.stringify(user))]);
    setState({ status: 'in', user });
  }, []);

  const signOut = useCallback(async () => {
    await api.logout().catch(() => undefined); // best effort: revokes the token server-side
    await clearSession();
  }, [clearSession]);

  const value = useMemo(() => ({ state, signIn, signOut }), [state, signIn, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
