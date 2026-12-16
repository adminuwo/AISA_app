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
import { AisaLogo } from './AisaLogo';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';

interface UploadAnalyzeModalProps {
  visible: boolean;
  onClose: () => void;
  onTakePhoto: () => void;
  onChoosePhoto: () => void;
  onUploadDocument: () => void;
}

export function UploadAnalyzeModal({
  visible,
  onClose,
  onTakePhoto,
  onChoosePhoto,
  onUploadDocument,
}: UploadAnalyzeModalProps) {
  const { t } = useLanguage();
  const { colors, isDark } = useTheme();

  const actions = [
    {
      label: t('takePhoto'),
      icon: 'camera-outline' as const,
      onPress: onTakePhoto,
    },
    {
      label: t('choosePhoto'),
      icon: 'image-outline' as const,
      onPress: onChoosePhoto,
    },
    {
      label: t('uploadDocument'),
      icon: 'document-text-outline' as const,
      onPress: onUploadDocument,
    },
  ];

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
              ? ['rgba(30, 24, 58, 0.90)', 'rgba(20, 16, 42, 0.86)', 'rgba(34, 24, 68, 0.90)']
              : ['rgba(255, 255, 255, 0.92)', 'rgba(245, 243, 255, 0.86)', 'rgba(237, 233, 254, 0.90)']
          }
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          locations={[0, 0.5, 1]}
          style={[
            styles.card,
            {
              borderColor: isDark ? 'rgba(167, 139, 250, 0.35)' : 'rgba(255, 255, 255, 0.8)',
              shadowColor: '#5B21B6',
              shadowOpacity: isDark ? 0.45 : 0.22,
            },
          ]}
        >
          <View style={styles.logoWrap}>
            <AisaLogo size={44} />
          </View>

          <Text style={[styles.title, { color: colors.textDark }]}>
            {t('uploadToAnalyze')}
          </Text>

          <View style={styles.actionsList}>
            {actions.map((item) => (
              <TouchableOpacity
                key={item.label}
                activeOpacity={0.8}
                onPress={() => {
                  onClose();
                  item.onPress();
                }}
                style={[
                  styles.actionBtn,
                  {
                    backgroundColor: isDark
                      ? 'rgba(139, 92, 246, 0.16)'
                      : 'rgba(255, 255, 255, 0.78)',
                    borderColor: isDark
                      ? 'rgba(167, 139, 250, 0.28)'
                      : 'rgba(124, 58, 237, 0.16)',
                  },
                ]}
              >
                <View
                  style={[
                    styles.iconPill,
                    {
                      backgroundColor: isDark
                        ? 'rgba(139, 92, 246, 0.28)'
                        : 'rgba(124, 58, 237, 0.12)',
                    },
                  ]}
                >
                  <Ionicons name={item.icon} size={20} color={colors.primaryText} />
                </View>
                <Text style={[styles.actionLabel, { color: colors.textDark }]}>
                  {item.label}
                </Text>
                <Ionicons name="chevron-forward" size={16} color={colors.textSubtle} />
              </TouchableOpacity>
            ))}
          </View>

          <TouchableOpacity
            onPress={onClose}
            activeOpacity={0.78}
            style={[
              styles.cancelBtn,
              {
                backgroundColor: isDark
                  ? 'rgba(255, 255, 255, 0.08)'
                  : 'rgba(15, 23, 42, 0.06)',
              },
            ]}
          >
            <Text style={[styles.cancelText, { color: colors.textMuted }]}>
              {t('cancel')}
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
    backgroundColor: 'rgba(15, 10, 32, 0.48)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
    maxWidth: 330,
    borderRadius: 26,
    paddingTop: 22,
    paddingBottom: 18,
    paddingHorizontal: 18,
    alignItems: 'center',
    borderWidth: 1.2,
    shadowOffset: { width: 0, height: 12 },
    shadowRadius: 24,
    elevation: 14,
  },
  logoWrap: {
    marginBottom: 8,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.2,
    marginBottom: 16,
  },
  actionsList: {
    width: '100%',
    gap: 10,
    marginBottom: 14,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  iconPill: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: '700',
  },
  cancelBtn: {
    width: '100%',
    paddingVertical: 11,
    borderRadius: 14,
    alignItems: 'center',
  },
  cancelText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
