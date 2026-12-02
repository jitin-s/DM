import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { AnimeTitle } from '../types/anime';

export type TitleLanguage = 'en' | 'jp';

interface PreferencesContextType {
  titleLanguage: TitleLanguage;
  setTitleLanguage: (lang: TitleLanguage) => void;
  toggleTitleLanguage: () => void;
  getDisplayTitle: (title?: Partial<AnimeTitle> | string | null, fallback?: string) => string;
}

const PreferencesContext = createContext<PreferencesContextType>({
  titleLanguage: 'en',
  setTitleLanguage: () => {},
  toggleTitleLanguage: () => {},
  getDisplayTitle: () => 'Unknown Title',
});

const TITLE_LANG_STORAGE_KEY = 'devilmotion_title_lang';

export const PreferencesProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [titleLanguage, setTitleLanguageState] = useState<TitleLanguage>(() => {
    try {
      const saved = localStorage.getItem(TITLE_LANG_STORAGE_KEY);
      if (saved === 'jp' || saved === 'en') return saved;
    } catch {}
    return 'en';
  });

  useEffect(() => {
    try {
      localStorage.setItem(TITLE_LANG_STORAGE_KEY, titleLanguage);
    } catch {}
  }, [titleLanguage]);

  const setTitleLanguage = useCallback((lang: TitleLanguage) => {
    setTitleLanguageState(lang);
  }, []);

  const toggleTitleLanguage = useCallback(() => {
    setTitleLanguageState(prev => (prev === 'en' ? 'jp' : 'en'));
  }, []);

  const getDisplayTitle = useCallback(
    (title?: Partial<AnimeTitle> | string | null, fallback = 'Unknown Title'): string => {
      if (!title) return fallback;
      if (typeof title === 'string') return title || fallback;
      if (titleLanguage === 'jp') {
        return title.romaji || title.english || title.native || fallback;
      }
      return title.english || title.romaji || title.native || fallback;
    },
    [titleLanguage]
  );

  const value = useMemo(
    () => ({
      titleLanguage,
      setTitleLanguage,
      toggleTitleLanguage,
      getDisplayTitle,
    }),
    [titleLanguage, setTitleLanguage, toggleTitleLanguage, getDisplayTitle]
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
};

export const usePreferences = () => useContext(PreferencesContext);
