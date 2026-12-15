'use client';

import { useState, useEffect, createContext, useContext, ReactNode, useCallback } from 'react';
import { User } from '@/types';
import { AuthService } from '@/services/auth.service';
import { useRouter } from 'next/navigation';

export type SignOutState = 'idle' | 'pending' | 'failed';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  /** While not 'idle', workspace content must stay hidden. */
  signOutState: SignOutState;
  login: (email: string, password: string) => Promise<{ success: boolean; message?: string }>;
  logout: () => Promise<void>;
  cancelSignOut: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [signOutState, setSignOutState] = useState<SignOutState>('idle');

  const refreshUser = useCallback(async () => {
    try {
      const res = await AuthService.getMe();
      if (res.success && res.data) setUser(res.data);
      else setUser(null);
    } catch {
      setUser(null);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Refreshes auth from the cookie/API after the app mounts.
    refreshUser().finally(() => setLoading(false));
  }, [refreshUser]);

  useEffect(() => {
    // Only clear the user here. Protected pages redirect to Login themselves
    // (see DashboardLayout); public pages such as /register must stay reachable.
    const handleUnauthorized = () => setUser(null);
    window.addEventListener('taskflow:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('taskflow:unauthorized', handleUnauthorized);
  }, []);

  const login = async (email: string, password: string) => {
    try {
      const res = await AuthService.login(email, password);
      if (res.success && res.data) {
        setUser(res.data.user);
        return { success: true };
      }
      return { success: false, message: res.message };
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Login failed.';
      return { success: false, message: msg };
    }
  };

  // Wait for the server to clear the session before leaving the workspace. The
  // session cookie is HTTP-only, so only the server can end it; if that fails
  // the session is still active and the user must be told so.
  const logout = useCallback(async () => {
    setSignOutState('pending');
    try {
      await AuthService.logout();
      setUser(null);
      setSignOutState('idle');
      router.replace('/login');
    } catch {
      setSignOutState('failed');
    }
  }, [router]);

  const cancelSignOut = useCallback(() => setSignOutState('idle'), []);

  return (
    <AuthContext.Provider value={{ user, loading, signOutState, login, logout, cancelSignOut, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextType {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
