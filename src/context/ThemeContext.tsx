import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { getStoredTheme, setStoredTheme } from '../services/secureStorage';
import { useAuth } from './AuthContext';

export type AppThemeName = 'Light' | 'Dark';

export interface ThemePalette {
  name: AppThemeName;
  isDark: boolean;
  bgTop: string;
  bgMid: string;
  bgBottom: string;
  cardBg: string;
  cardBorder: string;
  surfaceBg: string;
  primary: string;
  primaryText: string;
  pillBg: string;
  textDark: string;
  textMuted: string;
  textSubtle: string;
  borderLight: string;
  drawerColors: [string, string, string];
  modalGradient: [string, string, string];
  inputBg: string;
  suggestionBg: string;
  suggestionBorder: string;
  backBtnBg: string;
}

const PALETTES: Record<AppThemeName, ThemePalette> = {
  Light: {
    name: 'Light',
    isDark: false,
    bgTop: '#FFFFFF',
    bgMid: '#F8FAFC',
    bgBottom: '#F1F5F9',
    cardBg: '#FFFFFF',
    cardBorder: '#E2E8F0',
    surfaceBg: '#F8FAFC',
    primary: '#4F46E5',
    primaryText: '#4338CA',
    pillBg: '#EEF2FF',
    textDark: '#0F172A',
    textMuted: '#475569',
    textSubtle: '#94A3B8',
    borderLight: '#E2E8F0',
    drawerColors: ['#FFFFFF', '#F8FAFC', '#F1F5F9'],
    modalGradient: ['#FFFFFF', '#F8FAFC', '#F1F5F9'],
    inputBg: '#FFFFFF',
    suggestionBg: '#FFFFFF',
    suggestionBorder: '#CBD5E1',
    backBtnBg: '#F1F5F9',
  },
  Dark: {
    name: 'Dark',
    isDark: true,
    bgTop: '#0B0D14',
    bgMid: '#121524',
    bgBottom: '#181C2E',
    cardBg: '#1E2235',
    cardBorder: 'rgba(167, 139, 250, 0.22)',
    surfaceBg: '#15192B',
    primary: '#7C3AED',
    primaryText: '#C4B5FD',
    pillBg: 'rgba(124, 58, 237, 0.24)',
    textDark: '#F8FAFC',
    textMuted: '#CBD5E1',
    textSubtle: '#94A3B8',
    borderLight: 'rgba(148, 163, 184, 0.2)',
    drawerColors: ['#0F1322', '#14192C', '#181E35'],
    modalGradient: ['#1B1F32', '#171A2B', '#141726'],
    inputBg: '#1E2235',
    suggestionBg: 'rgba(30, 34, 53, 0.9)',
    suggestionBorder: 'rgba(167, 139, 250, 0.35)',
    backBtnBg: 'rgba(255, 255, 255, 0.1)',
  },
};

interface ThemeContextValue {
  themeName: AppThemeName;
  isDark: boolean;
  colors: ThemePalette;
  setThemeName: (next: AppThemeName) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [themeName, setThemeState] = useState<AppThemeName>('Light');

  useEffect(() => {
    let mounted = true;
    (async () => {
      const savedLocal = await getStoredTheme();
      if (!mounted) return;
      if (savedLocal === 'Dark') {
        setThemeState('Dark');
      } else if (savedLocal === 'Light' || savedLocal === 'Lavender') {
        setThemeState('Light');
        if (savedLocal === 'Lavender') {
          void setStoredTheme('Light');
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const saved = user?.personalizations?.theme;
    if (saved !== 'Dark' && saved !== 'Light' && saved !== 'Lavender') return;
    const nextTheme: AppThemeName = saved === 'Dark' ? 'Dark' : 'Light';
    let cancelled = false;
    void setStoredTheme(nextTheme).then(() => {
      if (!cancelled) setThemeState(nextTheme);
    });
    return () => {
      cancelled = true;
    };
  }, [user?.personalizations?.theme]);

  const setThemeName = useCallback((next: AppThemeName) => {
    setThemeState(next);
    void setStoredTheme(next);
  }, []);

  return (
    <ThemeContext.Provider
      value={{
        themeName,
        isDark: PALETTES[themeName].isDark,
        colors: PALETTES[themeName],
        setThemeName,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    return {
      themeName: 'Light' as AppThemeName,
      isDark: false,
      colors: PALETTES.Light,
      setThemeName: () => {},
    };
  }
  return ctx;
}

