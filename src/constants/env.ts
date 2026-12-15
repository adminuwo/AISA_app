import Constants from 'expo-constants';

export type AppEnvironment = 'development' | 'preview' | 'production';

export const AIMALL_API =
  'https://aisa24-backend.prouddune-b42384ed.centralindia.azurecontainerapps.io/api';
export const AIMALL_ASSET_BASE_URL = 'https://aimall24.com';
const DEFAULT_GOOGLE_WEB_CLIENT_ID =
  '743928421487-4k3rngu52s9ts2mpr032ladvu72v6ll7.apps.googleusercontent.com';
const DEFAULT_GOOGLE_DEV_ANDROID_CLIENT_ID =
  '743928421487-drob9n4untcogtn5v1ukp6lk3k5rid29.apps.googleusercontent.com';
const DEFAULT_GOOGLE_PROD_ANDROID_CLIENT_ID =
  '743928421487-d89abeillet67mq7eop2si1kdubse56k.apps.googleusercontent.com';
const DEFAULT_GOOGLE_IOS_CLIENT_ID =
  '743928421487-4utskc77u0k0sv6bjphfnp163ngboubh.apps.googleusercontent.com';

const ENV_API_URLS: Record<AppEnvironment, string> = {
  development: AIMALL_API,
  preview: AIMALL_API,
  production: AIMALL_API,
};

interface EnvConfig {
  appEnv: AppEnvironment;
  apiBaseUrl: string;
  assetBaseUrl: string;
  googleClientId: string;
  googleAndroidClientId: string;
  googleIosClientId: string;
  razorpayKeyId: string;
  cloudinaryCloudName: string;
  enableDebugLogs: boolean;
}

function stripTrailingSlash(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

function resolveEnvironment(): AppEnvironment {
  const raw = Constants.expoConfig?.extra?.appEnv;
  if (raw === 'development' || raw === 'preview' || raw === 'production') {
    return raw;
  }
  return __DEV__ ? 'development' : 'production';
}

const currentEnv = resolveEnvironment();
const extra = Constants.expoConfig?.extra ?? {};

const rawPublicApiUrl =
  typeof process.env.EXPO_PUBLIC_AIMALL_API === 'string'
    ? process.env.EXPO_PUBLIC_AIMALL_API.trim()
    : '';
const rawExtraApiUrl =
  typeof extra.apiBaseUrl === 'string' ? extra.apiBaseUrl.trim() : '';
const chosenApiUrl = rawPublicApiUrl || rawExtraApiUrl;
const isPlaceholderUrl =
  chosenApiUrl.includes('aimall.app') || chosenApiUrl.length === 0;

const rawPublicAssetUrl =
  typeof process.env.EXPO_PUBLIC_ASSET_BASE_URL === 'string'
    ? process.env.EXPO_PUBLIC_ASSET_BASE_URL.trim()
    : '';
const rawExtraAssetUrl =
  typeof extra.assetBaseUrl === 'string' ? extra.assetBaseUrl.trim() : '';

export const API_BASE_URL = stripTrailingSlash(
  isPlaceholderUrl ? ENV_API_URLS[currentEnv] : chosenApiUrl
);

export const ASSET_BASE_URL = stripTrailingSlash(
  rawPublicAssetUrl || rawExtraAssetUrl || AIMALL_ASSET_BASE_URL
);

export const GOOGLE_WEB_CLIENT_ID =
  (typeof process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID === 'string'
    ? process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID.trim()
    : '') ||
  (typeof process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID === 'string'
    ? process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID.trim()
    : '') ||
  (typeof extra.googleClientId === 'string'
    ? extra.googleClientId.trim()
    : '') ||
  DEFAULT_GOOGLE_WEB_CLIENT_ID;

const GOOGLE_ANDROID_CLIENT_ID =
  (typeof process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID === 'string'
    ? process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID.trim()
    : '') ||
  (typeof extra.googleAndroidClientId === 'string'
    ? extra.googleAndroidClientId.trim()
    : '') ||
  (currentEnv === 'development'
    ? DEFAULT_GOOGLE_DEV_ANDROID_CLIENT_ID
    : DEFAULT_GOOGLE_PROD_ANDROID_CLIENT_ID);

const GOOGLE_IOS_CLIENT_ID =
  (typeof process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID === 'string'
    ? process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID.trim()
    : '') ||
  (typeof extra.googleIosClientId === 'string'
    ? extra.googleIosClientId.trim()
    : '') ||
  DEFAULT_GOOGLE_IOS_CLIENT_ID;

export const RAZORPAY_KEY_ID =
  typeof process.env.EXPO_PUBLIC_RAZORPAY_KEY_ID === 'string'
    ? process.env.EXPO_PUBLIC_RAZORPAY_KEY_ID.trim()
    : '';

export const CLOUDINARY_CLOUD_NAME =
  typeof process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME === 'string'
    ? process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME.trim()
    : '';

export const ENV: EnvConfig = {
  appEnv: currentEnv,
  apiBaseUrl: API_BASE_URL,
  assetBaseUrl: ASSET_BASE_URL,
  googleClientId: GOOGLE_WEB_CLIENT_ID,
  googleAndroidClientId: GOOGLE_ANDROID_CLIENT_ID,
  googleIosClientId: GOOGLE_IOS_CLIENT_ID,
  razorpayKeyId: RAZORPAY_KEY_ID,
  cloudinaryCloudName: CLOUDINARY_CLOUD_NAME,
  enableDebugLogs:
    typeof extra.enableDebugLogs === 'boolean'
      ? extra.enableDebugLogs
      : currentEnv !== 'production',
};
