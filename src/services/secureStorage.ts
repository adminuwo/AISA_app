import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

const TOKEN_KEY = 'aimall_jwt_token';
const USER_KEY = 'aimall_auth_user';
const DEVICE_FINGERPRINT_KEY = 'aimall_device_fingerprint';
const THEME_KEY = 'aimall_app_theme';
const COOKIE_CONSENT_KEY = 'aimall_cookie_consent';
const DEVICE_FOLDER_ACCESS_KEY = 'aimall_device_folder_access';
const SEEN_NOTIFICATIONS_KEY = 'aimall_seen_notification_ids';
const PUSH_TOKEN_KEY = 'aimall_expo_push_token';
const REMEMBERED_EMAIL_KEY = 'aimall_remembered_email';
const LOCALE_PREF_KEY = 'aimall_locale_preference';
const VOICE_PREF_KEY = 'aimall_voice_preference';
const PENDING_SHARE_ID_KEY = 'aimall_pending_share_id';
const INSTALL_REFERRER_REPORTED_KEY = 'aisa_install_referrer_reported_v1';
const CACHED_REFERRAL_SLUG_KEY = 'aisa_cached_referral_slug';
const DEVICE_INSTALL_UUID_KEY = 'aisa_device_install_uuid';

export interface StoredLocalePreference {
  countryCode: string;
  languageCode: string;
}

export interface StoredVoicePreference {
  presetId: string;
  voiceId: string;
  voiceName: string;
  rate: number;
  pitch: number;
}

export type CookieConsentChoice = 'all' | 'essential';

const memoryStore = new Map<string, string>();
let cachedFingerprint: string | null = null;

const hasSecureStore = Boolean(requireOptionalNativeModule('ExpoSecureStore'));

function getSecureStoreModule() {
  if (!hasSecureStore) return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('expo-secure-store') as typeof import('expo-secure-store');
}

async function getItem(key: string): Promise<string | null> {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return memoryStore.get(key) ?? null;
    }
  }

  const secureStore = getSecureStoreModule();
  if (secureStore) {
    try {
      return await secureStore.getItemAsync(key);
    } catch {
      return memoryStore.get(key) ?? null;
    }
  }

  return memoryStore.get(key) ?? null;
}

async function setItem(key: string, value: string): Promise<void> {
  memoryStore.set(key, value);

  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Ignore storage quota errors
    }
    return;
  }

  const secureStore = getSecureStoreModule();
  if (secureStore) {
    try {
      await secureStore.setItemAsync(key, value);
    } catch {
      // Fallback already persisted in memoryStore
    }
  }
}

async function deleteItem(key: string): Promise<void> {
  memoryStore.delete(key);

  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Ignore
    }
    return;
  }

  const secureStore = getSecureStoreModule();
  if (secureStore) {
    try {
      await secureStore.deleteItemAsync(key);
    } catch {
      // Ignore
    }
  }
}

export async function getStoredAuthToken(): Promise<string | null> {
  return getItem(TOKEN_KEY);
}

export async function setStoredAuthToken(token: string): Promise<void> {
  await setItem(TOKEN_KEY, token);
}

export async function clearStoredAuthToken(): Promise<void> {
  await deleteItem(TOKEN_KEY);
}

