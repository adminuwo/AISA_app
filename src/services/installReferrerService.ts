import axios from 'axios';
import Constants from 'expo-constants';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { NativeModules, Platform } from 'react-native';
import { addTelemetryBreadcrumb, logTelemetryEvent } from './firebaseTelemetry';
import {
  getCachedReferralSlug,
  getInstallReferrerReported,
  getStoredDeviceInstallUuid,
  setCachedReferralSlug,
  setInstallReferrerReported,
  setStoredDeviceInstallUuid,
} from './secureStorage';

const TELEMETRY_URL = 'https://admin.uwo24.com/api/marketing/telemetry/install';

export interface InstallReferrerResult {
  reported: boolean;
  slug?: string | null;
  rawReferrer?: string;
}

function getExpoApplicationModule(): typeof import('expo-application') | null {
  if (Platform.OS === 'web' || !requireOptionalNativeModule('ExpoApplication')) {
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-application') as typeof import('expo-application');
  } catch {
    return null;
  }
}

function getExpoDeviceModule(): typeof import('expo-device') | null {
  if (Platform.OS === 'web' || !requireOptionalNativeModule('ExpoDevice')) {
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-device') as typeof import('expo-device');
  } catch {
    return null;
  }
}

/**
 * Resolves a persistent device UUID across app reinstalls (Android ID or iOS Keychain + IDFV).
 */
async function getPersistentDeviceId(): Promise<string> {
  const existing = await getStoredDeviceInstallUuid();
  if (existing) return existing;

  const applicationMod = getExpoApplicationModule();

  if (Platform.OS === 'android' && applicationMod) {
    try {
      const androidId = applicationMod.getAndroidId();
      if (typeof androidId === 'string' && androidId.trim().length > 0) {
        const formatted = `android_${androidId.trim()}`;
        await setStoredDeviceInstallUuid(formatted);
        return formatted;
      }
    } catch {
      // Fallback below
    }
  }

  if (Platform.OS === 'ios') {
    let idfv: string | null = null;
    if (applicationMod && typeof applicationMod.getIosIdForVendorAsync === 'function') {
      try {
        idfv = await applicationMod.getIosIdForVendorAsync();
      } catch {
        idfv = null;
      }
    }
    const created = idfv
      ? `idfv_${idfv}`
      : `aisa_ios_${Math.random().toString(36).substring(2, 15)}_${Date.now()}`;
    await setStoredDeviceInstallUuid(created);
    return created;
  }

  const fallback = `aisa_dev_${Math.random().toString(36).substring(2, 15)}_${Date.now()}`;
  await setStoredDeviceInstallUuid(fallback);
  return fallback;
}

function getHardwareDeviceFingerprint(deviceId: string): string {
  try {
    const device = getExpoDeviceModule();
    const brand = (device?.brand || '').replace(/[\s/]+/g, '_');
    const model = (device?.modelName || 'device').replace(/[\s/]+/g, '_');
    const osVersion = (device?.osVersion || Platform.OS).replace(/[\s/]+/g, '_');
    const osBuild = (device?.osBuildId || device?.osInternalBuildId || '').replace(/[\s/]+/g, '_');
    const totalMem = device?.totalMemory
      ? `${Math.round(device.totalMemory / (1024 * 1024 * 1024))}gb`
      : '';

    return `fp_${Platform.OS}_${brand}_${model}_${osVersion}_${osBuild}_${totalMem}`
      .replace(/_+/g, '_')
      .replace(/_$/, '');
  } catch {
    return `fp_${Platform.OS}_${deviceId}`;
  }
}

/**
 * Initializes install referral attribution once per install against UWO24 Central Marketing Telemetry.
 * - Android: reads official Google Play Install Referrer (`slug` / `ref_id` / `ref`).
 * - iOS: sends first-launch fingerprint ping for probabilistic attribution.
 */
