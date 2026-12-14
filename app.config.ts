import { ExpoConfig, ConfigContext } from 'expo/config';
import baseConfig from './app.json';

type AppEnv = 'development' | 'preview' | 'production';

// Google OAuth Client IDs aligned with live AISA™ (com.uwo.aisa) in Firebase/GCP project ai-mall-484810
const DEFAULT_GOOGLE_WEB_CLIENT_ID =
  '743928421487-4k3rngu52s9ts2mpr032ladvu72v6ll7.apps.googleusercontent.com';
const DEFAULT_GOOGLE_DEV_ANDROID_CLIENT_ID =
  '743928421487-drob9n4untcogtn5v1ukp6lk3k5rid29.apps.googleusercontent.com';
const DEFAULT_GOOGLE_PROD_ANDROID_CLIENT_ID =
  '743928421487-d89abeillet67mq7eop2si1kdubse56k.apps.googleusercontent.com';
const DEFAULT_GOOGLE_IOS_CLIENT_ID =
  '743928421487-4utskc77u0k0sv6bjphfnp163ngboubh.apps.googleusercontent.com';

const ENV_SETTINGS: Record<
  AppEnv,
  {
    nameSuffix: string;
    bundleSuffix: string;
    defaultApiUrl: string;
    enableDebugLogs: boolean;
  }
> = {
  development: {
    nameSuffix: ' (Dev)',
    bundleSuffix: '',
    defaultApiUrl:
      'https://aisa24-backend.prouddune-b42384ed.centralindia.azurecontainerapps.io/api',
    enableDebugLogs: true,
  },
  preview: {
    nameSuffix: ' (Preview)',
    bundleSuffix: '',
    defaultApiUrl:
      'https://aisa24-backend.prouddune-b42384ed.centralindia.azurecontainerapps.io/api',
    enableDebugLogs: true,
  },
  production: {
    nameSuffix: '',
    bundleSuffix: '',
    defaultApiUrl:
      'https://aisa24-backend.prouddune-b42384ed.centralindia.azurecontainerapps.io/api',
    enableDebugLogs: false,
  },
};

