import React, { useEffect, useState } from 'react';
import { Linking, LogBox, Platform, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { router, usePathname } from 'expo-router';
import { Drawer } from 'expo-router/drawer';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { AisaLogo } from '../components/AisaLogo';
import { CustomDrawerContent } from '../components/CustomDrawerContent';
import { CookieConsentModal } from '../components/CookieConsentModal';
import { OnboardingModal } from '../components/OnboardingModal';
import { DeviceFolderPermissionHost } from '../components/DeviceFolderPermissionModal';
import { FloatingNotificationHost } from '../components/FloatingNotificationHost';
import { ThemedAlertHost } from '../components/ThemedAlertModal';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { LanguageProvider, useLanguage } from '../context/LanguageContext';
import { ThemeProvider, useTheme } from '../context/ThemeContext';
import { startAppleIapTransactionObserver } from '../services/appleIapService';
import {
  initializeFirebaseTelemetry,
  syncTelemetryUser,
  telemetry,
  trackScreenView,
} from '../services/firebaseTelemetry';
import { initInstallReferrerTracking } from '../services/installReferrerService';
import { setStoredPendingShareId } from '../services/secureStorage';
import { dismissKeyboardOnOutsideTap } from '../utils/keyboardDismiss';

LogBox.ignoreAllLogs(true);

const splashScreenModule = requireOptionalNativeModule('ExpoSplashScreen')
  ? // eslint-disable-next-line @typescript-eslint/no-require-imports
    (require('expo-splash-screen') as typeof import('expo-splash-screen'))
  : null;

if (splashScreenModule) {
  void splashScreenModule.preventAutoHideAsync().catch(() => {});
}

if (Platform.OS === 'web' || requireOptionalNativeModule('ExpoWebBrowser')) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const WebBrowser = require('expo-web-browser') as typeof import('expo-web-browser');
  WebBrowser.maybeCompleteAuthSession();
}

