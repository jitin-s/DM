import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { getSupabaseClient } from '../lib/supabaseClient';

export interface UserProfile {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  role: 'user' | 'moderator' | 'admin';
  createdAt?: string;
}

export type AuthModalMode = 'login' | 'signup' | 'forgot' | 'reset';

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  profile: UserProfile | null;
  isLoading: boolean;
  isConfigured: boolean;
  isAuthModalOpen: boolean;
  authModalMode: AuthModalMode;
  authBannerMessage: string | null;
  isProfileModalOpen: boolean;
  openAuthModal: (mode?: AuthModalMode, pendingAction?: () => void, bannerMessage?: string | null) => void;
  closeAuthModal: () => void;
  setAuthModalMode: (mode: AuthModalMode) => void;
  openProfileModal: () => void;
  closeProfileModal: () => void;
  refreshProfile: () => Promise<UserProfile | null>;
  updateProfile: (updates: { username?: string; displayName?: string; avatarUrl?: string | null }) => Promise<{ success: boolean; error?: string }>;
  signOut: () => Promise<void>;
  getAccessToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const OAUTH_RETURN_KEY = 'dm_auth_return_to';

export function saveOAuthReturnPath() {
  try {
    const current = window.location.pathname + window.location.search;
    if (!current.startsWith('/auth/callback')) {
      sessionStorage.setItem(OAUTH_RETURN_KEY, current);
    }
  } catch {
    // Ignore storage errors
  }
}

export function popOAuthReturnPath(): string {
  try {
    const val = sessionStorage.getItem(OAUTH_RETURN_KEY);
    sessionStorage.removeItem(OAUTH_RETURN_KEY);
    if (val && val.startsWith('/') && !val.startsWith('/auth/callback')) {
      return val;
    }
  } catch {
    // Ignore storage errors
  }
  return '/';
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isConfigured, setIsConfigured] = useState(true);

  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<AuthModalMode>('login');
  const [authBannerMessage, setAuthBannerMessage] = useState<string | null>(null);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);

  const pendingActionRef = useRef<(() => void) | null>(null);

  const fetchBackendProfile = useCallback(async (accessToken: string): Promise<UserProfile | null> => {
    try {
      const res = await fetch('/api/community/profile', {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: 'no-store',
      });
      if (res.status === 401) {
        return null;
      }
      if (!res.ok) return null;
      const data = await res.json();
      if (data?.profile) {
        const p: UserProfile = {
          id: data.profile.id,
          username: data.profile.username,
          displayName: data.profile.display_name,
          avatarUrl: data.profile.avatar_url || null,
          role: data.profile.role || 'user',
          createdAt: data.profile.created_at,
        };
        setProfile(p);
        return p;
      }
      return null;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    let subscription: { unsubscribe: () => void } | null = null;

    getSupabaseClient().then(async client => {
      if (!active) return;
      if (!client) {
        setIsConfigured(false);
        setIsLoading(false);
        return;
      }

      setIsConfigured(true);

      const { data } = await client.auth.getSession();
      if (!active) return;

      const initSession = data?.session || null;
      setSession(initSession);
      setUser(initSession?.user || null);

      if (initSession?.access_token) {
        await fetchBackendProfile(initSession.access_token);
      }

      if (active) setIsLoading(false);

      const { data: listenerData } = client.auth.onAuthStateChange(async (event, nextSession) => {
        if (!active) return;
        setSession(nextSession);
        setUser(nextSession?.user || null);

        if (event === 'PASSWORD_RECOVERY') {
          setAuthModalMode('reset');
          setIsAuthModalOpen(true);
        }

        if (nextSession?.access_token) {
          await fetchBackendProfile(nextSession.access_token);
          if (event === 'SIGNED_IN') {
            setIsAuthModalOpen(false);
            setAuthBannerMessage(null);
            const action = pendingActionRef.current;
            pendingActionRef.current = null;
            if (action) {
              setTimeout(() => action(), 60);
            }
          }
        } else {
          setProfile(null);
        }
      });

      subscription = listenerData?.subscription || null;
    });

    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, [fetchBackendProfile]);

  const openAuthModal = useCallback(
    (mode: AuthModalMode = 'login', pendingAction?: () => void, bannerMessage: string | null = null) => {
      pendingActionRef.current = pendingAction || null;
      setAuthModalMode(mode);
      setAuthBannerMessage(bannerMessage);
      setIsAuthModalOpen(true);
    },
    []
  );

  const closeAuthModal = useCallback(() => {
    pendingActionRef.current = null;
    setAuthBannerMessage(null);
    setIsAuthModalOpen(false);
  }, []);

  const openProfileModal = useCallback(() => setIsProfileModalOpen(true), []);
  const closeProfileModal = useCallback(() => setIsProfileModalOpen(false), []);

  const getAccessToken = useCallback(async (): Promise<string | null> => {
    const client = await getSupabaseClient();
    if (!client) return null;
    const { data, error } = await client.auth.getSession();
    if (error || !data?.session) {
      setSession(null);
      setUser(null);
      setProfile(null);
      return null;
    }
    return data.session.access_token;
  }, []);

  const refreshProfile = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) return null;
    return fetchBackendProfile(token);
  }, [getAccessToken, fetchBackendProfile]);

  const updateProfile = useCallback(
    async (updates: { username?: string; displayName?: string; avatarUrl?: string | null }) => {
      const token = await getAccessToken();
      if (!token) {
        openAuthModal('login', undefined, 'Your session has expired. Please sign in again.');
        return { success: false, error: 'Session expired. Please sign in again.' };
      }

      const res = await fetch('/api/community/profile', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(updates),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        return { success: false, error: data.error || 'Could not update profile.' };
      }

      if (data.profile) {
        setProfile({
          id: data.profile.id,
          username: data.profile.username,
          displayName: data.profile.display_name,
          avatarUrl: data.profile.avatar_url || null,
          role: data.profile.role || 'user',
          createdAt: data.profile.created_at,
        });
      }
      return { success: true };
    },
    [getAccessToken, openAuthModal]
  );

  const signOut = useCallback(async () => {
    const client = await getSupabaseClient();
    if (client) {
      await client.auth.signOut();
    }
    setUser(null);
    setSession(null);
    setProfile(null);
    setIsProfileModalOpen(false);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile,
        isLoading,
        isConfigured,
        isAuthModalOpen,
        authModalMode,
        authBannerMessage,
        isProfileModalOpen,
        openAuthModal,
        closeAuthModal,
        setAuthModalMode,
        openProfileModal,
        closeProfileModal,
        refreshProfile,
        updateProfile,
        signOut,
        getAccessToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
