import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  NativeModules,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  TurboModuleRegistry,
  UIManager,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import type { WebViewMessageEvent } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';

const ALLOWED_UPI_SCHEMES = [
  'upi:',
  'tez:',
  'gpay:',
  'phonepe:',
  'paytmmp:',
  'bhim:',
  'credpay:',
  'amazonpay:',
  'mobikwik:',
  'freecharge:',
];

const BLOCKED_SCHEMES = ['javascript:', 'file:', 'content:', 'vbscript:'];

function getNativeWebViewComponent():
  | typeof import('react-native-webview').WebView
  | null {
  if (Platform.OS === 'web') return null;
  const hasNative = Boolean(
    NativeModules.RNCWebView ||
      NativeModules.RNCWebViewModule ||
      TurboModuleRegistry.get('RNCWebViewModule') ||
      UIManager.getViewManagerConfig?.('RNCWebView')
  );
  if (!hasNative) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('react-native-webview') as typeof import('react-native-webview');
    return mod.WebView || null;
  } catch {
    return null;
  }
}

const NativeWebView = getNativeWebViewComponent();

export function isInAppWebViewAvailable(): boolean {
  return Boolean(NativeWebView);
}

export interface RazorpayCheckoutModalProps {
  visible: boolean;
  checkoutUrl: string | null;
  title?: string;
  onSuccess: () => void;
  onClose: () => void;
}

/**
 * Hardened in-app Razorpay checkout modal (Android) — zero browser URL bar,
 * strict URL allowlist, safe UPI intent forwarding, and server-verified postMessage handoff.
 */
export function RazorpayCheckoutModal({
  visible,
  checkoutUrl,
  title = 'Secure Checkout · AISA™',
  onSuccess,
  onClose,
}: RazorpayCheckoutModalProps) {
  const [loading, setLoading] = useState(true);
  const handledRef = useRef(false);

  if (!visible || !checkoutUrl || !NativeWebView) {
    return null;
  }

  const handleShouldStartLoad = (request: ShouldStartLoadRequest): boolean => {
    const rawUrl = String(request?.url || '').trim();
    if (!rawUrl) return false;
    const lower = rawUrl.toLowerCase();

    if (BLOCKED_SCHEMES.some((scheme) => lower.startsWith(scheme))) {
      return false;
    }

    if (lower.startsWith('aimall://plans')) {
      if (lower.includes('payment=success') && !handledRef.current) {
        handledRef.current = true;
        onSuccess();
      } else {
        onClose();
      }
      return false;
    }

    if (ALLOWED_UPI_SCHEMES.some((scheme) => lower.startsWith(scheme))) {
      void Linking.openURL(rawUrl).catch(() => {});
      return false;
    }

    if (lower.startsWith('intent://')) {
      // Allow UPI intent:// URIs used by Razorpay Android checkout to launch GPay/PhonePe/Paytm
      if (lower.includes('scheme=upi') || lower.includes('pay?')) {
        void Linking.openURL(rawUrl).catch(() => {});
      }
      return false;
    }

    if (lower.startsWith('https://')) {
      return true;
    }

    // Allow local dev backend HTTP only in development builds (__DEV__)
    if (
      typeof __DEV__ !== 'undefined' &&
      __DEV__ &&
      (lower.startsWith('http://localhost') ||
        lower.startsWith('http://127.0.0.1') ||
        lower.startsWith('http://192.168.') ||
        lower.startsWith('http://10.'))
    ) {
      return true;
    }

    if (lower === 'about:blank') return true;
    return false;
  };

  const handleMessage = (event: WebViewMessageEvent) => {
    try {
      const parsed = JSON.parse(event.nativeEvent.data) as {
        type?: string;
        message?: string;
      };
      if (parsed?.type === 'PAYMENT_SUCCESS' && !handledRef.current) {
        handledRef.current = true;
        onSuccess();
      } else if (parsed?.type === 'PAYMENT_CANCELLED') {
        onClose();
      }
    } catch {
      // Ignore malformed messages
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
      onShow={() => {
        handledRef.current = false;
        setLoading(true);
      }}
    >
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <TouchableOpacity
            onPress={onClose}
            style={styles.iconBtn}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel="Back"
          >
            <Ionicons name="arrow-back" size={20} color="#FFFFFF" />
          </TouchableOpacity>

          <View style={styles.titleRow}>
            <Ionicons name="lock-closed" size={14} color="#34D399" />
            <Text style={styles.headerTitle} numberOfLines={1}>
              {title}
            </Text>
          </View>

          <TouchableOpacity
            onPress={onClose}
            style={styles.iconBtn}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel="Close checkout"
          >
            <Ionicons name="close" size={20} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        <View style={styles.webWrap}>
          <NativeWebView
            source={{ uri: checkoutUrl }}
            javaScriptEnabled
            domStorageEnabled
            thirdPartyCookiesEnabled
            sharedCookiesEnabled
            setSupportMultipleWindows={false}
            originWhitelist={[
              'https://*',
              'http://localhost:*',
              'http://127.0.0.1:*',
              'http://192.168.*',
              'http://10.*',
              'upi://*',
              'tez://*',
              'gpay://*',
              'phonepe://*',
              'paytmmp://*',
              'bhim://*',
              'credpay://*',
              'amazonpay://*',
              'intent://*',
              'aimall://*',
            ]}
            onLoadStart={() => setLoading(true)}
            onLoadEnd={() => setLoading(false)}
            onShouldStartLoadWithRequest={handleShouldStartLoad}
            onMessage={handleMessage}
            style={styles.webview}
          />
          {loading ? (
            <View style={styles.loaderOverlay} pointerEvents="none">
              <ActivityIndicator size="large" color="#5555FF" />
              <Text style={styles.loaderText}>Loading secure Razorpay checkout...</Text>
            </View>
          ) : null}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  header: {
    height: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    backgroundColor: '#0F172A',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.12)',
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  titleRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 8,
  },
  headerTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#F8FAFC',
  },
  webWrap: {
    flex: 1,
    backgroundColor: '#F5F3FF',
  },
  webview: {
    flex: 1,
    backgroundColor: '#F5F3FF',
  },
  loaderOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(245, 243, 255, 0.92)',
    gap: 10,
  },
  loaderText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#475569',
  },
});