function parseSharedChatUrl(rawUrl: string | null | undefined): {
  shareId: string;
  targetRoute: 'signup' | 'login' | 'chat';
} | null {
  if (!rawUrl) return null;
  const shareMatch =
    rawUrl.match(/[?&]shareId=([^&#]+)/i) ||
    rawUrl.match(/\/chat\/shared\/([^/?#]+)/i);
  if (!shareMatch?.[1]) return null;
  let shareId = shareMatch[1];
  try {
    shareId = decodeURIComponent(shareId).trim();
  } catch {
    shareId = shareId.trim();
  }
  if (!shareId) return null;
  const lower = rawUrl.toLowerCase();
  const targetRoute = lower.includes('signup')
    ? 'signup'
    : lower.includes('login')
      ? 'login'
      : 'chat';
  return { shareId, targetRoute };
}

function RootNavigator() {
  const { width } = useWindowDimensions();
  const pathname = usePathname();
  const { user, isAuthenticated, isBootstrapping, updateLocalUser } = useAuth();
  const { colors } = useTheme();
  const { t } = useLanguage();
  const [minSplashDone, setMinSplashDone] = useState(false);
  const drawerWidth = Math.min(width * 0.78, 320);

  useEffect(() => {
    void initializeFirebaseTelemetry();
    const referrerTimer = setTimeout(() => {
      void initInstallReferrerTracking().catch(() => {});
    }, 3000);
    return () => clearTimeout(referrerTimer);
  }, []);

  useEffect(() => {
    trackScreenView(pathname);
  }, [pathname]);

  useEffect(() => {
    if (isBootstrapping) return;
    syncTelemetryUser(isAuthenticated ? user : null);
  }, [isAuthenticated, isBootstrapping, user]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setMinSplashDone(true);
    }, 900);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (splashScreenModule) {
      void splashScreenModule.hideAsync().catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'ios' || !isAuthenticated) return;
    return startAppleIapTransactionObserver((verified) => {
      if (verified?.plan) {
        updateLocalUser({ plan: verified.plan });
        telemetry.trackPurchaseSuccess({
          transactionId: verified.transactionId,
          planId: verified.plan,
          billingCycle: verified.usageSummary?.billingCycle || 'monthly',
          provider: 'apple_iap',
        });
      }
    });
  }, [isAuthenticated, updateLocalUser]);

  const showBootSplash = isBootstrapping || !minSplashDone;

  useEffect(() => {
    if (isBootstrapping) return;

    const handleIncomingUrl = async (rawUrl: string | null | undefined) => {
      const parsed = parseSharedChatUrl(rawUrl);
      if (!parsed) return;
      await setStoredPendingShareId(parsed.shareId);
      if (!isAuthenticated && parsed.targetRoute === 'signup') {
        router.replace({ pathname: '/signup', params: { shareId: parsed.shareId } });
      } else if (!isAuthenticated && parsed.targetRoute === 'login') {
        router.replace({ pathname: '/login', params: { shareId: parsed.shareId } });
      } else {
        router.replace({ pathname: '/', params: { shareId: parsed.shareId } });
      }
    };

    void Linking.getInitialURL().then((url) => {
      void handleIncomingUrl(url);
    });
    const sub = Linking.addEventListener('url', ({ url }) => {
      void handleIncomingUrl(url);
    });
    return () => {
      sub.remove();
    };
  }, [isAuthenticated, isBootstrapping]);

  return (
    <>
      <StatusBar style={colors.isDark ? 'light' : 'dark'} />
      <ThemedAlertHost />
      <DeviceFolderPermissionHost />
      <CookieConsentModal />
      <OnboardingModal />
      <Drawer
        drawerContent={(props) => <CustomDrawerContent {...props} />}
        screenOptions={{
          headerShown: false,
          drawerType: 'front',
          swipeEdgeWidth: 60,
          drawerStyle: {
            width: drawerWidth,
            backgroundColor: 'transparent',
          },
        }}
      >
        <Drawer.Screen
          name="index"
          options={{
            drawerLabel: t('chat'),
            title: 'AISA™ Chat',
          }}
        />
        <Drawer.Screen
          name="marketplace"
          options={{
            drawerLabel: t('marketplace'),
            title: t('marketplaceTitle'),
          }}
        />
        <Drawer.Screen
          name="tasks"
          options={{
            drawerLabel: t('tasksReminders'),
            title: t('tasksReminders'),
          }}
        />
        <Drawer.Screen
          name="notifications"
          options={{
            drawerLabel: t('notifications'),
            title: t('notifications'),
          }}
        />
        <Drawer.Screen
          name="help"
          options={{
            drawerLabel: t('helpSupport'),
            title: t('helpSupport'),
          }}
        />
        <Drawer.Screen
          name="profile"
          options={{
            drawerLabel: t('profileSettings'),
            title: t('profileSettings'),
          }}
        />
        <Drawer.Screen
          name="plans"
          options={{
            drawerLabel: t('plansScreenTitle'),
            title: t('plansScreenTitle'),
          }}
        />
        <Drawer.Screen
          name="login"
          options={{
            drawerLabel: 'Log In',
            title: 'AISA™ Login',
            swipeEnabled: false,
          }}
        />
        <Drawer.Screen
          name="reset-password"
          options={{
            drawerLabel: 'Reset Password',
            title: 'Reset Password',
            swipeEnabled: false,
          }}
        />
        <Drawer.Screen
          name="signup"
          options={{
            drawerLabel: 'Create Account',
            title: 'Create Account',
            swipeEnabled: false,
          }}
        />
        <Drawer.Screen
          name="ai-profile"
          options={{
            drawerLabel: 'AI Personal Context',
            title: 'AI Personal Context',
            drawerItemStyle: { display: 'none' },
            swipeEnabled: false,
          }}
        />
      </Drawer>
      <FloatingNotificationHost />
      {showBootSplash ? (
        <View
          style={[
            styles.bootSplashOverlay,
            { backgroundColor: colors.isDark ? colors.bgTop : '#EEF2FF' },
          ]}
          accessibilityLabel="AISA loading"
        >
          <AisaLogo size={124} />
          <View style={styles.bootBrandWordmark}>
            <Text
              style={[
                styles.bootBrandText,
                { color: colors.isDark ? colors.primaryText : '#3B2FA3' },
              ]}
            >
              AISA
            </Text>
            <Text
              style={[
                styles.bootTmText,
                { color: colors.isDark ? colors.primaryText : '#3B2FA3' },
              ]}
            >
              TM
            </Text>
          </View>
        </View>
      ) : null}
    </>
  );
}

/**
 * Root layout configuring the responsive Drawer (sidebar) navigator
 * with Chat and Marketplace screens for iOS and Android.
 */
export default function RootLayout() {
  return (
    <GestureHandlerRootView
      style={{ flex: 1 }}
      onTouchEnd={dismissKeyboardOnOutsideTap}
    >
      <SafeAreaProvider>
        <AuthProvider>
          <LanguageProvider>
            <ThemeProvider>
              <RootNavigator />
            </ThemeProvider>
          </LanguageProvider>
        </AuthProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  bootSplashOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bootBrandWordmark: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 6,
  },
  bootBrandText: {
    fontSize: 27,
    lineHeight: 31,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  bootTmText: {
    fontSize: 10,
    lineHeight: 12,
    fontWeight: '800',
    marginTop: 1,
    marginLeft: 2,
  },
});

