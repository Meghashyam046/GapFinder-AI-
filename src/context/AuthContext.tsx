import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { authService } from '../services/authService';
import type {
  AuthTokenResponse,
  LoginPayload,
  ProfileUpdatePayload,
  RegisterPayload,
  User,
} from '../types';
import { clearAuthTokens, getAccessToken, setAuthTokens } from '../utils/authStorage';

interface AuthContextValue {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (payload: LoginPayload) => Promise<User>;
  register: (payload: RegisterPayload) => Promise<User>;
  demoLogin: () => Promise<User>;
  updateProfile: (payload: ProfileUpdatePayload) => Promise<User>;
  logout: () => void;
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function persistSession(data: AuthTokenResponse): User {
  setAuthTokens(data.access_token, data.refresh_token);
  return data.user;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(() => Boolean(getAccessToken()));

  useEffect(() => {
    const token = getAccessToken();
    if (!token) {
      setIsLoading(false);
      return;
    }

    let active = true;
    authService
      .getMe()
      .then((me) => {
        if (active) setUser(me);
      })
      .catch(() => {
        clearAuthTokens();
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const establishSession = useCallback(
    (res: AuthTokenResponse): User => {
      const nextUser = persistSession(res);
      queryClient.clear();
      setUser(nextUser);
      return nextUser;
    },
    [queryClient],
  );

  const login = useCallback(
    async (payload: LoginPayload): Promise<User> => establishSession(await authService.login(payload)),
    [establishSession],
  );

  const register = useCallback(
    async (payload: RegisterPayload): Promise<User> =>
      establishSession(await authService.register(payload)),
    [establishSession],
  );

  const demoLogin = useCallback(
    async (): Promise<User> => establishSession(await authService.demoLogin()),
    [establishSession],
  );

  const updateProfile = useCallback(async (payload: ProfileUpdatePayload): Promise<User> => {
    const updated = await authService.updateProfile(payload);
    setUser(updated);
    return updated;
  }, []);

  const logout = useCallback(() => {
    clearAuthTokens();
    queryClient.clear();
    setUser(null);
  }, [queryClient]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isLoading,
      login,
      register,
      demoLogin,
      updateProfile,
      logout,
    }),
    [user, isLoading, login, register, demoLogin, updateProfile, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