function resolveAppEnv(): AppEnv {
  const raw = (
    process.env.APP_ENV ||
    process.env.EAS_BUILD_PROFILE ||
    'development'
  ).toLowerCase();
  if (raw === 'production' || raw.startsWith('production:')) {
    return 'production';
  }
  if (raw === 'preview' || raw.startsWith('preview:')) {
    return 'preview';
  }
  return 'development';
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const appEnv = resolveAppEnv();
  const envCfg = ENV_SETTINGS[appEnv];
  const baseExpo = baseConfig.expo as ExpoConfig;

  const parsedAndroidVersionCode = Number.parseInt(
    process.env.BUILD_NUMBER || String(baseExpo.android?.versionCode ?? 148),
    10
  );
  const androidVersionCode =
    Number.isFinite(parsedAndroidVersionCode) && parsedAndroidVersionCode > 0
      ? parsedAndroidVersionCode
      : 148;

  const iosBuildNumber = (
    process.env.IOS_BUILD_NUMBER ||
    baseExpo.ios?.buildNumber ||
    '62'
  ).trim();

  const apiBaseUrl = process.env.API_BASE_URL || envCfg.defaultApiUrl;
  const baseBundleId = baseExpo.ios?.bundleIdentifier || 'com.uwo.aisa';
  const basePackage = baseExpo.android?.package || 'com.uwo.aisa';

  const webClientId = (
    process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID ||
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ||
    DEFAULT_GOOGLE_WEB_CLIENT_ID
  ).trim();
  const defaultAndroidClientId =
    appEnv === 'development'
      ? DEFAULT_GOOGLE_DEV_ANDROID_CLIENT_ID
      : DEFAULT_GOOGLE_PROD_ANDROID_CLIENT_ID;
  const androidClientId = (
    process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID || defaultAndroidClientId
  ).trim();
  const iosClientId = (
    process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || DEFAULT_GOOGLE_IOS_CLIENT_ID
  ).trim();

  const googleReversedScheme = androidClientId
    ? `com.googleusercontent.apps.${androidClientId.replace('.apps.googleusercontent.com', '')}`
    : '';
  const googleIosReversedScheme = iosClientId
    ? `com.googleusercontent.apps.${iosClientId.replace('.apps.googleusercontent.com', '')}`
    : '';

  const baseScheme = baseExpo.scheme || 'com.uwo.aisa';
  const baseSchemes = Array.isArray(baseScheme) ? baseScheme : [baseScheme];
  const appPackageScheme = `${basePackage}${envCfg.bundleSuffix}`;
  const schemes: string[] = Array.from(
    new Set([
      ...baseSchemes,
      appPackageScheme,
      'aimall',
      ...(googleReversedScheme ? [googleReversedScheme] : []),
      ...(googleIosReversedScheme ? [googleIosReversedScheme] : []),
    ])
  );

  // Only inject Android Gradle productFlavors when explicitly requested (e.g. GitHub Actions Gradle workflow).
  // Standard EAS builds expect default release/debug variants so EAS managed keystore signing works cleanly.
  const enableAndroidFlavors =
    process.env.ENABLE_ANDROID_FLAVORS === 'true' &&
    process.env.EAS_BUILD !== 'true';

  const plugins: NonNullable<ExpoConfig['plugins']> = [
    ...(baseExpo.plugins || []),
    'expo-font',
    'expo-asset',
    'expo-status-bar',
    [
      'expo-splash-screen',
      {
        image: './assets/splash-icon.png',
        imageWidth: 250,
        resizeMode: 'contain',
        backgroundColor: '#EEF2FF',
      },
    ],
    'expo-web-browser',
    'expo-secure-store',
    'expo-audio',
    [
      'expo-image-picker',
      {
        cameraPermission:
          'AISA needs access to your camera to take profile photos and capture images for AI analysis.',
        photosPermission:
          'AISA needs access to your photo library to select and upload images for AI analysis.',
      },
    ],
    [
      'expo-notifications',
      {
        icon: './assets/icon.png',
        color: '#6D4AFF',
      },
    ],
    [
      'expo-speech-recognition',
      {
        microphonePermission:
          'AISA needs access to your microphone to record voice commands and dictate questions.',
        speechRecognitionPermission:
          'AISA needs access to speech recognition to transcribe your voice commands.',
      },
    ],
    [
      '@react-native-google-signin/google-signin',
      {
        iosUrlScheme: googleIosReversedScheme,
      },
    ],
    [
      'expo-build-properties',
      {
        android: {
          compileSdkVersion: 36,
          targetSdkVersion: 36,
          buildToolsVersion: '36.0.0',
          minSdkVersion: 24,
          enableMinifyInReleaseBuilds: false,
          enableShrinkResourcesInReleaseBuilds: false,
        },
      },
    ],
    './plugins/withGradleJvmArgs',
    './plugins/withTabletCompatibility',
    './plugins/withAndroidCrashGuard',
    './plugins/withAndroidAppThemeBackground',
    ...(enableAndroidFlavors ? ['./plugins/withAndroidBuildVariants'] : []),
  ];

  return {
    ...config,
    ...baseExpo,
    owner: baseExpo.owner || 'uwo',
    slug: baseExpo.slug || 'AISA',
    scheme: schemes,
    name: `${baseExpo.name}${envCfg.nameSuffix}`,
    version: baseExpo.version,
    ios: {
      ...baseExpo.ios,
      bundleIdentifier: `${baseBundleId}${envCfg.bundleSuffix}`,
      buildNumber: iosBuildNumber,
      associatedDomains: [
        'applinks:aisa24.com',
        'applinks:www.aisa24.com',
        'applinks:aimall24.com',
        'applinks:www.aimall24.com',
      ],
    },
    android: {
      ...baseExpo.android,
      package: basePackage,
      versionCode: androidVersionCode,
      intentFilters: [
        {
          action: 'VIEW',
          autoVerify: true,
          data: [
            {
              scheme: 'https',
              host: 'aisa24.com',
              pathPrefix: '/reset-password',
            },
            {
              scheme: 'https',
              host: 'aisa24.com',
              pathPrefix: '/signup',
            },
            {
              scheme: 'https',
              host: 'aisa24.com',
              pathPrefix: '/login',
            },
            {
              scheme: 'https',
              host: 'aisa24.com',
              pathPrefix: '/chat/shared',
            },
            {
              scheme: 'https',
              host: 'aimall24.com',
              pathPrefix: '/reset-password',
            },
            {
              scheme: 'https',
              host: 'aimall24.com',
              pathPrefix: '/signup',
            },
            {
              scheme: 'https',
              host: 'aimall24.com',
              pathPrefix: '/login',
            },
            {
              scheme: 'https',
              host: 'aimall24.com',
              pathPrefix: '/chat/shared',
            },
            {
              scheme: 'https',
              host: 'aisa24-backend.prouddune-b42384ed.centralindia.azurecontainerapps.io',
              pathPrefix: '/api/chat/shared',
            },
            {
              scheme: 'https',
              host: 'aisa24.prouddune-b42384ed.centralindia.azurecontainerapps.io',
              pathPrefix: '/chat/shared',
            },
            {
              scheme: 'https',
              host: 'ai-mall-app.orangewave-9a62bb29.centralindia.azurecontainerapps.io',
              pathPrefix: '/api/chat/shared',
            },
          ],
          category: ['BROWSABLE', 'DEFAULT'],
        },
      ],
    },
    extra: {
      ...(baseExpo.extra || {}),
      appEnv,
      apiBaseUrl,
      assetBaseUrl: process.env.ASSET_BASE_URL || 'https://aimall24.com',
      googleClientId: webClientId,
      googleAndroidClientId: androidClientId,
      googleIosClientId: iosClientId,
      googleClientIds: {
        ios: iosClientId,
        android: androidClientId,
        web: webClientId,
      },
      enableDebugLogs: envCfg.enableDebugLogs,
      buildNumber: androidVersionCode,
      iosBuildNumber,
    },
    plugins,
  };
};
