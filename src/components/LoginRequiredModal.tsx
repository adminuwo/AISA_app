import React from 'react';
import {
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

interface LoginRequiredModalProps {
  visible: boolean;
  actionLabel?: string;
  onClose: () => void;
  onSignIn: () => void;
}

/**
 * Themed modal prompting guest users to sign in before using gated features.
 */
export function LoginRequiredModal({
  visible,
  actionLabel = 'continue',
  onClose,
  onSignIn,
}: LoginRequiredModalProps) {
  const { colors, isDark } = useTheme();
  const { t } = useLanguage();
  const pathname = usePathname();
  const isMarketplace = pathname === '/marketplace';
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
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
              <TouchableOpacity
                onPress={onClose}
                style={[styles.closeBtn, { backgroundColor: colors.backBtnBg }]}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                accessibilityRole="button"
                accessibilityLabel="Close"
              >
                <Ionicons name="close" size={18} color={colors.textMuted} />
              </TouchableOpacity>

              <View style={styles.logoWrap}>
                {isMarketplace ? <AiMallLogo size={46} /> : <AisaLogo size={52} />}
              </View>

              <Text style={[styles.title, { color: colors.textDark }]}>
                {t('signInModalTitle')}
              </Text>
              <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                {t('signInModalSubtitle')}
              </Text>

              <TouchableOpacity
                onPress={onSignIn}
                activeOpacity={0.88}
                style={styles.primaryBtnWrap}
                accessibilityRole="button"
                accessibilityLabel="Sign In"
              >
                <LinearGradient
                  colors={[colors.primary, '#7C3AED']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.primaryBtn}
                >
                  <Ionicons name="log-in-outline" size={18} color="#FFFFFF" />
                  <Text style={styles.primaryBtnText}>{t('signIn')}</Text>
                </LinearGradient>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={onClose}
                activeOpacity={0.75}
                style={[
                  styles.secondaryBtn,
                  { backgroundColor: colors.surfaceBg, borderColor: colors.borderLight },
                ]}
                accessibilityRole="button"
                accessibilityLabel="Maybe Later"
              >
                <Text style={[styles.secondaryBtnText, { color: colors.textMuted }]}>
                  {t('maybeLater')}
                </Text>
              </TouchableOpacity>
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
    paddingTop: 24,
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
  closeBtn: {
    position: 'absolute',
    top: 14,
    right: 14,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoWrap: {
    marginBottom: 14,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.textDark,
    marginBottom: 8,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13.5,
    lineHeight: 20,
    color: COLORS.textMuted,
    textAlign: 'center',
    marginBottom: 20,
  },
  primaryBtnWrap: {
    width: '100%',
    borderRadius: 16,
    overflow: 'hidden',
    marginBottom: 10,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
  },
  primaryBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  secondaryBtn: {
    width: '100%',
    paddingVertical: 11,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.55)',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  secondaryBtnText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
});

