import { NativeModules, Platform } from 'react-native';
import Constants from 'expo-constants';
import { ENV } from '../constants/env';

type RnfbAppModule = typeof import('@react-native-firebase/app');
type RnfbAnalyticsModule = typeof import('@react-native-firebase/analytics');
type RnfbCrashlyticsModule = typeof import('@react-native-firebase/crashlytics');
type RnfbRemoteConfigModule = typeof import('@react-native-firebase/remote-config');

export const REMOTE_CONFIG_DEFAULTS = {
  maintenance_mode: false,
  maintenance_message: '',
  min_recommended_version: '1.0.15',
  enable_live_voice: true,
  enable_realtime_search: true,
  enable_voice_topup_android: true,
  analytics_enabled: true,
} as const;

export type RemoteConfigKey = keyof typeof REMOTE_CONFIG_DEFAULTS;

let initialized = false;
let globalErrorHookInstalled = false;

function hasNativeFirebaseCore(): boolean {
  if (Platform.OS === 'web') return false;
  return Boolean(NativeModules?.RNFBAppModule);
}

function loadApp(): RnfbAppModule | null {
  if (!hasNativeFirebaseCore()) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@react-native-firebase/app') as RnfbAppModule;
  } catch {
    return null;
  }
}

function loadAnalytics(): RnfbAnalyticsModule | null {
  if (!hasNativeFirebaseCore()) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@react-native-firebase/analytics') as RnfbAnalyticsModule;
  } catch {
    return null;
  }
}

function loadCrashlytics(): RnfbCrashlyticsModule | null {
  if (!hasNativeFirebaseCore()) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@react-native-firebase/crashlytics') as RnfbCrashlyticsModule;
  } catch {
    return null;
  }
}

function loadRemoteConfig(): RnfbRemoteConfigModule | null {
  if (!hasNativeFirebaseCore()) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@react-native-firebase/remote-config') as RnfbRemoteConfigModule;
  } catch {
    return null;
  }
}

function sanitizeEventParams(
  params: Record<string, string | number | boolean | undefined>
): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    const cleanKey = k.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 40);
    if (!cleanKey) continue;
    if (typeof v === 'string') {
      out[cleanKey] = v.slice(0, 100);
    } else if (typeof v === 'number' && Number.isFinite(v)) {
      out[cleanKey] = v;
    } else if (typeof v === 'boolean') {
      out[cleanKey] = v;
    }
  }
  return out;
}

function installGlobalJsCrashHook() {
  if (globalErrorHookInstalled) return;
  const g = globalThis as unknown as {
    ErrorUtils?: {
      getGlobalHandler?: () => (error: unknown, isFatal?: boolean) => void;
      setGlobalHandler?: (fn: (error: unknown, isFatal?: boolean) => void) => void;
    };
  };
  if (!g.ErrorUtils?.setGlobalHandler) return;
  globalErrorHookInstalled = true;

  const prevHandler = g.ErrorUtils.getGlobalHandler?.();
  g.ErrorUtils.setGlobalHandler((error: unknown, isFatal?: boolean) => {
    try {
      const crashMod = loadCrashlytics();
      const appMod = loadApp();
      if (crashMod && appMod) {
        const crashlytics = crashMod.getCrashlytics(appMod.getApp());
        const errObj = error instanceof Error ? error : new Error(String(error));
        crashMod.log(
          crashlytics,
          `[GlobalJS${isFatal ? ':FATAL' : ''}] ${errObj.message}`
        );
        crashMod.recordError(crashlytics, errObj, errObj.name || 'JSException');
      }
    } catch {
      // Never throw inside global error hook
    }
    prevHandler?.(error, isFatal);
  });
}

/**
 * Initializes Firebase Crashlytics, Analytics, and Remote Config on native builds.
 * Safe no-op in Expo Go or Web so development environments never crash.
 */