export async function initInstallReferrerTracking(): Promise<InstallReferrerResult> {
  if (Platform.OS === 'web') {
    return { reported: false };
  }

  try {
    const alreadyReported = await getInstallReferrerReported();
    if (alreadyReported) {
      const existingSlug = await getCachedReferralSlug();
      return { reported: true, slug: existingSlug };
    }

    const deviceId = await getPersistentDeviceId();
    const deviceFingerprint = getHardwareDeviceFingerprint(deviceId);
    const appVersion = String(Constants.expoConfig?.version || '1.0.15');

    if (Platform.OS === 'ios') {
      try {
        const response = await axios.post<{ slug?: string | null }>(
          TELEMETRY_URL,
          {
            product_id: 'aisa',
            platform: 'ios',
            device_id: deviceId,
            fingerprint: deviceFingerprint,
            version: appVersion,
          },
          { timeout: 8000 }
        );

        const attributedSlug = response?.data?.slug || null;
        if (attributedSlug) {
          await setCachedReferralSlug(attributedSlug);
          addTelemetryBreadcrumb(`install:attributed:${attributedSlug}`);
          logTelemetryEvent('install_attributed', { slug: attributedSlug });
        }
      } catch {
        // Non-blocking attribution ping
      }

      await setInstallReferrerReported();
      const savedSlug = await getCachedReferralSlug();
      return { reported: true, slug: savedSlug };
    }

    if (Platform.OS === 'android') {
      // Guard before requiring react-native-play-install-referrer so Expo Go / non-Play builds never throw in NativeEventEmitter
      if (!NativeModules?.PlayInstallReferrer) {
        return { reported: false };
      }

      type InstallReferrerCallback = (
        info: { installReferrer?: string } | null,
        error: { message?: string } | null
      ) => void;
      interface PlayInstallReferrerModule {
        getInstallReferrerInfo?: (cb: InstallReferrerCallback) => void;
      }

      let resolvedModule: PlayInstallReferrerModule | null = null;
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const mod = require('react-native-play-install-referrer') as {
          PlayInstallReferrer?: PlayInstallReferrerModule;
          default?: PlayInstallReferrerModule;
        };
        resolvedModule = mod?.PlayInstallReferrer || mod?.default || null;
      } catch {
        return { reported: false };
      }

      const getInfo = resolvedModule?.getInstallReferrerInfo;
      if (typeof getInfo !== 'function') {
        return { reported: false };
      }

      return await new Promise<InstallReferrerResult>((resolve) => {
        const timeoutId = setTimeout(() => {
          resolve({ reported: false });
        }, 3500);

        try {
          getInfo(async (info, error) => {
            clearTimeout(timeoutId);
            if (error) {
              resolve({ reported: false });
              return;
            }

            const rawReferrer = info?.installReferrer || '';
            if (!rawReferrer || rawReferrer.includes('(not set)')) {
              await setInstallReferrerReported();
              resolve({ reported: false, rawReferrer });
              return;
            }

            const slugMatch = rawReferrer.match(/(?:slug|ref_id|ref)=([a-zA-Z0-9_-]+)/i);
            const detectedSlug = slugMatch?.[1] || null;

            try {
              await axios.post(
                TELEMETRY_URL,
                {
                  product_id: 'aisa',
                  slug: detectedSlug,
                  install_referrer: rawReferrer,
                  platform: 'android',
                  device_id: deviceId,
                  fingerprint: deviceFingerprint,
                  version: appVersion,
                },
                { timeout: 8000 }
              );
            } catch {
              // Non-blocking attribution ping
            }

            await setInstallReferrerReported();
            if (detectedSlug) {
              await setCachedReferralSlug(detectedSlug);
              addTelemetryBreadcrumb(`install:attributed:${detectedSlug}`);
              logTelemetryEvent('install_attributed', { slug: detectedSlug });
            }

            resolve({ reported: true, slug: detectedSlug, rawReferrer });
          });
        } catch {
          clearTimeout(timeoutId);
          resolve({ reported: false });
        }
      });
    }

    return { reported: false };
  } catch {
    return { reported: false };
  }
}

export async function getReferralSlug(): Promise<string | null> {
  return getCachedReferralSlug();
}
