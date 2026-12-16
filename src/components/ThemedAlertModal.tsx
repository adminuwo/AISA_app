import React, { useEffect, useState } from 'react';
import {
  Alert,
  AlertButton,
  AlertOptions,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { usePathname } from 'expo-router';
import { COLORS } from '../constants/theme';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { AiMallLogo } from './AiMallLogo';
import { AisaLogo } from './AisaLogo';

interface AlertState {
  title: string;
  message?: string;
  buttons: AlertButton[];
  cancelable: boolean;
}

type AlertListener = (state: AlertState) => void;

const originalAlert = Alert.alert.bind(Alert);
let activeListener: AlertListener | null = null;

function isErrorTitle(title: string): boolean {
  const lower = title.toLowerCase();
  return (
    lower.includes('error') ||
    lower.includes('failed') ||
    lower.includes('mismatch') ||
    lower.includes('invalid') ||
    lower.includes('त्रुटि') ||
    lower.includes('त्रुटी') ||
    lower.includes('अमान्य') ||
    lower.includes('अवैध') ||
    lower.includes('خطأ') ||
    lower.includes('erreur') ||
    lower.includes('fehler') ||
    lower.includes('ошибка') ||
    lower.includes('erro')
  );
}

/**
 * Global themed modal host that intercepts Alert.alert across the entire app
 * so every alert matches the AI Mall Light & Dark theme system.
 */
export function ThemedAlertHost() {
  const { colors, isDark } = useTheme();
  const { t } = useLanguage();
  const pathname = usePathname();
  const isMarketplace = pathname === '/marketplace';
  const [alertState, setAlertState] = useState<AlertState | null>(null);

  useEffect(() => {
    activeListener = (next) => setAlertState(next);
    Alert.alert = (
      title: string,
      message?: string,
      buttons?: AlertButton[],
      options?: AlertOptions
    ) => {
      if (!activeListener) {
        originalAlert(title, message, buttons, options);
        return;
      }
      const rawButtons: AlertButton[] =
        buttons && buttons.length > 0 ? buttons : [{ text: 'OK' }];
      const normalizedButtons: AlertButton[] =
        rawButtons.length > 2
          ? [
              ...rawButtons.filter((b) => b.style !== 'cancel'),
              ...rawButtons.filter((b) => b.style === 'cancel'),
            ]
          : rawButtons;
      activeListener({
        title,
        message,
        buttons: normalizedButtons,
        cancelable: options?.cancelable !== false,
      });
    };

    return () => {
      activeListener = null;
      Alert.alert = originalAlert;
    };
  }, []);

  if (!alertState) return null;

  const handlePress = (btn: AlertButton) => {
    setAlertState(null);
    if (btn.onPress) {
      btn.onPress();
    }
  };

  const handleBackdropPress = () => {
    if (!alertState.cancelable) return;
    const cancelBtn = alertState.buttons.find((b) => b.style === 'cancel');
    setAlertState(null);
    if (cancelBtn?.onPress) {
      cancelBtn.onPress();
    }
  };

  const hasError = isErrorTitle(alertState.title);
  const isTwoButtons = alertState.buttons.length === 2;

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={handleBackdropPress}
    >
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={handleBackdropPress} />
        <LinearGradient
          colors={
            isDark
              ? ['rgba(30, 24, 58, 0.88)', 'rgba(20, 16, 42, 0.82)', 'rgba(34, 24, 68, 0.88)']
              : ['rgba(255, 255, 255, 0.90)', 'rgba(245, 243, 255, 0.82)', 'rgba(237, 233, 254, 0.88)']
          }
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          locations={[0, 0.5, 1]}
          style={[
            styles.card,
            {
              borderColor: isDark ? 'rgba(167, 139, 250, 0.35)' : 'rgba(255, 255, 255, 0.78)',
              shadowColor: '#5B21B6',
              shadowOpacity: isDark ? 0.45 : 0.22,
              shadowRadius: 24,
            },
          ]}
        >
              <View style={styles.iconRow}>
                {hasError ? (
                  <View style={styles.errorBadge}>
                    <Ionicons name="alert-circle" size={26} color="#DC2626" />
                  </View>
                ) : isMarketplace ? (
                  <AiMallLogo size={40} />
                ) : (
                  <AisaLogo size={46} />
                )}
              </View>

              <Text style={[styles.title, { color: colors.textDark }]}>{alertState.title}</Text>
              {alertState.message ? (
                <Text style={[styles.message, { color: colors.textMuted }]}>{alertState.message}</Text>
              ) : null}

              <View style={[styles.btnGroup, isTwoButtons && styles.btnRow]}>
                {alertState.buttons.map((btn, idx) => {
                  const isCancel = btn.style === 'cancel';
                  const isDestructive = btn.style === 'destructive';
                  const rawLabel = btn.text;
                  const label = !rawLabel || rawLabel === 'OK' ? t('okBtn') : rawLabel;

                  if (isCancel) {
                    return (
                      <TouchableOpacity
                        key={`${label}-${idx}`}
                        onPress={() => handlePress(btn)}
                        activeOpacity={0.78}
                        style={[
                          styles.secondaryBtn,
                          {
                            backgroundColor: colors.surfaceBg,
                            borderColor: colors.borderLight,
                          },
                          isTwoButtons && styles.flexBtn,
                        ]}
                        accessibilityRole="button"
                      >
                        <Text style={[styles.secondaryBtnText, { color: colors.textMuted }]}>{label}</Text>
                      </TouchableOpacity>
                    );
                  }

                  return (
                    <TouchableOpacity
                      key={`${label}-${idx}`}
                      onPress={() => handlePress(btn)}
                      activeOpacity={0.86}
                      style={[styles.primaryBtnWrap, isTwoButtons && styles.flexBtn]}
                      accessibilityRole="button"
                    >
                      <LinearGradient
                        colors={
                          isDestructive
                            ? ['#EF4444', '#DC2626']
                            : [colors.primary, '#7C3AED']
                        }
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={styles.primaryBtn}
                      >
                        <Text style={styles.primaryBtnText}>{label}</Text>
                      </LinearGradient>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </LinearGradient>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(18, 17, 26, 0.52)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 26,
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 20,
    alignItems: 'center',
    borderWidth: 1.2,
    borderColor: COLORS.suggestionBorder,
    shadowColor: '#3B2FA3',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.22,
    shadowRadius: 24,
    elevation: 12,
  },
  iconRow: {
    marginBottom: 10,
  },
  errorBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FECACA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textDark,
    textAlign: 'center',
    marginBottom: 6,
  },
  message: {
    fontSize: 13.5,
    lineHeight: 20,
    color: COLORS.textMuted,
    textAlign: 'center',
    marginBottom: 18,
  },
  btnGroup: {
    width: '100%',
    gap: 10,
    marginTop: 4,
  },
  btnRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  flexBtn: {
    flex: 1,
  },
  primaryBtnWrap: {
    borderRadius: 14,
    overflow: 'hidden',
  },
  primaryBtn: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  secondaryBtn: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.7)',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
});

