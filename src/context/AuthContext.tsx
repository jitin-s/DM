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
import { usePreferences, UserProfileSettings } from './PreferencesContext';

export type AuthStatus = 'INITIALIZING' | 'LOGGED_OUT' | 'LOGGED_IN';

export interface UserProfile {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  role: 'user' | 'moderator' | 'admin';
  isPremium: boolean;
  premiumTier?: string | null;
  settings?: UserProfileSettings;
  createdAt?: string;
}

export interface PendingAuthIntent {
  type: 'comment' | 'reply' | 'vote' | 'react' | 'rate' | 'watchlist';
  animeId?: string;
  episodeId?: string;
  targetId?: string | number;
  draftText?: string;
  returnPath?: string;
  createdAt: number;
}

export type AuthModalMode = 'login' | 'signup' | 'forgot' | 'reset';

interface AuthContextValue {
  authState: AuthStatus;
  user: User | null;
  session: Session | null;
  profile: UserProfile | null;
  isPremium: boolean;
  isAdmin: boolean;
  isAdFree: boolean;
  isLoading: boolean;
  isConfigured: boolean;
  isAuthModalOpen: boolean;
  authModalMode: AuthModalMode;
  authBannerMessage: string | null;
  accountRemovedNotice: string | null;
  dismissAccountRemovedNotice: () => void;
  pendingIntent: PendingAuthIntent | null;
  isProfileModalOpen: boolean;
  openAuthModal: (
    mode?: AuthModalMode,
    pendingActionOrIntent?: (() => void) | PendingAuthIntent,
    bannerMessage?: string | null
  ) => void;
  closeAuthModal: () => void;
  setAuthModalMode: (mode: AuthModalMode) => void;
  clearPendingIntent: () => void;
  openProfileModal: () => void;
  closeProfileModal: () => void;
  refreshProfile: () => Promise<UserProfile | null>;
  syncSessionFromClient: () => Promise<Session | null>;
  updateProfile: (updates: {
    username?: string;
    displayName?: string | null;
    avatarUrl?: string | null;
    settings?: Partial<UserProfileSettings>;
  }) => Promise<{ success: boolean; error?: string }>;
  signOut: () => Promise<void>;
  getAccessToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const OAUTH_RETURN_KEY = 'dm_auth_return_to';
const PENDING_INTENT_KEY = 'dm_auth_pending_intent';
const PENDING_INTENT_TTL_MS = 15 * 60 * 1000;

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

function savePendingIntentStorage(intent: PendingAuthIntent | null) {
  try {
    if (!intent) {
      sessionStorage.removeItem(PENDING_INTENT_KEY);
    } else {
      sessionStorage.setItem(PENDING_INTENT_KEY, JSON.stringify(intent));
    }
  } catch {
    // Ignore storage errors
  }
}

function readPendingIntentStorage(): PendingAuthIntent | null {
  try {
    const raw = sessionStorage.getItem(PENDING_INTENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingAuthIntent;
    if (!parsed || !parsed.type || Date.now() - Number(parsed.createdAt || 0) > PENDING_INTENT_TTL_MS) {
      sessionStorage.removeItem(PENDING_INTENT_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Derive an immediate UI profile from Supabase auth user metadata so avatar and username
 * appear right away on OAuth / Email sign-in without waiting for secondary database queries.
 */
export function deriveFallbackProfile(authUser: User): UserProfile {
  const meta = (authUser.user_metadata || {}) as Record<string, any>;
  const rawSlug = String(
    meta.preferred_username || meta.user_name || meta.username || authUser.email?.split('@')[0] || 'slayer'
  )
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 14);
  const username = rawSlug.length >= 3 ? rawSlug : `u_${authUser.id.replace(/-/g, '').slice(0, 8)}`;
  const displayName =
    String(
      meta.full_name || meta.name || meta.user_name || meta.preferred_username || authUser.email?.split('@')[0] || username
    )
      .trim()
      .slice(0, 40) || username;
  const avatarUrl =
    (typeof meta.avatar_url === 'string' && meta.avatar_url) ||
    (typeof meta.picture === 'string' && meta.picture) ||
    null;

  return {
    id: authUser.id,
    username,
    displayName,
    avatarUrl,
    role: 'user',
    isPremium: false,
    premiumTier: null,
    createdAt: authUser.created_at,
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { applyProfileSettings } = usePreferences();
  const [authState, setAuthState] = useState<AuthStatus>('INITIALIZING');
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isConfigured, setIsConfigured] = useState(true);

  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<AuthModalMode>('login');
  const [authBannerMessage, setAuthBannerMessage] = useState<string | null>(null);
  const [accountRemovedNotice, setAccountRemovedNotice] = useState<string | null>(null);
  const [pendingIntent, setPendingIntent] = useState<PendingAuthIntent | null>(() => readPendingIntentStorage());
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);

  const pendingActionRef = useRef<(() => void) | null>(null);

  const dismissAccountRemovedNotice = useCallback(() => {
    setAccountRemovedNotice(null);
  }, []);

  /**
   * Immediately erase all client-side session state, privileged flags, cached tokens,
   * and avatar frame settings if the profile was deleted from Supabase or revoked.
   */
  const purgeDeletedAccountSession = useCallback(
    async (noticeMessage?: string) => {
      pendingActionRef.current = null;
      setPendingIntent(null);
      savePendingIntentStorage(null);
      try {
        sessionStorage.removeItem(OAUTH_RETURN_KEY);
        localStorage.removeItem('devilmotion_token');
      } catch {
        // Ignore storage errors
      }
      applyProfileSettings({ avatarFrame: 'none' });
      setUser(null);
      setSession(null);
      setProfile(null);
      setAuthState('LOGGED_OUT');
      setIsProfileModalOpen(false);

      try {
        const client = await getSupabaseClient();
        if (client) {
          await client.auth.signOut({ scope: 'local' }).catch(() => {});
        }
      } catch {
        // Ignore signOut cleanup errors
      }

      if (noticeMessage) {
        setAccountRemovedNotice(noticeMessage);
      }
    },
    [applyProfileSettings]
  );

  const fetchBackendProfile = useCallback(
    async (accessToken: string, authUser?: User | null): Promise<UserProfile | null> => {
      try {
        const res = await fetch('/api/community/profile', {
          headers: { Authorization: `Bearer ${accessToken}` },
          cache: 'no-store',
        });

        if (res.status === 401 || res.status === 404) {
          const errData = await res.json().catch(() => null);
          const msg =
            errData?.code === 'PROFILE_DELETED'
              ? 'Your account profile was removed. Please sign up again to continue.'
              : undefined;
          await purgeDeletedAccountSession(msg);
          return null;
        }

        if (res.ok) {
          const data = await res.json().catch(() => null);
          if (data?.profile) {
            const p: UserProfile = {
              id: data.profile.id,
              username: data.profile.username,
              displayName: data.profile.display_name || data.profile.username,
              avatarUrl: data.profile.avatar_url || null,
              role: data.profile.role || 'user',
              isPremium: Boolean(data.profile.is_premium),
              premiumTier: data.profile.premium_tier || null,
              settings: data.profile.settings || undefined,
              createdAt: data.profile.created_at,
            };
            setProfile(p);
            if (p.settings) {
              applyProfileSettings(p.settings);
            }
            return p;
          }
        }
      } catch {
        // Fallback cleanly to direct Supabase query below only on network failure
      }

      // Direct RLS fallback via centralized Supabase client ONLY if backend route is unreachable
      if (authUser?.id) {
        try {
          const client = await getSupabaseClient();
          if (client) {
            const { data: row, error } = await client
              .from('profiles')
              .select('id, username, display_name, avatar_url, role, is_premium, premium_tier, settings, created_at')
              .eq('id', authUser.id)
              .maybeSingle();

            if (!error && !row) {
              const createdMs = new Date(authUser.created_at || 0).getTime();
              const lastSignInMs = new Date((authUser as any).last_sign_in_at || 0).getTime();
              const isFreshAuthSession =
                (Number.isFinite(createdMs) && Date.now() - createdMs < 90 * 1000) ||
                (Number.isFinite(lastSignInMs) && Date.now() - lastSignInMs < 90 * 1000);
              if (!isFreshAuthSession) {
                await purgeDeletedAccountSession(
                  'Your account profile was removed. Please sign up again to continue.'
                );
                return null;
              }
            }

            if (row) {
              const p: UserProfile = {
                id: row.id,
                username: row.username,
                displayName: row.display_name || row.username,
                avatarUrl: row.avatar_url || null,
                role: (row.role as 'user' | 'moderator' | 'admin') || 'user',
                isPremium: Boolean((row as any).is_premium),
                premiumTier: (row as any).premium_tier || null,
                settings: (row.settings as UserProfileSettings) || undefined,
                createdAt: row.created_at,
              };
              setProfile(p);
              if (p.settings) {
                applyProfileSettings(p.settings);
              }
              return p;
            }
          }
        } catch {
          // Keep non-privileged derived UI only if DB unreachable right after login
        }

        const fallback = deriveFallbackProfile(authUser);
        setProfile(prev => (prev && prev.id === authUser.id ? prev : fallback));
        return fallback;
      }

      return null;
    },
    [applyProfileSettings, purgeDeletedAccountSession]
  );

  const applySessionState = useCallback(
    async (nextSession: Session | null) => {
      setSession(nextSession);
      const nextUser = nextSession?.user || null;
      setUser(nextUser);

      if (nextSession?.access_token && nextUser) {
        setAuthState('LOGGED_IN');
        setProfile(prev => (prev && prev.id === nextUser.id ? prev : deriveFallbackProfile(nextUser)));
        await fetchBackendProfile(nextSession.access_token, nextUser);
      } else {
        setAuthState('LOGGED_OUT');
        setProfile(null);
      }
    },
    [fetchBackendProfile]
  );

  // Real-time Supabase profile deletion + update sync (logs out immediately if row is deleted)
  useEffect(() => {
    if (authState !== 'LOGGED_IN' || !user?.id) return;

    let active = true;
    let realtimeChannel: any = null;
    let clientRef: any = null;

    const verifyActiveProfile = async () => {
      if (!active) return;
      try {
        const client = clientRef || (await getSupabaseClient());
        if (!client || !active) return;
        const { data } = await client.auth.getSession();
        if (!active) return;
        if (!data?.session?.access_token) {
          await purgeDeletedAccountSession();
          return;
        }
        await fetchBackendProfile(data.session.access_token, data.session.user);
      } catch {
        // Ignore transient offline errors during background sync
      }
    };

    getSupabaseClient().then(client => {
      if (!active || !client) return;
      clientRef = client;

      realtimeChannel = client
        .channel(`dm-profile-sync-${user.id}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'profiles',
            filter: `id=eq.${user.id}`,
          },
          async (payload: any) => {
            if (!active) return;
            if (payload.eventType === 'DELETE') {
              await purgeDeletedAccountSession(
                'Your account profile was removed. Please sign up again to create a new account.'
              );
            } else if (payload.eventType === 'UPDATE') {
              await verifyActiveProfile();
            }
          }
        )
        .subscribe();
    });

    const onFocus = () => {
      verifyActiveProfile();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        verifyActiveProfile();
      }
    };

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);
    const heartbeat = window.setInterval(verifyActiveProfile, 25000);

    return () => {
      active = false;
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.clearInterval(heartbeat);
      if (clientRef && realtimeChannel) {
        clientRef.removeChannel(realtimeChannel).catch(() => {});
      }
    };
  }, [authState, user?.id, fetchBackendProfile, purgeDeletedAccountSession]);

  useEffect(() => {
    let active = true;
    let subscription: { unsubscribe: () => void } | null = null;

    getSupabaseClient().then(async client => {
      if (!active) return;
      if (!client) {
        setIsConfigured(false);
        setAuthState('LOGGED_OUT');
        return;
      }

      setIsConfigured(true);

      const { data } = await client.auth.getSession();
      if (!active) return;

      await applySessionState(data?.session || null);

      const { data: listenerData } = client.auth.onAuthStateChange(async (event, nextSession) => {
        if (!active) return;

        if (event === 'PASSWORD_RECOVERY') {
          setAuthModalMode('reset');
          setIsAuthModalOpen(true);
        }

        await applySessionState(nextSession);
        if (!active) return;

        if (nextSession?.access_token && nextSession?.user) {
          if (event === 'SIGNED_IN') {
            setIsAuthModalOpen(false);
            setAuthBannerMessage(null);
            setAccountRemovedNotice(null);
            // Only invoke safe UI continuity helpers (opening reply/composer focus), revalidated inside handlers
            const action = pendingActionRef.current;
            pendingActionRef.current = null;
            if (action) {
              setTimeout(() => action(), 80);
            }
          }
        } else if (event === 'SIGNED_OUT') {
          pendingActionRef.current = null;
          setPendingIntent(null);
          savePendingIntentStorage(null);
          setIsProfileModalOpen(false);
        }
      });

      subscription = listenerData?.subscription || null;
    });

    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, [applySessionState]);

  const syncSessionFromClient = useCallback(async (): Promise<Session | null> => {
    const client = await getSupabaseClient();
    if (!client) return null;
    const { data } = await client.auth.getSession();
    const current = data?.session || null;
    await applySessionState(current);
    return current;
  }, [applySessionState]);

  const openAuthModal = useCallback(
    (
      mode: AuthModalMode = 'login',
      pendingActionOrIntent?: (() => void) | PendingAuthIntent,
      bannerMessage: string | null = null
    ) => {
      if (typeof pendingActionOrIntent === 'function') {
        pendingActionRef.current = pendingActionOrIntent;
      } else if (pendingActionOrIntent && typeof pendingActionOrIntent === 'object') {
        pendingActionRef.current = null;
        const intentObj: PendingAuthIntent = {
          ...pendingActionOrIntent,
          returnPath: pendingActionOrIntent.returnPath || window.location.pathname + window.location.search,
          createdAt: Date.now(),
        };
        setPendingIntent(intentObj);
        savePendingIntentStorage(intentObj);
      } else {
        pendingActionRef.current = null;
      }
      saveOAuthReturnPath();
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

  const clearPendingIntent = useCallback(() => {
    setPendingIntent(null);
    savePendingIntentStorage(null);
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
      setAuthState('LOGGED_OUT');
      return null;
    }
    return data.session.access_token;
  }, []);

  const refreshProfile = useCallback(async () => {
    const client = await getSupabaseClient();
    if (!client) return null;
    const { data } = await client.auth.getSession();
    if (!data?.session?.access_token || !data?.session?.user) {
      setAuthState('LOGGED_OUT');
      setUser(null);
      setSession(null);
      setProfile(null);
      return null;
    }
    setSession(data.session);
    setUser(data.session.user);
    setAuthState('LOGGED_IN');
    return fetchBackendProfile(data.session.access_token, data.session.user);
  }, [fetchBackendProfile]);

  const updateProfile = useCallback(
    async (updates: {
      username?: string;
      displayName?: string | null;
      avatarUrl?: string | null;
      settings?: Partial<UserProfileSettings>;
    }) => {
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
      if (res.status === 401 && data?.code === 'PROFILE_DELETED') {
        await purgeDeletedAccountSession(
          'Your account profile was removed. Please sign up again to continue.'
        );
        return { success: false, error: 'Your account profile was removed.' };
      }
      if (!res.ok || !data.success) {
        return { success: false, error: data.error || 'Could not update profile.' };
      }

      if (data.profile) {
        const nextSettings = data.profile.settings || updates.settings;
        setProfile({
          id: data.profile.id,
          username: data.profile.username,
          displayName: data.profile.display_name || data.profile.username,
          avatarUrl: data.profile.avatar_url || null,
          role: data.profile.role || 'user',
          isPremium: Boolean(data.profile.is_premium),
          premiumTier: data.profile.premium_tier || null,
          settings: nextSettings,
          createdAt: data.profile.created_at,
        });
        if (nextSettings) {
          applyProfileSettings(nextSettings);
        }
      }
      return { success: true };
    },
    [getAccessToken, openAuthModal, applyProfileSettings, purgeDeletedAccountSession]
  );

  const signOut = useCallback(async () => {
    const client = await getSupabaseClient();
    if (client) {
      await client.auth.signOut().catch(() => {});
    }
    await purgeDeletedAccountSession();
  }, [purgeDeletedAccountSession]);

  const isLoading = authState === 'INITIALIZING';
  const isPremium = authState === 'LOGGED_IN' && Boolean(profile?.isPremium);
  const isAdmin = authState === 'LOGGED_IN' && profile?.role === 'admin';
  const isStaff = authState === 'LOGGED_IN' && (profile?.role === 'admin' || profile?.role === 'moderator');
  // Block ads while session is restoring AND permanently for verified VIP/Admin accounts
  const isAdFree = isLoading || isPremium || isStaff;

  return (
    <AuthContext.Provider
      value={{
        authState,
        user,
        session,
        profile,
        isPremium,
        isAdmin,
        isAdFree,
        isLoading,
        isConfigured,
        isAuthModalOpen,
        authModalMode,
        authBannerMessage,
        accountRemovedNotice,
        dismissAccountRemovedNotice,
        pendingIntent,
        isProfileModalOpen,
        openAuthModal,
        closeAuthModal,
        setAuthModalMode,
        clearPendingIntent,
        openProfileModal,
        closeProfileModal,
        refreshProfile,
        syncSessionFromClient,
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
