import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { AnimeTitle } from '../types/anime';

export type TitleLanguage = 'en' | 'jp';
export type AvatarFrameId = 'none' | 'royal_gold' | 'crimson_oni' | 'celestial_aura' | 'obsidian_crown';

const VALID_FRAME_SET = new Set<AvatarFrameId>([
  'none',
  'royal_gold',
  'crimson_oni',
  'celestial_aura',
  'obsidian_crown',
]);

export interface UserProfileSettings {
  autoNext: boolean;
  autoPlay: boolean;
  autoSkipIntro: boolean;
  enableDub: boolean;
  playOriginalAudio: boolean;
  titleLanguage: TitleLanguage;
  showCommentsAtHome: boolean;
  publicWatchlist: boolean;
  publicActivities: boolean;
  publicFriendsList: boolean;
  publicFrames: boolean;
  avatarFrame: AvatarFrameId;
}

export const DEFAULT_USER_SETTINGS: UserProfileSettings = {
  autoNext: true,
  autoPlay: true,
  autoSkipIntro: true,
  enableDub: true,
  playOriginalAudio: true,
  titleLanguage: 'en',
  showCommentsAtHome: false,
  publicWatchlist: true,
  publicActivities: true,
  publicFriendsList: true,
  publicFrames: true,
  avatarFrame: 'none',
};

export function sanitizeUserSettings(raw: any): UserProfileSettings {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    autoNext: typeof src.autoNext === 'boolean' ? src.autoNext : DEFAULT_USER_SETTINGS.autoNext,
    autoPlay: typeof src.autoPlay === 'boolean' ? src.autoPlay : DEFAULT_USER_SETTINGS.autoPlay,
    autoSkipIntro: typeof src.autoSkipIntro === 'boolean' ? src.autoSkipIntro : DEFAULT_USER_SETTINGS.autoSkipIntro,
    enableDub: typeof src.enableDub === 'boolean' ? src.enableDub : DEFAULT_USER_SETTINGS.enableDub,
    playOriginalAudio:
      typeof src.playOriginalAudio === 'boolean'
        ? src.playOriginalAudio
        : DEFAULT_USER_SETTINGS.playOriginalAudio,
    titleLanguage: src.titleLanguage === 'jp' ? 'jp' : src.titleLanguage === 'en' ? 'en' : DEFAULT_USER_SETTINGS.titleLanguage,
    showCommentsAtHome:
      typeof src.showCommentsAtHome === 'boolean'
        ? src.showCommentsAtHome
        : DEFAULT_USER_SETTINGS.showCommentsAtHome,
    publicWatchlist:
      typeof src.publicWatchlist === 'boolean' ? src.publicWatchlist : DEFAULT_USER_SETTINGS.publicWatchlist,
    publicActivities:
      typeof src.publicActivities === 'boolean' ? src.publicActivities : DEFAULT_USER_SETTINGS.publicActivities,
    publicFriendsList:
      typeof src.publicFriendsList === 'boolean' ? src.publicFriendsList : DEFAULT_USER_SETTINGS.publicFriendsList,
    publicFrames:
      typeof src.publicFrames === 'boolean' ? src.publicFrames : DEFAULT_USER_SETTINGS.publicFrames,
    avatarFrame:
      typeof src.avatarFrame === 'string' && VALID_FRAME_SET.has(src.avatarFrame as AvatarFrameId)
        ? (src.avatarFrame as AvatarFrameId)
        : DEFAULT_USER_SETTINGS.avatarFrame,
  };
}

interface PreferencesContextType {
  settings: UserProfileSettings;
  titleLanguage: TitleLanguage;
  setTitleLanguage: (lang: TitleLanguage) => void;
  toggleTitleLanguage: () => void;
  updateSettings: (partial: Partial<UserProfileSettings>) => void;
  applyProfileSettings: (remoteSettings?: Partial<UserProfileSettings> | null) => void;
  getDisplayTitle: (title?: Partial<AnimeTitle> | string | null, fallback?: string) => string;
}

const SETTINGS_STORAGE_KEY = 'devilmotion_user_settings_v1';
const TITLE_LANG_STORAGE_KEY = 'devilmotion_title_lang';

const PreferencesContext = createContext<PreferencesContextType>({
  settings: DEFAULT_USER_SETTINGS,
  titleLanguage: 'en',
  setTitleLanguage: () => {},
  toggleTitleLanguage: () => {},
  updateSettings: () => {},
  applyProfileSettings: () => {},
  getDisplayTitle: () => 'Unknown Title',
});

export const PreferencesProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<UserProfileSettings>(() => {
    try {
      const savedAll = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (savedAll) {
        return sanitizeUserSettings(JSON.parse(savedAll));
      }
      const savedLang = localStorage.getItem(TITLE_LANG_STORAGE_KEY);
      if (savedLang === 'jp' || savedLang === 'en') {
        return { ...DEFAULT_USER_SETTINGS, titleLanguage: savedLang };
      }
    } catch {}
    return DEFAULT_USER_SETTINGS;
  });

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
      localStorage.setItem(TITLE_LANG_STORAGE_KEY, settings.titleLanguage);
    } catch {}
  }, [settings]);

  const setTitleLanguage = useCallback((lang: TitleLanguage) => {
    setSettings(prev => (prev.titleLanguage === lang ? prev : { ...prev, titleLanguage: lang }));
  }, []);

  const toggleTitleLanguage = useCallback(() => {
    setSettings(prev => ({
      ...prev,
      titleLanguage: prev.titleLanguage === 'en' ? 'jp' : 'en',
    }));
  }, []);

  const updateSettings = useCallback((partial: Partial<UserProfileSettings>) => {
    setSettings(prev => sanitizeUserSettings({ ...prev, ...partial }));
  }, []);

  const applyProfileSettings = useCallback((remoteSettings?: Partial<UserProfileSettings> | null) => {
    if (!remoteSettings || typeof remoteSettings !== 'object' || Object.keys(remoteSettings).length === 0) {
      return;
    }
    setSettings(prev => sanitizeUserSettings({ ...prev, ...remoteSettings }));
  }, []);

  const getDisplayTitle = useCallback(
    (title?: Partial<AnimeTitle> | string | null, fallback = 'Unknown Title'): string => {
      if (!title) return fallback;
      if (typeof title === 'string') return title || fallback;
      if (settings.titleLanguage === 'jp') {
        return title.romaji || title.english || title.native || fallback;
      }
      return title.english || title.romaji || title.native || fallback;
    },
    [settings.titleLanguage]
  );

  const value = useMemo(
    () => ({
      settings,
      titleLanguage: settings.titleLanguage,
      setTitleLanguage,
      toggleTitleLanguage,
      updateSettings,
      applyProfileSettings,
      getDisplayTitle,
    }),
    [settings, setTitleLanguage, toggleTitleLanguage, updateSettings, applyProfileSettings, getDisplayTitle]
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
};

export const usePreferences = () => useContext(PreferencesContext);
