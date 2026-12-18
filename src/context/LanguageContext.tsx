import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  COUNTRY_REGIONS,
  CountryRegionOption,
  getTranslation,
  LANGUAGE_OPTIONS,
  LanguageCode,
  LanguageOption,
  resolveCountryByInput,
  resolveLanguageCodeFromInput,
  TranslationStrings,
} from '../constants/i18n';
import { useAuth } from './AuthContext';
import {
  getStoredLocalePreference,
  getStoredVoicePreference,
  setStoredLocalePreference,
  setStoredVoicePreference,
  StoredVoicePreference,
} from '../services/secureStorage';
import {
  updatePersonalizations,
  updateUserProfile,
} from '../services/userWorkspaceApi';
import { DEFAULT_VOICE_PREFERENCE } from '../utils/voiceSettings';

interface LanguageContextValue {
  country: CountryRegionOption;
  language: LanguageOption;
  languageCode: LanguageCode;
  regionalLanguages: LanguageOption[];
  allLanguages: LanguageOption[];
  voicePref: StoredVoicePreference;
  setVoicePref: (
    next:
      | Partial<StoredVoicePreference>
      | ((prev: StoredVoicePreference) => StoredVoicePreference)
  ) => Promise<void>;
  setCountryByCode: (countryCode: string) => Promise<void>;
  setLanguageByCode: (langCode: LanguageCode) => Promise<void>;
  t: (key: keyof TranslationStrings) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

const DEFAULT_COUNTRY = COUNTRY_REGIONS[0]; // India

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, updateLocalUser } = useAuth();
  const [countryCode, setCountryCodeState] = useState<string>(DEFAULT_COUNTRY.code);
  const [languageCode, setLanguageCodeState] = useState<LanguageCode>('en');
  const [voicePref, setVoicePrefState] = useState<StoredVoicePreference>(
    DEFAULT_VOICE_PREFERENCE
  );
  const [hydratedLocal, setHydratedLocal] = useState(false);
  const hasExplicitLocalPrefRef = React.useRef(false);

  // Load local persisted country, language & voice settings on startup
  useEffect(() => {
    (async () => {
      try {
        const [stored, storedVoice] = await Promise.all([
          getStoredLocalePreference(),
          getStoredVoicePreference(),
        ]);
        if (storedVoice) {
          setVoicePrefState(storedVoice);
        }
        if (stored) {
          hasExplicitLocalPrefRef.current = true;
          const matchedCountry = resolveCountryByInput(stored.countryCode);
          if (matchedCountry) {
            setCountryCodeState(matchedCountry.code);
          }
          const matchedLang = resolveLanguageCodeFromInput(stored.languageCode);
          if (matchedLang) {
            setLanguageCodeState(matchedLang);
          }
        }
      } finally {
        setHydratedLocal(true);
      }
    })();
  }, []);

  // Only seed from remote personalizations if no explicit local preference exists yet
  useEffect(() => {
    if (!hydratedLocal || hasExplicitLocalPrefRef.current || !isAuthenticated || !user?.personalizations) {
      return;
    }
    const p = user.personalizations as {
      countryCode?: string;
      region?: string;
      languageCode?: string;
      language?: string;
      general?: { region?: string; language?: string };
    };
    const remoteCountry =
      resolveCountryByInput(p.countryCode) ||
      resolveCountryByInput(p.region) ||
      resolveCountryByInput(p.general?.region);
    const remoteLang =
      resolveLanguageCodeFromInput(p.languageCode) ||
      resolveLanguageCodeFromInput(p.language) ||
      resolveLanguageCodeFromInput(p.general?.language);

    if (remoteCountry || remoteLang) {
      hasExplicitLocalPrefRef.current = true;
      let cancelled = false;
      void setStoredLocalePreference({
        countryCode: remoteCountry?.code || countryCode,
        languageCode: remoteLang || languageCode,
      }).then(() => {
        if (cancelled) return;
        if (remoteCountry) setCountryCodeState(remoteCountry.code);
        if (remoteLang) setLanguageCodeState(remoteLang);
      });
      return () => {
        cancelled = true;
      };
    }
  }, [
    hydratedLocal,
    isAuthenticated,
    user?.personalizations,
  ]);

  const country = useMemo<CountryRegionOption>(
    () => COUNTRY_REGIONS.find((c) => c.code === countryCode) || DEFAULT_COUNTRY,
    [countryCode]
  );

  const language = useMemo<LanguageOption>(
    () => LANGUAGE_OPTIONS[languageCode] || LANGUAGE_OPTIONS.en,
    [languageCode]
  );

  const regionalLanguages = useMemo<LanguageOption[]>(
    () => country.languages.map((code) => LANGUAGE_OPTIONS[code]).filter(Boolean),
    [country]
  );

  const allLanguages = useMemo<LanguageOption[]>(
    () => Object.values(LANGUAGE_OPTIONS),
    []
  );

  const persistSelection = useCallback(
    async (nextCountry: CountryRegionOption, nextLang: LanguageOption) => {
      hasExplicitLocalPrefRef.current = true;
      await setStoredLocalePreference({
        countryCode: nextCountry.code,
        languageCode: nextLang.code,
      });

      const nextPersonalizations = {
        ...(user?.personalizations || {}),
        region: nextCountry.name,
        countryCode: nextCountry.code,
        language: nextLang.name,
        languageCode: nextLang.code,
      };
      updateLocalUser({ personalizations: nextPersonalizations });

      if (isAuthenticated) {
        try {
          await Promise.allSettled([
            updatePersonalizations({
              region: nextCountry.name,
              countryCode: nextCountry.code,
              language: nextLang.name,
              languageCode: nextLang.code,
            }),
            updateUserProfile({
              // Backend stores profile.settings.country via /user/profile
              ...( {
                settings: {
                  country: `${nextCountry.name} (${nextLang.name})`,
                },
              } as Record<string, unknown>),
            }),
          ]);
        } catch {
          // Non-blocking sync
        }
      }
    },
    [isAuthenticated, updateLocalUser, user?.personalizations]
  );

  const setVoicePref = useCallback(
    async (
      next:
        | Partial<StoredVoicePreference>
        | ((prev: StoredVoicePreference) => StoredVoicePreference)
    ) => {
      let resolved: StoredVoicePreference = DEFAULT_VOICE_PREFERENCE;
      setVoicePrefState((prev) => {
        resolved =
          typeof next === 'function' ? next(prev) : { ...prev, ...next };
        return resolved;
      });
      await setStoredVoicePreference(resolved);
    },
    []
  );

  const setCountryByCode = useCallback(
    async (nextCode: string) => {
      const targetCountry = resolveCountryByInput(nextCode) || DEFAULT_COUNTRY;
      // Switch to the country's primary/default language so changing country updates app language automatically
      const nextLangCode = targetCountry.defaultLanguage;
      const nextLang = LANGUAGE_OPTIONS[nextLangCode] || LANGUAGE_OPTIONS.en;

      setCountryCodeState(targetCountry.code);
      if (nextLang.code !== languageCode && voicePref.voiceId) {
        void setVoicePref({ voiceId: '', voiceName: '' });
      }
      setLanguageCodeState(nextLang.code);
      await persistSelection(targetCountry, nextLang);
    },
    [languageCode, persistSelection, setVoicePref, voicePref.voiceId]
  );

  const setLanguageByCode = useCallback(
    async (nextLangCode: LanguageCode) => {
      const nextLang = LANGUAGE_OPTIONS[nextLangCode] || LANGUAGE_OPTIONS.en;
      if (nextLang.code !== languageCode && voicePref.voiceId) {
        void setVoicePref({ voiceId: '', voiceName: '' });
      }
      setLanguageCodeState(nextLang.code);
      await persistSelection(country, nextLang);
    },
    [country, languageCode, persistSelection, setVoicePref, voicePref.voiceId]
  );

  const t = useCallback(
    (key: keyof TranslationStrings) => getTranslation(languageCode, key),
    [languageCode]
  );

  return (
    <LanguageContext.Provider
      value={{
        country,
        language,
        languageCode,
        regionalLanguages,
        allLanguages,
        voicePref,
        setVoicePref,
        setCountryByCode,
        setLanguageByCode,
        t,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used inside LanguageProvider');
  }
  return ctx;
}