export async function initializeFirebaseTelemetry(): Promise<void> {
  if (initialized || !hasNativeFirebaseCore()) return;
  initialized = true;

  const appMod = loadApp();
  if (!appMod) return;
  let fbApp: ReturnType<RnfbAppModule['getApp']>;
  try {
    fbApp = appMod.getApp();
  } catch {
    return;
  }

  const appVersion = String(Constants.expoConfig?.version || '1.0.15');

  // 1. Crashlytics setup + global JS error handler
  const crashMod = loadCrashlytics();
  if (crashMod) {
    try {
      const crashlytics = crashMod.getCrashlytics(fbApp);
      await crashMod.setCrashlyticsCollectionEnabled(crashlytics, true);
      await crashMod.setAttributes(crashlytics, {
        app_env: ENV.appEnv,
        app_version: appVersion,
        platform: Platform.OS,
      });
      installGlobalJsCrashHook();
    } catch {
      // non-fatal
    }
  }

  // 2. Analytics baseline user properties + app_open
  const analyticsMod = loadAnalytics();
  if (analyticsMod) {
    try {
      const analytics = analyticsMod.getAnalytics(fbApp);
      await analyticsMod.setAnalyticsCollectionEnabled(analytics, true);
      await analyticsMod.setUserProperties(analytics, {
        app_env: ENV.appEnv,
        app_version: appVersion,
        platform: Platform.OS,
      });
      await analyticsMod.logAppOpen(analytics).catch(() => {});
    } catch {
      // non-fatal
    }
  }

  // 3. Remote Config defaults + non-blocking background fetch & activate
  const rcMod = loadRemoteConfig();
  if (rcMod) {
    try {
      const rc = rcMod.getRemoteConfig(fbApp);
      rc.defaultConfig = { ...REMOTE_CONFIG_DEFAULTS };
      rc.settings = {
        minimumFetchIntervalMillis: ENV.appEnv === 'production' ? 3_600_000 : 60_000,
        fetchTimeoutMillis: 10_000,
      };
      await rcMod.fetchAndActivate(rc);
    } catch {
      // Offline / throttled fetches cleanly retain defaults or previously activated config
    }
  }
}

export function getRemoteFlag(key: RemoteConfigKey): boolean {
  const fallback = Boolean(REMOTE_CONFIG_DEFAULTS[key]);
  const rcMod = loadRemoteConfig();
  const appMod = loadApp();
  if (!rcMod || !appMod) return fallback;
  try {
    const rc = rcMod.getRemoteConfig(appMod.getApp());
    return rcMod.getBoolean(rc, key);
  } catch {
    return fallback;
  }
}

export function getRemoteString(key: RemoteConfigKey): string {
  const fallback = String(REMOTE_CONFIG_DEFAULTS[key] ?? '');
  const rcMod = loadRemoteConfig();
  const appMod = loadApp();
  if (!rcMod || !appMod) return fallback;
  try {
    const rc = rcMod.getRemoteConfig(appMod.getApp());
    return rcMod.getString(rc, key) || fallback;
  } catch {
    return fallback;
  }
}

/**
 * Syncs non-PII user identifier and plan tier to Firebase Crashlytics and Analytics.
 * Never sends email or personal names to third-party telemetry.
 */
export function syncTelemetryUser(
  user: { id?: string; _id?: string; plan?: string; role?: string } | null
): void {
  if (!hasNativeFirebaseCore()) return;
  const appMod = loadApp();
  if (!appMod) return;

  let fbApp: ReturnType<RnfbAppModule['getApp']>;
  try {
    fbApp = appMod.getApp();
  } catch {
    return;
  }

  const uid = String(user?.id || user?._id || '').trim() || null;
  const plan = String(user?.plan || (uid ? 'free' : 'guest')).toLowerCase();
  const role = String(user?.role || (uid ? 'user' : 'guest')).toLowerCase();
  const userType = uid ? (plan !== 'free' && plan !== 'guest' ? 'paid' : 'free') : 'guest';
  const appVersion = String(Constants.expoConfig?.version || '1.0.15');

  const crashMod = loadCrashlytics();
  if (crashMod) {
    try {
      const crashlytics = crashMod.getCrashlytics(fbApp);
      void crashMod.setUserId(crashlytics, uid || 'guest').catch(() => {});
      void crashMod
        .setAttributes(crashlytics, {
          plan,
          role,
          user_type: userType,
          app_env: ENV.appEnv,
          app_version: appVersion,
          platform: Platform.OS,
        })
        .catch(() => {});
    } catch {
      // ignore
    }
  }

  const analyticsMod = loadAnalytics();
  if (analyticsMod) {
    try {
      const analytics = analyticsMod.getAnalytics(fbApp);
      void analyticsMod.setUserId(analytics, uid).catch(() => {});
      void analyticsMod
        .setUserProperties(analytics, {
          plan,
          subscription_plan: plan,
          user_type: userType,
          app_env: ENV.appEnv,
          app_version: appVersion,
          platform: Platform.OS,
        })
        .catch(() => {});
    } catch {
      // ignore
    }
  }
}

export function addTelemetryBreadcrumb(message: string): void {
  const crashMod = loadCrashlytics();
  const appMod = loadApp();
  if (!crashMod || !appMod) return;
  try {
    const crashlytics = crashMod.getCrashlytics(appMod.getApp());
    crashMod.log(crashlytics, message.slice(0, 300));
  } catch {
    // ignore
  }
}

export function recordNonFatalError(err: unknown, context?: string): void {
  const crashMod = loadCrashlytics();
  const appMod = loadApp();
  if (!crashMod || !appMod) return;
  try {
    const crashlytics = crashMod.getCrashlytics(appMod.getApp());
    if (context) crashMod.log(crashlytics, `[${context}]`);
    const errorObj = err instanceof Error ? err : new Error(String(err));
    crashMod.recordError(crashlytics, errorObj, context || errorObj.name);
  } catch {
    // ignore
  }
}