export async function getStoredUser<T>(): Promise<T | null> {
  const raw = await getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function setStoredUser<T>(user: T | null): Promise<void> {
  if (!user) {
    await deleteItem(USER_KEY);
    return;
  }
  await setItem(USER_KEY, JSON.stringify(user));
}

export async function getStoredTheme(): Promise<string | null> {
  return getItem(THEME_KEY);
}

export async function setStoredTheme(theme: string): Promise<void> {
  await setItem(THEME_KEY, theme);
}

export async function getStoredCookieConsent(): Promise<CookieConsentChoice | null> {
  const raw = await getItem(COOKIE_CONSENT_KEY);
  if (raw === 'all' || raw === 'essential') {
    return raw;
  }
  return null;
}

export async function setStoredCookieConsent(choice: CookieConsentChoice): Promise<void> {
  await setItem(COOKIE_CONSENT_KEY, choice);
}

export async function getStoredDeviceFolderAccess(): Promise<boolean> {
  const raw = await getItem(DEVICE_FOLDER_ACCESS_KEY);
  return raw === 'granted';
}

export async function setStoredDeviceFolderAccess(granted: boolean): Promise<void> {
  if (granted) {
    await setItem(DEVICE_FOLDER_ACCESS_KEY, 'granted');
  } else {
    await deleteItem(DEVICE_FOLDER_ACCESS_KEY);
  }
}

export async function getStoredSeenNotificationIds(): Promise<string[]> {
  const raw = await getItem(SEEN_NOTIFICATIONS_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

export async function setStoredSeenNotificationIds(ids: string[]): Promise<void> {
  const trimmed = ids.slice(-100);
  await setItem(SEEN_NOTIFICATIONS_KEY, JSON.stringify(trimmed));
}

export async function getStoredPushToken(): Promise<string | null> {
  return getItem(PUSH_TOKEN_KEY);
}

export async function setStoredPushToken(token: string | null): Promise<void> {
  if (!token) {
    await deleteItem(PUSH_TOKEN_KEY);
    return;
  }
  await setItem(PUSH_TOKEN_KEY, token);
}

export async function getStoredRememberedEmail(): Promise<string | null> {
  return getItem(REMEMBERED_EMAIL_KEY);
}

export async function setStoredRememberedEmail(email: string | null): Promise<void> {
  const cleaned = email?.trim().toLowerCase();
  if (!cleaned) {
    await deleteItem(REMEMBERED_EMAIL_KEY);
    return;
  }
  await setItem(REMEMBERED_EMAIL_KEY, cleaned);
}

export async function getStoredLocalePreference(): Promise<StoredLocalePreference | null> {
  const raw = await getItem(LOCALE_PREF_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredLocalePreference>;
    if (typeof parsed.countryCode === 'string' && typeof parsed.languageCode === 'string') {
      return {
        countryCode: parsed.countryCode,
        languageCode: parsed.languageCode,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function setStoredLocalePreference(
  pref: StoredLocalePreference
): Promise<void> {
  await setItem(LOCALE_PREF_KEY, JSON.stringify(pref));
}

export async function getStoredVoicePreference(): Promise<StoredVoicePreference | null> {
  const raw = await getItem(VOICE_PREF_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredVoicePreference>;
    const rate =
      typeof parsed.rate === 'number' && Number.isFinite(parsed.rate)
        ? Math.min(2.0, Math.max(0.5, parsed.rate))
        : 1.0;
    const pitch =
      typeof parsed.pitch === 'number' && Number.isFinite(parsed.pitch)
        ? Math.min(2.0, Math.max(0.5, parsed.pitch))
        : 1.0;
    return {
      presetId: typeof parsed.presetId === 'string' && parsed.presetId ? parsed.presetId : 'natural',
      voiceId: typeof parsed.voiceId === 'string' ? parsed.voiceId : '',
      voiceName: typeof parsed.voiceName === 'string' ? parsed.voiceName : '',
      rate,
      pitch,
    };
  } catch {
    return null;
  }
}

export async function setStoredVoicePreference(
  pref: StoredVoicePreference
): Promise<void> {
  await setItem(VOICE_PREF_KEY, JSON.stringify(pref));
}

export async function getStoredPendingShareId(): Promise<string | null> {
  const raw = await getItem(PENDING_SHARE_ID_KEY);
  return raw?.trim() || null;
}

export async function setStoredPendingShareId(shareId: string | null): Promise<void> {
  const cleaned = shareId?.trim();
  if (!cleaned) {
    await deleteItem(PENDING_SHARE_ID_KEY);
    return;
  }
  await setItem(PENDING_SHARE_ID_KEY, cleaned);
}

function generateRandomId(): string {
  const randA = Math.random().toString(36).slice(2, 10);
  const randB = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `aimall-${Platform.OS}-${ts}-${randA}${randB}`;
}

/**
 * Returns a persistent unique device fingerprint generated once per install
 * and stored in SecureStore (iOS Keychain / Android EncryptedSharedPreferences)
 * or localStorage on web.
 */
export async function getOrCreateDeviceFingerprint(): Promise<string> {
  if (cachedFingerprint) {
    return cachedFingerprint;
  }
  const existing = await getItem(DEVICE_FINGERPRINT_KEY);
  if (existing) {
    cachedFingerprint = existing;
    return existing;
  }
  const created = generateRandomId();
  cachedFingerprint = created;
  await setItem(DEVICE_FINGERPRINT_KEY, created);
  return created;
}

export async function getInstallReferrerReported(): Promise<boolean> {
  return (await getItem(INSTALL_REFERRER_REPORTED_KEY)) === 'true';
}

export async function setInstallReferrerReported(): Promise<void> {
  await setItem(INSTALL_REFERRER_REPORTED_KEY, 'true');
}

export async function getCachedReferralSlug(): Promise<string | null> {
  const raw = await getItem(CACHED_REFERRAL_SLUG_KEY);
  return raw?.trim() || null;
}

export async function setCachedReferralSlug(slug: string | null): Promise<void> {
  const cleaned = slug?.trim();
  if (!cleaned) {
    await deleteItem(CACHED_REFERRAL_SLUG_KEY);
    return;
  }
  await setItem(CACHED_REFERRAL_SLUG_KEY, cleaned);
}

export async function getStoredDeviceInstallUuid(): Promise<string | null> {
  const raw = await getItem(DEVICE_INSTALL_UUID_KEY);
  return raw?.trim() || null;
}

export async function setStoredDeviceInstallUuid(uuid: string): Promise<void> {
  if (!uuid.trim()) return;
  await setItem(DEVICE_INSTALL_UUID_KEY, uuid.trim());
}

