import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../api/client';
import type { AuthSession, RegisterInput, UserProfile } from './types';

type AuthContextValue = {
  initializing: boolean;
  startupError: string;
  session: AuthSession | null;
  profile: UserProfile | null;
  retryInitialization: () => Promise<void>;
  login: (username: string, password: string) => Promise<void>;
  register: (input: RegisterInput) => Promise<string>;
  logout: () => Promise<void>;
  reloadProfile: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: React.PropsWithChildren) {
  const [initializing, setInitializing] = useState(true);
  const [startupError, setStartupError] = useState('');
  const [session, setSession] = useState<AuthSession | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);

  const reloadProfile = useCallback(async () => {
    const result = await api.getProfile<UserProfile>();
    setProfile(result);
    setSession(api.currentSession);
  }, []);

  const initialize = useCallback(async () => {
    setInitializing(true);
    setStartupError('');
    try {
      const restored = await api.restoreSession();
      setSession(restored);
      if (restored) {
        await reloadProfile();
      } else {
        setProfile(null);
      }
    } catch (error) {
      setSession(api.currentSession);
      setStartupError(error instanceof Error ? error.message : 'Unable to restore your sign-in.');
    } finally {
      setInitializing(false);
    }
  }, [reloadProfile]);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  useEffect(() => api.subscribeToSession(setSession), []);

  const login = useCallback(async (username: string, password: string) => {
    setStartupError('');
    const nextSession = await api.login(username, password);
    setSession(nextSession);
    try {
      await reloadProfile();
    } catch (error) {
      setStartupError(error instanceof Error ? error.message : 'Unable to load your profile.');
      throw error;
    }
  }, [reloadProfile]);

  const register = useCallback(async (input: RegisterInput) => {
    const result = await api.register(input);
    return result.message;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } finally {
      setSession(null);
      setProfile(null);
    }
  }, []);

  const value = useMemo<AuthContextValue>(() => ({
    initializing,
    startupError,
    session,
    profile,
    retryInitialization: initialize,
    login,
    register,
    logout,
    reloadProfile,
  }), [initializing, startupError, session, profile, initialize, login, register, logout, reloadProfile]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider.');
  return value;
}
