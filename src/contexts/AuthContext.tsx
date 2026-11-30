import { useQueryClient } from '@tanstack/react-query';
import { signInWithPopup, signOut } from 'firebase/auth';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  hasPermission,
  type Permission,
  type RegisterRequest,
  type UserSummary,
} from '../contracts/index.ts';
import { ApiClientError, apiRequest, setInMemoryAuthToken } from '../lib/api-client.ts';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import { useLiveAnnouncer } from './LiveAnnouncerContext.tsx';

interface AuthSessionPayload {
  user: UserSummary;
  sessionToken?: string;
  pendingApproval?: boolean;
  message?: string;
}

export interface RegisterResult {
  ok: boolean;
  pendingApproval?: boolean;
  message?: string;
}

interface AuthContextValue {
  user: UserSummary | null;
  isLoading: boolean;
  isSubmitting: boolean;
  error: string | null;
  clearError: () => void;
  can: (permission: Permission) => boolean;
  loginWithPassword: (email: string, password: string) => Promise<boolean>;
  registerWithPassword: (payload: RegisterRequest) => Promise<RegisterResult>;
  signInWithGoogle: () => Promise<boolean>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserSummary | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const { announce } = useLiveAnnouncer();

  const clearError = useCallback((): void => {
    setError(null);
  }, []);

  const refreshSession = useCallback(async (): Promise<void> => {
    setIsLoading(true);
    try {
      const response = await apiRequest<{ authenticated?: boolean; user: UserSummary | null }>(
        '/api/auth/session',
      );
      setUser(response.user ?? null);
      setError(null);
    } catch (err: unknown) {
      setUser(null);
      if (err instanceof ApiClientError && err.statusCode === 401) {
        setError(null);
      } else {
        setError(err instanceof Error ? err.message : 'Session unavailable');
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const loginWithPassword = useCallback(
    async (email: string, password: string): Promise<boolean> => {
      setIsSubmitting(true);
      setError(null);
      try {
        setInMemoryAuthToken(null);
        const response = await apiRequest<AuthSessionPayload>('/api/auth/login', {
          method: 'POST',
          body: { email, password },
        });
        if (response.sessionToken) {
          setInMemoryAuthToken(response.sessionToken);
        }
        setUser(response.user);
        await queryClient.invalidateQueries();
        announce(`Signed in as ${response.user.fullName} (${response.user.role}).`);
        return true;
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Unable to sign in');
        return false;
      } finally {
        setIsSubmitting(false);
      }
    },
    [announce, queryClient],
  );

  const registerWithPassword = useCallback(
    async (payload: RegisterRequest): Promise<RegisterResult> => {
      setIsSubmitting(true);
      setError(null);
      try {
        setInMemoryAuthToken(null);
        const response = await apiRequest<AuthSessionPayload>('/api/auth/register', {
          method: 'POST',
          body: payload,
        });
        if (response.pendingApproval) {
          announce('Registration submitted and pending Placement Dean approval.');
          return {
            ok: true,
            pendingApproval: true,
            message:
              response.message ??
              'Your account request has been submitted for Placement Dean approval before sign-in.',
          };
        }
        if (response.sessionToken) {
          setInMemoryAuthToken(response.sessionToken);
        }
        setUser(response.user);
        await queryClient.invalidateQueries();
        announce(`Account created for ${response.user.fullName}.`);
        return { ok: true, pendingApproval: false };
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Unable to register account');
        return { ok: false };
      } finally {
        setIsSubmitting(false);
      }
    },
    [announce, queryClient],
  );

  const signInWithGoogle = useCallback(async (): Promise<boolean> => {
    if (!auth || !googleAuthProvider) {
      setError(
        'Google Sign-In is disabled or unconfigured in this local environment. Sign in with your College USN or institutional password instead.',
      );
      return false;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      const credential = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await credential.user.getIdToken();
      setInMemoryAuthToken(idToken);
      const response = await apiRequest<AuthSessionPayload>('/api/auth/login', {
        method: 'POST',
        body: { idToken },
      });
      if (response.sessionToken) {
        setInMemoryAuthToken(response.sessionToken);
      }
      setUser(response.user);
      await queryClient.invalidateQueries();
      announce(`Signed in as ${response.user.fullName}.`);
      return true;
    } catch (err: unknown) {
      setInMemoryAuthToken(null);
      setError(err instanceof Error ? err.message : 'Google sign-in could not be completed');
      return false;
    } finally {
      setIsSubmitting(false);
    }
  }, [announce, queryClient]);

  const logout = useCallback(async (): Promise<void> => {
    setIsSubmitting(true);
    setError(null);
    try {
      setInMemoryAuthToken(null);
      if (auth) {
        await signOut(auth).catch(() => undefined);
      }
      await apiRequest<{ success: boolean }>('/api/auth/logout', { method: 'POST' });
      setUser(null);
      queryClient.clear();
      announce('Signed out of Placify.');
    } finally {
      setIsSubmitting(false);
    }
  }, [announce, queryClient]);

  const can = useCallback(
    (permission: Permission): boolean => {
      if (!user) {
        return false;
      }
      return hasPermission(user.role, permission);
    },
    [user],
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isSubmitting,
        error,
        clearError,
        can,
        loginWithPassword,
        registerWithPassword,
        signInWithGoogle,
        logout,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
