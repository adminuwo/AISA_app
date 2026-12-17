import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  PanResponder,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useAuth } from '../context/AuthContext';
import { ThemePalette, useTheme } from '../context/ThemeContext';
import {
  getNotifications,
  markNotificationRead,
} from '../services/userWorkspaceApi';
import {
  getStoredSeenNotificationIds,
  setStoredSeenNotificationIds,
} from '../services/secureStorage';
import {
  configureSystemNotifications,
  presentLocalHeadsUpNotification,
  registerDeviceForPushNotifications,
  subscribeSystemNotificationListeners,
} from '../services/pushNotifications';
import { AisaLogo } from './AisaLogo';

export interface FloatingNotificationPayload {
  id?: string;
  title: string;
  body: string;
  type?: string;
  onPress?: () => void;
}

type FloatingListener = (payload: FloatingNotificationPayload) => void;

let activeListener: FloatingListener | null = null;
let activeHideBanner: (() => void) | null = null;

function setActiveHideBanner(fn: (() => void) | null): void {
  activeHideBanner = fn;
}

function invokeActiveHideBanner(): void {
  activeHideBanner?.();
}

/**
 * Triggers a floating heads-up notification banner at the top of the screen.
 */
export function showFloatingNotification(
  payload: FloatingNotificationPayload
): void {
  activeListener?.(payload);
}

function getTypeStyle(
  type: string | undefined,
  colors: ThemePalette
): {
  icon: keyof typeof Ionicons.glyphMap;
  bg: string;
  color: string;
} {
  switch (type) {
    case 'success':
      return {
        icon: 'checkmark-circle-outline',
        bg: colors.isDark ? 'rgba(16, 185, 129, 0.2)' : '#DCFCE7',
        color: colors.isDark ? '#34D399' : '#10B981',
      };
    case 'warning':
      return {
        icon: 'warning-outline',
        bg: colors.isDark ? 'rgba(245, 158, 11, 0.2)' : '#FEF3C7',
        color: colors.isDark ? '#FBBF24' : '#F59E0B',
      };
    case 'error':
      return {
        icon: 'alert-circle-outline',
        bg: colors.isDark ? 'rgba(239, 68, 68, 0.2)' : '#FEE2E2',
        color: colors.isDark ? '#F87171' : '#EF4444',
      };
    default:
      return {
        icon: 'notifications-outline',
        bg: colors.pillBg,
        color: colors.primaryText,
      };
  }
}

/**
 * Global floating heads-up notification banner that polls for new unread
 * backend notifications and slides in cleanly over any active screen.
 */