export function logTelemetryEvent(
  eventName: string,
  params: Record<string, string | number | boolean | undefined> = {}
): void {
  const analyticsMod = loadAnalytics();
  const appMod = loadApp();
  if (!analyticsMod || !appMod) return;
  try {
    const analytics = analyticsMod.getAnalytics(appMod.getApp());
    const cleanName = eventName.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 40);
    if (!cleanName) return;
    analyticsMod.logEvent(
      analytics,
      cleanName,
      sanitizeEventParams({ ...params, platform: Platform.OS })
    );
  } catch {
    // ignore
  }
}

export function trackScreenView(pathname: string): void {
  const cleanPath = (pathname || '/').replace(/^\/+/, '') || 'chat';
  const screenName = cleanPath.replace(/[^a-zA-Z0-9_/-]/g, '_').slice(0, 80);
  addTelemetryBreadcrumb(`screen:${screenName}`);

  const analyticsMod = loadAnalytics();
  const appMod = loadApp();
  if (!analyticsMod || !appMod) return;
  try {
    const analytics = analyticsMod.getAnalytics(appMod.getApp());
    void analyticsMod
      .logScreenView(analytics, {
        screen_name: screenName,
        screen_class: screenName,
      })
      .catch(() => {});
  } catch {
    // ignore
  }
}

export const telemetry = {
  trackLogin(method: 'email' | 'google' | 'apple') {
    addTelemetryBreadcrumb(`auth:login:${method}`);
    logTelemetryEvent('login', { method });
  },
  trackSignUp(method: 'email' | 'google' | 'apple') {
    addTelemetryBreadcrumb(`auth:signup:${method}`);
    logTelemetryEvent('sign_up', { method });
  },
  trackLogout() {
    addTelemetryBreadcrumb('auth:logout');
    logTelemetryEvent('logout', {});
  },
  trackChatSent(params: {
    hasImage: boolean;
    hasDocument: boolean;
    isGuest: boolean;
    detectedMode?: string;
  }) {
    logTelemetryEvent('chat_message_sent', {
      has_image: params.hasImage,
      has_document: params.hasDocument,
      is_guest: params.isGuest,
      detected_mode: params.detectedMode || 'NORMAL_CHAT',
    });
  },
  trackVoiceTurn(params: { mode: 'live' | 'tts' | 'stt'; language?: string }) {
    logTelemetryEvent('voice_turn_completed', {
      mode: params.mode,
      language: params.language || 'auto',
    });
  },
  trackAgentOpened(params: { agentId: string; agentName: string; category?: string }) {
    logTelemetryEvent('agent_opened', {
      agent_id: params.agentId,
      agent_name: params.agentName,
      category: params.category || 'general',
    });
  },
  trackAgentSubscribed(params: { agentId: string; agentName: string }) {
    logTelemetryEvent('agent_subscribed', {
      agent_id: params.agentId,
      agent_name: params.agentName,
    });
  },
  trackTaskOrReminderCreated(kind: 'task' | 'reminder') {
    logTelemetryEvent('workspace_item_created', { kind });
  },
  trackViewPlans(params: { currentPlan: string; billingCycle: string }) {
    logTelemetryEvent('view_plans', {
      current_plan: params.currentPlan,
      billing_cycle: params.billingCycle,
    });
  },
  trackBeginCheckout(params: {
    planId: string;
    billingCycle: string;
    provider: 'apple_iap' | 'razorpay';
    valueInr?: number;
  }) {
    addTelemetryBreadcrumb(`checkout:start:${params.planId}:${params.provider}`);
    logTelemetryEvent('begin_checkout', {
      currency: 'INR',
      value: params.valueInr ?? 0,
      plan_id: params.planId,
      billing_cycle: params.billingCycle,
      payment_provider: params.provider,
    });
  },
  trackPurchaseSuccess(params: {
    transactionId?: string;
    planId: string;
    billingCycle: string;
    provider: 'apple_iap' | 'razorpay';
    valueInr?: number;
  }) {
    addTelemetryBreadcrumb(`checkout:success:${params.planId}:${params.provider}`);
    logTelemetryEvent('purchase', {
      transaction_id: params.transactionId || `tx_${Date.now()}`,
      currency: 'INR',
      value: params.valueInr ?? 0,
      plan_id: params.planId,
      billing_cycle: params.billingCycle,
      payment_provider: params.provider,
    });
  },
  trackPurchaseFailure(params: {
    planId: string;
    billingCycle: string;
    provider: 'apple_iap' | 'razorpay';
    reason: string;
  }) {
    addTelemetryBreadcrumb(`checkout:fail:${params.planId}:${params.reason.slice(0, 80)}`);
    logTelemetryEvent('purchase_failed', {
      plan_id: params.planId,
      billing_cycle: params.billingCycle,
      payment_provider: params.provider,
      reason: params.reason,
    });
  },
};