export function FloatingNotificationHost() {
  const insets = useSafeAreaInsets();
  const { isAuthenticated } = useAuth();
  const { colors } = useTheme();
  const [current, setCurrent] = useState<FloatingNotificationPayload | null>(null);

  const [translateY] = useState(() => new Animated.Value(-140));
  const [opacity] = useState(() => new Animated.Value(0));
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const seenLoadedRef = useRef(false);
  const currentRef = useRef<FloatingNotificationPayload | null>(null);

  useEffect(() => {
    currentRef.current = current;
  }, [current]);

  const clearDismissTimer = useCallback(() => {
    if (dismissTimerRef.current) {
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
  }, []);

  const hideBanner = useCallback(() => {
    clearDismissTimer();
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: -140,
        duration: 210,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true,
      }),
    ]).start(() => {
      setCurrent(null);
    });
  }, [clearDismissTimer, opacity, translateY]);

  const presentBanner = useCallback(
    (payload: FloatingNotificationPayload) => {
      clearDismissTimer();
      setCurrent(payload);
      translateY.setValue(-140);
      opacity.setValue(0);

      Animated.parallel([
        Animated.spring(translateY, {
          toValue: 0,
          friction: 8,
          tension: 70,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start();

      dismissTimerRef.current = setTimeout(() => {
        hideBanner();
      }, 4500);
    },
    [clearDismissTimer, hideBanner, opacity, translateY]
  );

  useEffect(() => {
    activeListener = presentBanner;
    return () => {
      activeListener = null;
      clearDismissTimer();
    };
  }, [clearDismissTimer, presentBanner]);

  const checkNewNotifications = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      if (!seenLoadedRef.current) {
        const storedIds = await getStoredSeenNotificationIds();
        seenIdsRef.current = new Set(storedIds);
        seenLoadedRef.current = true;
      }

      const list = await getNotifications();
      if (!Array.isArray(list) || list.length === 0) return;

      const unseenUnread = list.filter((n) => {
        const id = n._id || n.id;
        const isRead = Boolean(n.read ?? n.isRead);
        return Boolean(id) && !isRead && !seenIdsRef.current.has(id as string);
      });

      if (unseenUnread.length === 0) return;

      unseenUnread.forEach((n) => {
        const id = n._id || n.id;
        if (id) seenIdsRef.current.add(id);
      });
      void setStoredSeenNotificationIds(Array.from(seenIdsRef.current));

      const latest = unseenUnread[0];
      const latestId = latest._id || latest.id;
      const payload = {
        id: latestId,
        title: latest.title || 'New Notification',
        body: latest.message || latest.body || '',
        type: latest.type,
      };
      if (AppState.currentState === 'active') {
        presentBanner(payload);
      } else {
        void presentLocalHeadsUpNotification(payload);
      }
    } catch {
      // Non-blocking background notification check
    }
  }, [isAuthenticated, presentBanner]);

  useEffect(() => {
    void configureSystemNotifications();
    const unsub = subscribeSystemNotificationListeners({
      onTapNotification: (notifId) => {
        if (notifId && isAuthenticated) {
          void markNotificationRead(notifId).catch(() => {});
        }
        router.push('/notifications');
      },
    });
    return unsub;
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) {
      seenIdsRef.current.clear();
      seenLoadedRef.current = false;
      return;
    }

    void registerDeviceForPushNotifications();
    void checkNewNotifications();
    const interval = setInterval(() => {
      if (AppState.currentState === 'active') {
        void checkNewNotifications();
      }
    }, 15000);

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void checkNewNotifications();
      }
    });

    return () => {
      clearInterval(interval);
      appStateSub.remove();
    };
  }, [checkNewNotifications, isAuthenticated]);

  useEffect(() => {
    setActiveHideBanner(hideBanner);
    return () => {
      setActiveHideBanner(null);
    };
  }, [hideBanner]);

  const [panResponder] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponder: (_evt, gesture) => gesture.dy < -6,
      onPanResponderMove: (_evt, gesture) => {
        if (gesture.dy < 0) {
          translateY.setValue(gesture.dy);
        }
      },
      onPanResponderRelease: (_evt, gesture) => {
        if (gesture.dy < -24 || gesture.vy < -0.4) {
          invokeActiveHideBanner();
        } else {
          Animated.spring(translateY, {
            toValue: 0,
            useNativeDriver: true,
          }).start();
        }
      },
    })
  );

  if (!current) return null;

  const badge = getTypeStyle(current.type, colors);

  const handlePress = () => {
    const item = currentRef.current;
    hideBanner();
    if (item?.id && isAuthenticated) {
      void markNotificationRead(item.id).catch(() => {});
    }
    if (item?.onPress) {
      item.onPress();
    } else {
      router.push('/notifications');
    }
  };

  return (
    <Animated.View
      {...panResponder.panHandlers}
      style={[
        styles.wrapper,
        {
          top: Math.max(insets.top, 10) + 6,
          opacity,
          transform: [{ translateY }],
        },
      ]}
      pointerEvents="box-none"
    >
      <TouchableOpacity
        activeOpacity={0.92}
        onPress={handlePress}
        style={styles.touchCard}
        accessibilityRole="button"
        accessibilityLabel={`${current.title}. ${current.body}`}
      >
        <LinearGradient
          colors={colors.modalGradient}
          locations={[0, 0.5, 1]}
          style={[styles.card, { borderColor: colors.suggestionBorder }]}
        >
          <View style={styles.leftBadgeWrap}>
            {current.type ? (
              <View style={[styles.typeBadge, { backgroundColor: badge.bg }]}>
                <Ionicons name={badge.icon} size={20} color={badge.color} />
              </View>
            ) : (
              <AisaLogo size={34} />
            )}
          </View>

          <View style={styles.textCol}>
            <Text
              style={[styles.title, { color: colors.textDark }]}
              numberOfLines={1}
            >
              {current.title}
            </Text>
            {current.body ? (
              <Text
                style={[styles.body, { color: colors.textMuted }]}
                numberOfLines={2}
              >
                {current.body}
              </Text>
            ) : null}
          </View>

          <TouchableOpacity
            onPress={hideBanner}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            style={styles.closeBtn}
            accessibilityRole="button"
            accessibilityLabel="Dismiss notification"
          >
            <Ionicons name="close" size={17} color={colors.textSubtle} />
          </TouchableOpacity>
        </LinearGradient>
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 14,
    right: 14,
    zIndex: 9999,
    alignItems: 'center',
  },
  touchCard: {
    width: '100%',
    maxWidth: 520,
  },
  card: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1.2,
    shadowColor: '#3B2FA3',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.22,
    shadowRadius: 18,
    elevation: 14,
  },
  leftBadgeWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeBadge: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textCol: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 14,
    fontWeight: '700',
  },
  body: {
    fontSize: 12.5,
    lineHeight: 17,
  },
  closeBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
