import React, { ComponentRef, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Constants from 'expo-constants';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { router } from 'expo-router';
import { AisaLogo } from '../components/AisaLogo';
import { AiProfileSettingsCard } from '../components/AiProfileSettingsCard';
import { SavedMemoriesSettingsCard } from '../components/SavedMemoriesSettingsCard';
import { AppTextInput as TextInput } from '../components/AppTextInput';
import { ensureDeviceFolderPermission } from '../components/DeviceFolderPermissionModal';
import { LegalPoliciesModal } from '../components/LegalPoliciesModal';
import { COUNTRY_REGIONS, LANGUAGE_OPTIONS } from '../constants/i18n';
import { COLORS } from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { AppThemeName, useTheme } from '../context/ThemeContext';
import { resolveAssetUrl, resolveUserAvatarUrl } from '../services/apiClient';
import { setStoredRememberedEmail } from '../services/secureStorage';
import { getCurrentDeviceLabel } from '../utils/deviceInfo';
import { dismissKeyboardOnOutsideTap, useKeyboardHeight } from '../utils/keyboardDismiss';
import {
  AISA_NEURAL_VOICES,
  detectMatchingPresetId,
  DeviceVoiceOption,
  formatVoicePreferenceSummary,
  getNeuralVoiceById,
  getSamplePhraseForLanguage,
  getSpeechModule,
  loadDeviceVoices,
  VOICE_PITCH_OPTIONS,
  VOICE_PRESETS,
  VOICE_SPEED_OPTIONS,
} from '../utils/voiceSettings';
import { voiceApi } from '../services/aiMallApi';
import {
  ActiveDeviceSession,
  changeMyPassword,
  deleteMyAccount,
  getActiveSessions,
  getUserProfile,
  revokeDeviceSession,
  updatePersonalizations,
  updateUserProfile,
  uploadUserAvatar,
} from '../services/userWorkspaceApi';

function formatDeviceLastSeen(iso?: string, isCurrent?: boolean): string {
  if (isCurrent) return 'Active Now';
  if (!iso) return 'Active';
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts) || ts <= 0) return 'Active';
  const diffMs = Math.max(0, Date.now() - ts);
  const mins = Math.floor(diffMs / 60000);
  if (mins < 2) return 'Active Now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString();
}

function getDeviceIconName(
  device: ActiveDeviceSession
): 'laptop-outline' | 'phone-portrait-outline' {
  const fp = (device.fingerprint || '').toLowerCase();
  const label = (device.label || '').toLowerCase();
  if (
    fp.startsWith('aimall-web-') ||
    /\b(web|browser|windows|mac|linux|desktop|laptop|chrome|firefox|safari)\b/.test(
      label
    )
  ) {
    return 'laptop-outline';
  }
  return 'phone-portrait-outline';
}

/**
 * Profile & Account Security screen styled in AI Mall's Light & Dark theme system.
 */
export default function ProfileScreen() {
  const { user, isAuthenticated, isBootstrapping, updateLocalUser, logout } = useAuth();
  useEffect(() => {
    if (!isBootstrapping && !isAuthenticated) {
      router.replace('/login');
    }
  }, [isAuthenticated, isBootstrapping]);
  const { themeName, colors, setThemeName } = useTheme();
  const {
    country,
    language,
    regionalLanguages,
    allLanguages,
    voicePref,
    setVoicePref,
    setCountryByCode,
    setLanguageByCode,
    t,
  } = useLanguage();
  const [name, setName] = useState(user?.name || 'Guest');
  const [email, setEmail] = useState(user?.email || 'Not signed in');
  const [avatarUrl, setAvatarUrl] = useState<string | undefined>(
    resolveUserAvatarUrl(user?.avatar) ?? undefined
  );
  const [displayNameInput, setDisplayNameInput] = useState(user?.name || '');
  const [saveHistory, setSaveHistory] = useState(
    user?.personalizations?.saveHistory !== false
  );

  const [savingName, setSavingName] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const [showActiveSessions, setShowActiveSessions] = useState(false);
  const [countryModalVisible, setCountryModalVisible] = useState(false);
  const [countrySearch, setCountrySearch] = useState('');
  const [languageModalVisible, setLanguageModalVisible] = useState(false);
  const [showAllLangsInPicker, setShowAllLangsInPicker] = useState(false);
  const [voiceModalVisible, setVoiceModalVisible] = useState(false);
  const [deviceVoices, setDeviceVoices] = useState<DeviceVoiceOption[]>([]);
  const [loadingVoices, setLoadingVoices] = useState(false);
  const [showAllDeviceVoices, setShowAllDeviceVoices] = useState(false);
  const [isTestingVoice, setIsTestingVoice] = useState(false);
  const [previewingVoiceId, setPreviewingVoiceId] = useState<string | null>(null);
  const [loadingPreviewVoiceId, setLoadingPreviewVoiceId] = useState<string | null>(null);
  const previewSeqRef = useRef(0);
  const webPreviewAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewPlayer = useAudioPlayer(null);
  const previewPlayerStatus = useAudioPlayerStatus(previewPlayer);
  const keyboardHeight = useKeyboardHeight();
  const changePwScrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

  const selectedNeuralVoice = getNeuralVoiceById(
    voicePref.voiceId || String(user?.personalizations?.voiceId || '')
  );

  const stopNeuralPreview = () => {
    previewSeqRef.current += 1;
    setPreviewingVoiceId(null);
    setLoadingPreviewVoiceId(null);
    setIsTestingVoice(false);
    try {
      previewPlayer.pause();
    } catch {
      // Ignore
    }
    if (webPreviewAudioRef.current) {
      webPreviewAudioRef.current.pause();
      webPreviewAudioRef.current = null;
    }
    const speech = getSpeechModule();
    void speech?.stop().catch(() => {});
    if (Platform.OS === 'web' && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  };

  useEffect(() => {
    if (!previewPlayerStatus.didJustFinish) return;
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      setPreviewingVoiceId(null);
      setIsTestingVoice(false);
    });
    return () => {
      cancelled = true;
    };
  }, [previewPlayerStatus.didJustFinish]);

  const handleSelectNeuralVoice = async (voiceId: string) => {
    const v = getNeuralVoiceById(voiceId);
    await setVoicePref({ voiceId: v.id, voiceName: v.name });
    updateLocalUser({
      personalizations: { ...(user?.personalizations || {}), voiceId: v.id },
    });
    if (isAuthenticated) {
      try {
        await updatePersonalizations({ voiceId: v.id });
      } catch {
        // Non-blocking sync
      }
    }
  };

  const handlePreviewNeuralVoice = async (voiceId: string) => {
    if (previewingVoiceId === voiceId || loadingPreviewVoiceId === voiceId) {
      stopNeuralPreview();
      return;
    }
    stopNeuralPreview();
    const seq = previewSeqRef.current;
    const v = getNeuralVoiceById(voiceId);
    const sample =
      language.code === 'en'
        ? `Hi, I am ${v.name}, your AISA voice assistant. How can I help you today?`
        : getSamplePhraseForLanguage(language.code);

    setLoadingPreviewVoiceId(v.id);
    setIsTestingVoice(true);
    try {
      const dataUri = await voiceApi.synthesizeSpeechDataUri(
        sample,
        language.ttsLocale || 'en-IN',
        {
          voiceId: v.id,
          rate: voicePref.rate || 1.0,
          pitch: voicePref.pitch || 1.0,
          preview: true,
        }
      );
      if (previewSeqRef.current !== seq) return;
      setLoadingPreviewVoiceId(null);
      setPreviewingVoiceId(v.id);

      if (Platform.OS === 'web' && typeof Audio !== 'undefined') {
        const audio = new Audio(dataUri);
        webPreviewAudioRef.current = audio;
        audio.onended = () => {
          if (previewSeqRef.current === seq) {
            setPreviewingVoiceId(null);
            setIsTestingVoice(false);
          }
        };
        audio.onerror = () => {
          if (previewSeqRef.current === seq) {
            setPreviewingVoiceId(null);
            setIsTestingVoice(false);
          }
        };
        await audio.play();
        return;
      }

      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
      }).catch(() => {});
      if (previewSeqRef.current !== seq) return;
      previewPlayer.replace({ uri: dataUri });
      previewPlayer.play();
      return;
    } catch {
      if (previewSeqRef.current !== seq) return;
      setLoadingPreviewVoiceId(null);
      setPreviewingVoiceId(null);
      setIsTestingVoice(false);
    }
  };

  useEffect(() => {
    return () => {
      const speech = getSpeechModule();
      void speech?.stop().catch(() => {});
    };
  }, []);
  const [activeSessions, setActiveSessions] = useState<ActiveDeviceSession[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [revokingFingerprint, setRevokingFingerprint] = useState<string | null>(null);
  const [legalModalVisible, setLegalModalVisible] = useState(false);
  const [aboutModalVisible, setAboutModalVisible] = useState(false);
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [deleteConfirmEmail, setDeleteConfirmEmail] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [changePwVisible, setChangePwVisible] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  const profileSyncKey = `${user?.name || ''}|${user?.email || ''}|${user?.avatar || ''}`;
  const [prevProfileSyncKey, setPrevProfileSyncKey] = useState(profileSyncKey);
  if (profileSyncKey !== prevProfileSyncKey) {
    setPrevProfileSyncKey(profileSyncKey);
    setName(user?.name || 'Guest');
    setDisplayNameInput(user?.name || '');
    setEmail(user?.email || 'Not signed in');
    setAvatarUrl(resolveUserAvatarUrl(user?.avatar) ?? undefined);
  }

  const loadActiveSessions = async () => {
    if (!isAuthenticated) {
      setActiveSessions([]);
      setSessionsError(null);
      return;
    }
    try {
      setLoadingSessions(true);
      setSessionsError(null);
      const list = await getActiveSessions();
      setActiveSessions(list);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to load active devices.';
      setSessionsError(msg);
      if (activeSessions.length === 0) {
        setActiveSessions([
          {
            fingerprint: 'local-current',
            label: getCurrentDeviceLabel(),
            lastSeen: new Date().toISOString(),
            isActive: true,
            isCurrent: true,
          },
        ]);
      }
    } finally {
      setLoadingSessions(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    if (!isAuthenticated) {
      void Promise.resolve().then(() => {
        if (!cancelled) setActiveSessions([]);
      });
      return () => {
        cancelled = true;
      };
    }
    void Promise.resolve().then(() => {
      if (!cancelled) void loadActiveSessions();
    });
    (async () => {
      try {
        const profile = await getUserProfile();
        if (profile.name) {
          setName(profile.name);
          setDisplayNameInput(profile.name);
        }
        if (profile.email) setEmail(profile.email);
        const resolvedAvatar = resolveUserAvatarUrl(profile.avatar) ?? undefined;
        setAvatarUrl(resolvedAvatar);
        updateLocalUser({ avatar: resolvedAvatar });
        if (typeof profile.personalizations?.saveHistory === 'boolean') {
          setSaveHistory(profile.personalizations.saveHistory);
        }
        if (typeof profile.personalizations?.voiceId === 'string' && profile.personalizations.voiceId.trim()) {
          const syncedVoice = getNeuralVoiceById(profile.personalizations.voiceId);
          void setVoicePref({ voiceId: syncedVoice.id, voiceName: syncedVoice.name });
        }
        const savedTheme = profile.personalizations?.theme;
        if (savedTheme === 'Dark') {
          setThemeName('Dark');
        } else if (savedTheme === 'Light' || savedTheme === 'Lavender') {
          setThemeName('Light');
        }
      } catch {
        // Keep local auth state if profile fetch fails
      }
    })();
  }, [isAuthenticated]);

  const handleRemoveAvatar = () => {
    if (!avatarUrl) {
      Alert.alert(t('noPhotoTitle'), t('noPhotoMsg'));
      return;
    }
    Alert.alert(t('removePhotoTitle'), t('removePhotoMsg'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('removePhoto'),
        style: 'destructive',
        onPress: async () => {
          setAvatarUrl(undefined);
          updateLocalUser({ avatar: undefined });
          if (isAuthenticated) {
            try {
              await updateUserProfile({ avatar: '' });
            } catch {
              // Non-blocking
            }
          }
        },
      },
    ]);
  };

  const processSelectedPhoto = async (result: ImagePicker.ImagePickerResult) => {
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    setAvatarUrl(asset.uri);
    if (!isAuthenticated || !asset.base64) return;

    try {
      setUploadingAvatar(true);
      const dataUri = `data:${asset.mimeType || 'image/jpeg'};base64,${asset.base64}`;
      const uploadedUrl = await uploadUserAvatar(dataUri);
      if (uploadedUrl) {
        setAvatarUrl(uploadedUrl);
        updateLocalUser({ avatar: uploadedUrl });
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to upload profile photo.';
      Alert.alert('Upload Error', msg);
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleChangePhoto = () => {
    if (!isAuthenticated) {
      Alert.alert(t('loginRequiredTitle'), t('loginRequiredPhoto'), [
        { text: t('cancel'), style: 'cancel' },
        { text: t('signIn'), onPress: () => router.push('/login') },
      ]);
      return;
    }

    Alert.alert(t('profilePhotoTitle'), t('profilePhotoMsg'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('takePhoto'),
        onPress: async () => {
          const perm = await ImagePicker.requestCameraPermissionsAsync();
          if (!perm.granted) {
            Alert.alert(t('permRequiredTitle'), t('cameraPermMsg'));
            return;
          }
          const result = await ImagePicker.launchCameraAsync({
            mediaTypes: ['images'],
            allowsEditing: true,
            aspect: [1, 1],
            quality: 0.7,
            base64: true,
          });
          await processSelectedPhoto(result);
        },
      },
      {
        text: t('choosePhoto'),
        onPress: async () => {
          const folderAllowed = await ensureDeviceFolderPermission();
          if (!folderAllowed) return;
          const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
          if (!perm.granted) {
            Alert.alert(t('permRequiredTitle'), t('galleryPermMsg'));
            return;
          }
          const result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            allowsEditing: true,
            aspect: [1, 1],
            quality: 0.7,
            base64: true,
          });
          await processSelectedPhoto(result);
        },
      },
    ]);
  };

  const handleSaveDisplayName = async () => {
    const trimmed = displayNameInput.trim();
    if (!trimmed) {
      Alert.alert(t('invalidNameTitle'), t('invalidNameMsg'));
      return;
    }
    setName(trimmed);
    updateLocalUser({ name: trimmed });

    if (!isAuthenticated) {
      Alert.alert(t('savedLocallyTitle'), t('displayNameUpdatedMsg'));
      return;
    }

    try {
      setSavingName(true);
      await updateUserProfile({ name: trimmed });
      Alert.alert(t('savedTitle'), t('displayNameSavedMsg'));
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not update display name.';
      Alert.alert('Save Error', msg);
    } finally {
      setSavingName(false);
    }
  };

  const handleSubmitChangePassword = async () => {
    if (!currentPassword.trim() || !newPassword.trim()) {
      Alert.alert(t('missingFieldsTitle'), t('fillPasswordsMsg'));
      return;
    }
    if (newPassword.length < 6) {
      Alert.alert(t('invalidPasswordTitle'), t('passwordMin6Msg'));
      return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert(t('mismatchTitle'), t('passwordMismatchMsg'));
      return;
    }
    try {
      setSavingPassword(true);
      const msg = await changeMyPassword({
        currentPassword,
        newPassword,
      });
      setChangePwVisible(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      Alert.alert(t('successTitle'), msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to change password.';
      Alert.alert('Password Error', msg);
    } finally {
      setSavingPassword(false);
    }
  };

  const handleActiveSessionsPress = () => {
    setShowActiveSessions((prev) => {
      const next = !prev;
      if (next && isAuthenticated) {
        void loadActiveSessions();
      }
      return next;
    });
  };

  const handleRevokeDevice = (device: ActiveDeviceSession) => {
    if (device.isCurrent) {
      setShowActiveSessions(false);
      handleLogOut();
      return;
    }
    Alert.alert(
      t('logOutDeviceTitle'),
      `${device.label} — ${t('logOutDeviceMsgPrefix')}`,
      [
        { text: t('cancel'), style: 'cancel' },
        {
          text: t('logOut'),
          style: 'destructive',
          onPress: async () => {
            try {
              setRevokingFingerprint(device.fingerprint);
              const updated = await revokeDeviceSession(device.fingerprint);
              if (updated.length > 0) {
                setActiveSessions(updated);
              } else {
                setActiveSessions((prev) =>
                  prev.filter((d) => d.fingerprint !== device.fingerprint)
                );
              }
            } catch (err) {
              const msg =
                err instanceof Error
                  ? err.message
                  : 'Remote device logout is not supported on this server yet.';
              Alert.alert('Unable to Log Out Device', msg);
            } finally {
              setRevokingFingerprint(null);
            }
          },
        },
      ]
    );
  };

  const handleToggleHistory = async (nextValue: boolean) => {
    setSaveHistory(nextValue);
    updateLocalUser({
      personalizations: {
        ...(user?.personalizations || {}),
        saveHistory: nextValue,
      },
    });
    if (isAuthenticated) {
      try {
        await updatePersonalizations({ saveHistory: nextValue });
      } catch {
        // Non-blocking personalization sync
      }
    }
  };

  const handleThemeSelect = () => {
    const applyTheme = async (next: AppThemeName) => {
      setThemeName(next);
      updateLocalUser({
        personalizations: { ...(user?.personalizations || {}), theme: next },
      });
      if (isAuthenticated) {
        try {
          await updatePersonalizations({ theme: next });
        } catch {
          // Non-blocking theme sync
        }
      }
    };

    Alert.alert(
      t('appThemeTitle'),
      `${t('appThemeCurrentPrefix')} ${themeName === 'Dark' ? t('themeDark') : t('themeLight')}. ${t('appThemeChooseSuffix')}`,
      [
        { text: t('cancel'), style: 'cancel' },
        { text: t('themeLight'), onPress: () => void applyTheme('Light') },
        { text: t('themeDark'), onPress: () => void applyTheme('Dark') },
      ]
    );
  };

  const handlePrivacySecurity = () => {
    setLegalModalVisible(true);
  };

  const handleAbout = () => {
    setAboutModalVisible(true);
  };

  const handleLogOut = () => {
    if (!isAuthenticated) {
      router.push('/login');
      return;
    }
    Alert.alert(t('signOutConfirmTitle'), t('signOutConfirmMsg'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('logOut'),
        style: 'destructive',
        onPress: () => {
          logout();
          router.replace('/login');
        },
      },
    ]);
  };

  const handleDeleteAccount = () => {
    if (!isAuthenticated) {
      Alert.alert(t('loginRequiredTitle'), t('loginRequiredManageAccount'), [
        { text: t('cancel'), style: 'cancel' },
        { text: t('signIn'), onPress: () => router.push('/login') },
      ]);
      return;
    }

    setDeleteConfirmEmail('');
    setDeleteModalVisible(true);
  };

  const isDeleteConfirmed =
    deleteConfirmEmail.trim().toLowerCase() === 'delete';

  const handleConfirmDeleteAccount = async () => {
    if (!isDeleteConfirmed || deletingAccount) return;
    try {
      setDeletingAccount(true);
      await deleteMyAccount();
      await setStoredRememberedEmail(null);
      setDeleteModalVisible(false);
      logout();
      router.replace('/login');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to delete account.';
      Alert.alert('Delete Error', msg);
    } finally {
      setDeletingAccount(false);
    }
  };

  return (
    <LinearGradient
      colors={[colors.bgTop, colors.bgMid, colors.bgBottom]}
      locations={[0, 0.55, 1]}
      style={styles.gradient}
    >
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingBottom: 24 + (Platform.OS === 'android' ? keyboardHeight : 0),
            },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          {/* Top Header */}
          <View style={styles.topBar}>
            <TouchableOpacity
              onPress={() => router.back()}
              style={[styles.backBtn, { backgroundColor: colors.backBtnBg }]}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityRole="button"
              accessibilityLabel="Go back"
            >
              <Ionicons name="arrow-back" size={20} color={colors.textDark} />
            </TouchableOpacity>
            <Text style={[styles.screenTitle, { color: colors.textDark }]}>
              {t('profileSettings')}
            </Text>
            <View style={styles.headerSpacer} />
          </View>

          {/* Hero Profile Card */}
          <LinearGradient
            colors={colors.modalGradient}
            locations={[0, 0.5, 1]}
            style={[styles.heroCard, { borderColor: colors.suggestionBorder }]}
          >
            <TouchableOpacity
              onPress={handleChangePhoto}
              activeOpacity={0.86}
              style={styles.avatarWrap}
              accessibilityRole="button"
              accessibilityLabel="Change profile photo"
            >
              {avatarUrl ? (
                <Image
                  source={{ uri: resolveAssetUrl(avatarUrl) || avatarUrl }}
                  style={styles.avatarImage}
                  onError={() => setAvatarUrl(undefined)}
                />
              ) : (
                <LinearGradient
                  colors={[colors.primary, '#7C3AED']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.avatarFallback}
                >
                  <Text style={styles.avatarInitial}>
                    {name.charAt(0).toUpperCase()}
                  </Text>
                </LinearGradient>
              )}

              {uploadingAvatar ? (
                <View style={styles.avatarLoadingOverlay}>
                  <ActivityIndicator size="small" color="#FFFFFF" />
                </View>
              ) : null}

              <View style={styles.cameraBadge}>
                <Ionicons name="camera" size={14} color="#FFFFFF" />
              </View>
            </TouchableOpacity>

            <View style={styles.nameRow}>
              <Text style={[styles.heroName, { color: colors.textDark }]}>{name}</Text>
              {isAuthenticated ? (
                <Ionicons name="checkmark-circle" size={18} color={colors.primary} />
              ) : null}
            </View>

            <View
              style={[
                styles.emailPill,
                {
                  backgroundColor: colors.surfaceBg,
                  borderColor: colors.borderLight,
                },
              ]}
            >
              <Ionicons name="mail-outline" size={13} color={colors.primaryText} />
              <Text
                style={[styles.emailPillText, { color: colors.textMuted }]}
                numberOfLines={1}
              >
                {email}
              </Text>
            </View>

            <View style={styles.heroActionsRow}>
              <TouchableOpacity
                onPress={handleRemoveAvatar}
                activeOpacity={0.82}
                style={[
                  styles.removeBtn,
                  colors.isDark && {
                    backgroundColor: 'rgba(239, 68, 68, 0.14)',
                    borderColor: 'rgba(239, 68, 68, 0.35)',
                  },
                ]}
              >
                <Ionicons name="trash-outline" size={15} color="#DC2626" />
                <Text style={styles.removeBtnText}>{t('removeBtnUpper')}</Text>
              </TouchableOpacity>
            </View>
          </LinearGradient>

          {/* Display Name Card */}
          <View
            style={[
              styles.card,
              { backgroundColor: colors.cardBg, borderColor: colors.cardBorder },
            ]}
          >
            <View style={styles.displayNameHeader}>
              <View style={[styles.sectionIconBox, { backgroundColor: colors.pillBg }]}>
                <Ionicons name="person-add-outline" size={18} color={colors.primaryText} />
              </View>
              <View style={styles.flex}>
                <Text style={[styles.displayNameTitle, { color: colors.textDark }]}>
                  {t('displayNameHeaderUpper')}
                </Text>
              </View>
            </View>

            <View style={styles.displayNameRow}>
              <View
                style={[
                  styles.displayNameInputWrap,
                  {
                    backgroundColor: colors.surfaceBg,
                    borderColor: colors.borderLight,
                  },
                ]}
              >
                <Ionicons name="person-outline" size={16} color={colors.primaryText} />
                <TextInput
                  value={displayNameInput}
                  onChangeText={setDisplayNameInput}
                  placeholder={t('displayNamePlaceholder')}
                  placeholderTextColor={colors.textSubtle}
                  style={[styles.displayNameInput, { color: colors.textDark }]}
                />
              </View>

              <TouchableOpacity
                onPress={handleSaveDisplayName}
                disabled={savingName}
                activeOpacity={0.86}
                style={styles.saveBtnWrap}
              >
                <LinearGradient
                  colors={[colors.primary, '#7C3AED']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.saveBtn}
                >
                  {savingName ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Ionicons name="checkmark" size={15} color="#FFFFFF" />
                      <Text style={styles.saveBtnText}>{t('save')}</Text>
                    </>
                  )}
                </LinearGradient>
              </TouchableOpacity>
            </View>
          </View>

          {/* Account Security Section */}
          <View style={styles.sectionHeaderBlock}>
            <View style={styles.sectionHeaderRow}>
              <Ionicons name="shield-outline" size={18} color={colors.primaryText} />
              <Text style={[styles.sectionHeading, { color: colors.textDark }]}>
                {t('accountSecurity')}
              </Text>
            </View>
          </View>

          <View style={styles.securityStack}>
            <TouchableOpacity
              onPress={() => {
                if (!isAuthenticated) {
                  Alert.alert(t('loginRequiredTitle'), t('loginRequiredChangePw'));
                  return;
                }
                setChangePwVisible(true);
              }}
              activeOpacity={0.8}
              style={[
                styles.securityCard,
                { backgroundColor: colors.cardBg, borderColor: colors.cardBorder },
              ]}
            >
              <View style={styles.securityLeft}>
                <View style={[styles.securityIconBox, { backgroundColor: colors.pillBg }]}>
                  <Ionicons name="lock-closed-outline" size={18} color="#7C3AED" />
                </View>
                <View style={styles.flex}>
                  <Text style={[styles.securityTitle, { color: colors.textDark }]}>
                    {t('changePassword')}
                  </Text>
                  <Text style={[styles.securityDesc, { color: colors.textMuted }]}>
                    {t('changePasswordDesc')}
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() =>
                router.push({
                  pathname: '/reset-password',
                  params: { from: 'profile' },
                })
              }
              activeOpacity={0.8}
              style={[
                styles.securityCard,
                { backgroundColor: colors.cardBg, borderColor: colors.cardBorder },
              ]}
            >
              <View style={styles.securityLeft}>
                <View style={[styles.securityIconBox, { backgroundColor: colors.pillBg }]}>
                  <Ionicons name="key-outline" size={18} color={colors.primaryText} />
                </View>
                <View style={styles.flex}>
                  <Text style={[styles.securityTitle, { color: colors.textDark }]}>
                    {t('resetPassword')}
                  </Text>
                  <Text style={[styles.securityDesc, { color: colors.textMuted }]}>
                    {t('resetPasswordDesc')}
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleActiveSessionsPress}
              activeOpacity={0.8}
              style={[
                styles.securityCard,
                { backgroundColor: colors.cardBg, borderColor: colors.cardBorder },
              ]}
            >
              <View style={styles.securityLeft}>
                <View style={[styles.securityIconBox, { backgroundColor: colors.pillBg }]}>
                  <Ionicons name="pulse-outline" size={18} color="#059669" />
                </View>
                <View style={styles.flex}>
                  <Text style={[styles.securityTitle, { color: colors.textDark }]}>
                    {t('activeSessions')}
                  </Text>
                  <Text style={[styles.securityDesc, { color: colors.textMuted }]}>
                    {isAuthenticated && activeSessions.length > 0
                      ? `${activeSessions.length} ${
                          activeSessions.length === 1
                            ? t('devicesSignedInSingle')
                            : t('devicesSignedInPlural')
                        }`
                      : t('activeSessionsDesc')}
                  </Text>
                </View>
              </View>
              <View style={styles.activePillRow}>
                <View style={styles.activePill}>
                  <View style={styles.activeDot} />
                  <Text style={styles.activePillText}>{t('activeBadge')}</Text>
                </View>
                <Ionicons
                  name="chevron-forward"
                  size={16}
                  color={colors.textSubtle}
                />
              </View>
            </TouchableOpacity>
          </View>

          {/* Country / Region & Language Section */}
          <View style={styles.sectionHeaderBlock}>
            <View style={styles.sectionHeaderRow}>
              <Ionicons name="globe-outline" size={18} color={colors.primaryText} />
              <Text style={[styles.sectionHeading, { color: colors.textDark }]}>
                {t('regionLanguageSection')}
              </Text>
            </View>
          </View>

          <View style={styles.securityStack}>
            <TouchableOpacity
              onPress={() => {
                setCountrySearch('');
                setCountryModalVisible(true);
              }}
              activeOpacity={0.8}
              style={[
                styles.securityCard,
                { backgroundColor: colors.cardBg, borderColor: colors.cardBorder },
              ]}
            >
              <View style={styles.securityLeft}>
                <View style={[styles.securityIconBox, { backgroundColor: colors.pillBg }]}>
                  <Text style={styles.countryFlagIcon}>{country.flag}</Text>
                </View>
                <View style={styles.flex}>
                  <Text style={[styles.securityTitle, { color: colors.textDark }]}>
                    {t('countryRegion')}
                  </Text>
                  <Text style={[styles.securityDesc, { color: colors.textMuted }]}>
                    {country.name} •{' '}
                    {regionalLanguages.map((l) => l.name).slice(0, 3).join(', ')}
                    {regionalLanguages.length > 3 ? '…' : ''}
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                setShowAllLangsInPicker(false);
                setLanguageModalVisible(true);
              }}
              activeOpacity={0.8}
              style={[
                styles.securityCard,
                { backgroundColor: colors.cardBg, borderColor: colors.cardBorder },
              ]}
            >
              <View style={styles.securityLeft}>
                <View style={[styles.securityIconBox, { backgroundColor: colors.pillBg }]}>
                  <Ionicons name="language-outline" size={18} color={colors.primaryText} />
                </View>
                <View style={styles.flex}>
                  <Text style={[styles.securityTitle, { color: colors.textDark }]}>
                    {t('appLanguage')}
                  </Text>
                  <Text style={[styles.securityDesc, { color: colors.textMuted }]}>
                    {language.nativeLabel}
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                setShowAllDeviceVoices(false);
                setVoiceModalVisible(true);
                void (async () => {
                  setLoadingVoices(true);
                  try {
                    const list = await loadDeviceVoices(
                      language.sttLocale || language.ttsLocale
                    );
                    setDeviceVoices(list);
                  } finally {
                    setLoadingVoices(false);
                  }
                })();
              }}
              activeOpacity={0.8}
              style={[
                styles.securityCard,
                { backgroundColor: colors.cardBg, borderColor: colors.cardBorder },
              ]}
            >
              <View style={styles.securityLeft}>
                <View style={[styles.securityIconBox, { backgroundColor: colors.pillBg }]}>
                  <Ionicons name="volume-high-outline" size={18} color={colors.primaryText} />
                </View>
                <View style={styles.flex}>
                  <Text style={[styles.securityTitle, { color: colors.textDark }]}>
                    {t('voiceSpeechTitle')}
                  </Text>
                  <Text
                    style={[styles.securityDesc, { color: colors.textMuted }]}
                    numberOfLines={1}
                  >
                    {formatVoicePreferenceSummary(voicePref, t('voiceSystemDefault'))}
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} />
            </TouchableOpacity>
          </View>

          {/* Preferences Card */}
          <View
            style={[
              styles.card,
              { backgroundColor: colors.cardBg, borderColor: colors.cardBorder },
            ]}
          >
            <View style={styles.historyRow}>
              <View style={styles.flex}>
                <Text style={[styles.securityTitle, { color: colors.textDark }]}>
                  {t('chatHistoryPref')}
                </Text>
              </View>
              <Switch
                value={saveHistory}
                onValueChange={handleToggleHistory}
                trackColor={{ false: '#CBD5E1', true: '#A78BFA' }}
                thumbColor={saveHistory ? colors.primary : '#F8FAFC'}
              />
            </View>

            <View style={[styles.prefDivider, { backgroundColor: colors.borderLight }]} />

            <SavedMemoriesSettingsCard />

            <View style={[styles.prefDivider, { backgroundColor: colors.borderLight }]} />

            <AiProfileSettingsCard />

            <View style={[styles.prefDivider, { backgroundColor: colors.borderLight }]} />

            <TouchableOpacity
              onPress={handleThemeSelect}
              style={styles.prefRow}
              activeOpacity={0.75}
            >
              <View style={styles.prefLeft}>
                <Ionicons name="color-palette-outline" size={17} color={colors.primaryText} />
                <Text style={[styles.prefLabel, { color: colors.textDark }]}>
                  {t('appTheme')}
                </Text>
              </View>
              <View style={styles.prefRight}>
                <Text style={[styles.prefValue, { color: colors.primaryText }]}>
                  {themeName === 'Dark' ? t('themeDark') : t('themeLight')}
                </Text>
                <Ionicons name="chevron-forward" size={16} color={colors.textSubtle} />
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handlePrivacySecurity}
              style={styles.prefRow}
              activeOpacity={0.75}
            >
              <View style={styles.prefLeft}>
                <Ionicons name="shield-checkmark-outline" size={17} color={colors.primaryText} />
                <Text style={[styles.prefLabel, { color: colors.textDark }]}>
                  {t('privacySecurity')}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.textSubtle} />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => router.push('/tasks')}
              style={styles.prefRow}
              activeOpacity={0.75}
            >
              <View style={styles.prefLeft}>
                <Ionicons name="checkbox-outline" size={17} color={colors.primaryText} />
                <Text style={[styles.prefLabel, { color: colors.textDark }]}>
                  {t('tasksReminders')}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.textSubtle} />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => router.push('/help')}
              style={styles.prefRow}
              activeOpacity={0.75}
            >
              <View style={styles.prefLeft}>
                <Ionicons name="help-circle-outline" size={17} color={colors.primaryText} />
                <Text style={[styles.prefLabel, { color: colors.textDark }]}>
                  {t('helpSupport')}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.textSubtle} />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleAbout}
              style={styles.prefRow}
              activeOpacity={0.75}
            >
              <View style={styles.prefLeft}>
                <Ionicons name="information-circle-outline" size={17} color={colors.primaryText} />
                <Text style={[styles.prefLabel, { color: colors.textDark }]}>
                  {t('aboutApp')}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.textSubtle} />
            </TouchableOpacity>
          </View>

          {/* Bottom Log Out & Delete Account Row */}
          <View style={styles.bottomActionsRow}>
            <TouchableOpacity
              onPress={handleLogOut}
              activeOpacity={0.82}
              style={[
                styles.bottomDangerBtn,
                colors.isDark && {
                  backgroundColor: 'rgba(239, 68, 68, 0.14)',
                  borderColor: 'rgba(239, 68, 68, 0.35)',
                },
              ]}
            >
              <Ionicons name="log-out-outline" size={16} color="#DC2626" />
              <Text style={styles.bottomDangerText}>
                {isAuthenticated ? t('logOut') : t('signIn')}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleDeleteAccount}
              activeOpacity={0.82}
              style={[
                styles.bottomDangerBtn,
                colors.isDark && {
                  backgroundColor: 'rgba(239, 68, 68, 0.14)',
                  borderColor: 'rgba(239, 68, 68, 0.35)',
                },
              ]}
            >
              <Ionicons name="trash-outline" size={16} color="#DC2626" />
              <Text style={styles.bottomDangerText}>{t('deleteAccount')}</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>

        {/* About AI MALL™ Modal */}
        <Modal
          visible={aboutModalVisible}
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => setAboutModalVisible(false)}
        >
          <View style={styles.modalOverlay}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setAboutModalVisible(false)}
            />
            <LinearGradient
              colors={colors.modalGradient}
              locations={[0, 0.5, 1]}
              style={[styles.modalCard, { borderColor: colors.suggestionBorder }]}
            >
              <View style={styles.sessionsModalHeader}>
                <View style={styles.aboutHeaderLeft}>
                  <AisaLogo size={36} />
                  <View>
                    <Text style={[styles.modalTitleNoMargin, { color: colors.textDark }]}>
                      {t('aboutTitle')}
                    </Text>
                    <Text style={[styles.aboutVersionText, { color: colors.primaryText }]}>
                      {t('aboutVersionPrefix')} {Constants.expoConfig?.version || '1.0.0'} • {t('aboutEcosystemSuffix')}
                    </Text>
                  </View>
                </View>
                <TouchableOpacity
                  onPress={() => setAboutModalVisible(false)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="close" size={20} color={colors.textMuted} />
                </TouchableOpacity>
              </View>

              <ScrollView
                style={styles.legalScroll}
                contentContainerStyle={styles.legalScrollContent}
                showsVerticalScrollIndicator={false}
              >
                <Text style={[styles.legalSectionTitle, { color: colors.primaryText }]}>
                  {t('aboutUnifiedTitle')}
                </Text>
                <Text style={[styles.legalBodyText, { color: colors.textMuted }]}>
                  {t('aboutUnifiedBody')}
                </Text>

                <Text style={[styles.legalSectionTitle, { color: colors.primaryText }]}>
                  {t('aboutCapabilitiesTitle')}
                </Text>
                <Text style={[styles.legalBodyText, { color: colors.textMuted }]}>
                  {t('aboutCap1')}
                  {'\n'}{t('aboutCap2')}
                  {'\n'}{t('aboutCap3')}
                  {'\n'}{t('aboutCap4')}
                </Text>

                <Text style={[styles.legalSectionTitle, { color: colors.primaryText }]}>
                  {t('aboutPlatformsTitle')}
                </Text>
                <Text style={[styles.legalBodyText, { color: colors.textMuted }]}>
                  {t('aboutAiMallWebsite')}{' '}
                  <Text
                    onPress={() => void Linking.openURL('https://aimall24.com')}
                    style={{
                      color: colors.primaryText,
                      fontWeight: '700',
                      textDecorationLine: 'underline',
                    }}
                  >
                    https://aimall24.com
                  </Text>
                  {'\n'}{t('aboutUwoWebsite')}{' '}
                  <Text
                    onPress={() => void Linking.openURL('https://uwo24.com')}
                    style={{
                      color: colors.primaryText,
                      fontWeight: '700',
                      textDecorationLine: 'underline',
                    }}
                  >
                    https://uwo24.com
                  </Text>
                  {'\n'}© {new Date().getFullYear()} {t('aboutRightsReserved')}
                </Text>
              </ScrollView>

              <View style={styles.modalActions}>
                <TouchableOpacity
                  onPress={() => setAboutModalVisible(false)}
                  style={[
                    styles.modalCancelBtn,
                    {
                      backgroundColor: colors.surfaceBg,
                      borderColor: colors.borderLight,
                    },
                  ]}
                >
                  <Text style={[styles.modalCancelText, { color: colors.textMuted }]}>
                    {t('close')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => {
                    setAboutModalVisible(false);
                    void Linking.openURL('https://aimall24.com');
                  }}
                  activeOpacity={0.86}
                  style={styles.modalSaveWrap}
                >
                  <LinearGradient
                    colors={[colors.primary, '#7C3AED']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.modalSaveBtn}
                  >
                    <Text style={styles.modalSaveText}>{t('visitWebsite')}</Text>
                  </LinearGradient>
                </TouchableOpacity>
              </View>
            </LinearGradient>
          </View>
        </Modal>

        {/* Privacy Policy, Terms of Service & Cookies Full-Page Modal */}
        <LegalPoliciesModal
          visible={legalModalVisible}
          initialTab="privacy"
          onClose={() => setLegalModalVisible(false)}
        />

        {/* Active Sessions Modal */}
        <Modal
          visible={showActiveSessions}
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => setShowActiveSessions(false)}
        >
          <View style={styles.modalOverlay}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setShowActiveSessions(false)}
            />
            <LinearGradient
              colors={colors.modalGradient}
              locations={[0, 0.5, 1]}
              style={[styles.modalCard, { borderColor: colors.suggestionBorder }]}
            >
              <View style={styles.sessionsModalHeader}>
                <Text style={[styles.modalTitleNoMargin, { color: colors.textDark }]}>
                  {t('activeLoginDevices')} ({isAuthenticated ? activeSessions.length : 0})
                </Text>
                <View style={styles.sessionsHeaderActions}>
                  {isAuthenticated ? (
                    <TouchableOpacity
                      onPress={() => void loadActiveSessions()}
                      disabled={loadingSessions}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      style={styles.sessionsRefreshBtn}
                    >
                      {loadingSessions ? (
                        <ActivityIndicator size="small" color={colors.primaryText} />
                      ) : (
                        <Ionicons name="refresh" size={18} color={colors.primaryText} />
                      )}
                    </TouchableOpacity>
                  ) : null}
                  <TouchableOpacity
                    onPress={() => setShowActiveSessions(false)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Ionicons name="close" size={20} color={colors.textMuted} />
                  </TouchableOpacity>
                </View>
              </View>

              {!isAuthenticated ? (
                <Text style={[styles.sessionsExpandedEmpty, { color: colors.textMuted }]}>
                  {t('guestModeSessions')}
                </Text>
              ) : loadingSessions && activeSessions.length === 0 ? (
                <View style={styles.sessionsLoadingBox}>
                  <ActivityIndicator size="small" color={colors.primaryText} />
                  <Text style={[styles.sessionsExpandedEmpty, { color: colors.textMuted }]}>
                    {t('loadingDevices')}
                  </Text>
                </View>
              ) : (
                <ScrollView
                  style={styles.sessionsListScroll}
                  contentContainerStyle={styles.sessionsListContent}
                  showsVerticalScrollIndicator={false}
                >
                  {sessionsError ? (
                    <Text style={[styles.sessionsExpandedEmpty, { color: '#D97706' }]}>
                      {sessionsError}
                    </Text>
                  ) : null}
                  {activeSessions.map((device) => {
                    const isRevoking = revokingFingerprint === device.fingerprint;
                    const lastSeenLabel = formatDeviceLastSeen(
                      device.lastSeen,
                      device.isCurrent
                    );
                    const ipPart =
                      device.ip && device.ip !== 'Unavailable'
                        ? ` • ${device.ip}`
                        : '';
                    return (
                      <View
                        key={device.fingerprint}
                        style={[
                          styles.deviceRowCard,
                          {
                            backgroundColor: colors.surfaceBg,
                            borderColor: device.isCurrent
                              ? colors.suggestionBorder
                              : colors.borderLight,
                          },
                        ]}
                      >
                        <View
                          style={[
                            styles.deviceIconCircle,
                            { backgroundColor: colors.pillBg },
                          ]}
                        >
                          <Ionicons
                            name={getDeviceIconName(device)}
                            size={18}
                            color={colors.primaryText}
                          />
                        </View>
                        <View style={styles.flex}>
                          <View style={styles.deviceTitleRow}>
                            <Text
                              style={[styles.deviceName, { color: colors.textDark }]}
                              numberOfLines={1}
                            >
                              {device.label || 'Unknown Device'}
                            </Text>
                            {device.isCurrent ? (
                              <View
                                style={[
                                  styles.currentDeviceBadge,
                                  { backgroundColor: colors.pillBg },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.currentDeviceBadgeText,
                                    { color: colors.primaryText },
                                  ]}
                                >
                                  {t('thisDevice')}
                                </Text>
                              </View>
                            ) : null}
                          </View>
                          <Text
                            style={[
                              styles.deviceMeta,
                              !device.isCurrent && { color: colors.textMuted },
                            ]}
                            numberOfLines={1}
                          >
                            {lastSeenLabel}
                            {ipPart}
                          </Text>
                        </View>
                        <TouchableOpacity
                          onPress={() => handleRevokeDevice(device)}
                          disabled={isRevoking}
                          style={styles.deviceLogoutBtn}
                          activeOpacity={0.8}
                        >
                          {isRevoking ? (
                            <ActivityIndicator size="small" color="#DC2626" />
                          ) : (
                            <>
                              <Ionicons
                                name="log-out-outline"
                                size={13}
                                color="#DC2626"
                              />
                              <Text style={styles.deviceLogoutText}>{t('logOut')}</Text>
                            </>
                          )}
                        </TouchableOpacity>
                      </View>
                    );
                  })}
                </ScrollView>
              )}
            </LinearGradient>
          </View>
        </Modal>

        {/* Country / Region Picker Modal */}
        <Modal
          visible={countryModalVisible}
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => setCountryModalVisible(false)}
        >
          <KeyboardAvoidingView
            style={styles.flex}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
          <View
            style={[
              styles.modalOverlay,
              Platform.OS === 'android' && keyboardHeight > 0
                ? { paddingBottom: keyboardHeight }
                : null,
            ]}
          >
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setCountryModalVisible(false)}
            />
            <LinearGradient
              colors={colors.modalGradient}
              locations={[0, 0.5, 1]}
              style={[styles.modalCard, { borderColor: colors.suggestionBorder }]}
            >
              <View style={styles.sessionsModalHeader}>
                <Text style={[styles.modalTitleNoMargin, { color: colors.textDark }]}>
                  {t('selectCountryRegion')}
                </Text>
                <TouchableOpacity
                  onPress={() => setCountryModalVisible(false)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="close" size={20} color={colors.textMuted} />
                </TouchableOpacity>
              </View>

              <View
                style={[
                  styles.modalInputRow,
                  {
                    backgroundColor: colors.surfaceBg,
                    borderColor: colors.borderLight,
                  },
                ]}
              >
                <Ionicons name="search-outline" size={16} color={colors.textSubtle} />
                <TextInput
                  value={countrySearch}
                  onChangeText={setCountrySearch}
                  placeholder={t('searchCountryPlaceholder')}
                  placeholderTextColor={colors.textSubtle}
                  style={[styles.modalInputField, { color: colors.textDark, marginLeft: 8 }]}
                />
              </View>

              <ScrollView
                style={styles.sessionsListScroll}
                contentContainerStyle={styles.sessionsListContent}
                showsVerticalScrollIndicator={false}
              >
                {COUNTRY_REGIONS.filter((c) => {
                  const q = countrySearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    c.name.toLowerCase().includes(q) ||
                    c.code.toLowerCase().includes(q)
                  );
                }).map((item) => {
                  const isSelected = item.code === country.code;
                  const langsPreview = item.languages
                    .map((code) => LANGUAGE_OPTIONS[code]?.name)
                    .filter(Boolean)
                    .slice(0, 3)
                    .join(', ');
                  return (
                    <TouchableOpacity
                      key={item.code}
                      onPress={() => {
                        void setCountryByCode(item.code);
                        setCountryModalVisible(false);
                      }}
                      activeOpacity={0.8}
                      style={[
                        styles.deviceRowCard,
                        {
                          backgroundColor: colors.surfaceBg,
                          borderColor: isSelected
                            ? colors.primary
                            : colors.borderLight,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.deviceIconCircle,
                          { backgroundColor: colors.pillBg },
                        ]}
                      >
                        <Text style={styles.countryFlagIcon}>{item.flag}</Text>
                      </View>
                      <View style={styles.flex}>
                        <Text style={[styles.deviceName, { color: colors.textDark }]}>
                          {item.name}
                        </Text>
                        <Text style={[styles.deviceMeta, { color: colors.textMuted }]}>
                          {langsPreview}
                          {item.languages.length > 3 ? '…' : ''}
                        </Text>
                      </View>
                      {isSelected ? (
                        <Ionicons
                          name="checkmark-circle"
                          size={20}
                          color={colors.primary}
                        />
                      ) : null}
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </LinearGradient>
          </View>
          </KeyboardAvoidingView>
        </Modal>

        {/* App Language Picker Modal */}
        <Modal
          visible={languageModalVisible}
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => setLanguageModalVisible(false)}
        >
          <View style={styles.modalOverlay}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setLanguageModalVisible(false)}
            />
            <LinearGradient
              colors={colors.modalGradient}
              locations={[0, 0.5, 1]}
              style={[styles.modalCard, { borderColor: colors.suggestionBorder }]}
            >
              <View style={styles.sessionsModalHeader}>
                <Text style={[styles.modalTitleNoMargin, { color: colors.textDark }]}>
                  {t('selectAppLanguage')}
                </Text>
                <TouchableOpacity
                  onPress={() => setLanguageModalVisible(false)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="close" size={20} color={colors.textMuted} />
                </TouchableOpacity>
              </View>

              <View style={styles.langFilterRow}>
                <Text style={[styles.sessionsExpandedHeader, { color: colors.primaryText }]}>
                  {showAllLangsInPicker
                    ? t('showAllLanguages')
                    : `${country.flag} ${country.name} • ${t('regionalLanguages')}`}
                </Text>
                <TouchableOpacity
                  onPress={() => setShowAllLangsInPicker((prev) => !prev)}
                  activeOpacity={0.75}
                >
                  <Text style={[styles.langToggleLink, { color: colors.primary }]}>
                    {showAllLangsInPicker
                      ? country.name
                      : t('showAllLanguages')}
                  </Text>
                </TouchableOpacity>
              </View>

              <ScrollView
                style={styles.sessionsListScroll}
                contentContainerStyle={styles.sessionsListContent}
                showsVerticalScrollIndicator={false}
              >
                {(showAllLangsInPicker ? allLanguages : regionalLanguages).map(
                  (lang) => {
                    const isSelected = lang.code === language.code;
                    return (
                      <TouchableOpacity
                        key={lang.code}
                        onPress={() => {
                          void setLanguageByCode(lang.code);
                          setLanguageModalVisible(false);
                        }}
                        activeOpacity={0.8}
                        style={[
                          styles.deviceRowCard,
                          {
                            backgroundColor: colors.surfaceBg,
                            borderColor: isSelected
                              ? colors.primary
                              : colors.borderLight,
                          },
                        ]}
                      >
                        <View
                          style={[
                            styles.deviceIconCircle,
                            { backgroundColor: colors.pillBg },
                          ]}
                        >
                          <Text
                            style={[
                              styles.langCodeBadge,
                              { color: colors.primaryText },
                            ]}
                          >
                            {lang.code.toUpperCase()}
                          </Text>
                        </View>
                        <View style={styles.flex}>
                          <Text style={[styles.deviceName, { color: colors.textDark }]}>
                            {lang.nativeLabel}
                          </Text>
                          <Text style={[styles.deviceMeta, { color: colors.textMuted }]}>
                            {lang.name} • {lang.sttLocale}
                          </Text>
                        </View>
                        {isSelected ? (
                          <Ionicons
                            name="checkmark-circle"
                            size={20}
                            color={colors.primary}
                          />
                        ) : null}
                      </TouchableOpacity>
                    );
                  }
                )}
              </ScrollView>
            </LinearGradient>
          </View>
        </Modal>

        {/* Free Voice & Speech Settings Modal (on-device expo-speech) */}
        <Modal
          visible={voiceModalVisible}
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => {
            const speech = getSpeechModule();
            void speech?.stop().catch(() => {});
            setIsTestingVoice(false);
            setVoiceModalVisible(false);
          }}
        >
          <View style={styles.modalOverlay}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => {
                const speech = getSpeechModule();
                void speech?.stop().catch(() => {});
                setIsTestingVoice(false);
                setVoiceModalVisible(false);
              }}
            />
            <LinearGradient
              colors={colors.modalGradient}
              locations={[0, 0.5, 1]}
              style={[styles.modalCard, { borderColor: colors.suggestionBorder }]}
            >
              <View style={styles.sessionsModalHeader}>
                <Text style={[styles.modalTitleNoMargin, { color: colors.textDark }]}>
                  {t('voiceSpeechTitle')}
                </Text>
                <TouchableOpacity
                  onPress={() => {
                    const speech = getSpeechModule();
                    void speech?.stop().catch(() => {});
                    setIsTestingVoice(false);
                    setVoiceModalVisible(false);
                  }}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="close" size={20} color={colors.textMuted} />
                </TouchableOpacity>
              </View>

              <ScrollView
                style={styles.voiceModalScroll}
                contentContainerStyle={styles.voiceModalScrollContent}
                showsVerticalScrollIndicator={false}
              >
                {/* Curated AISA™ Neural Agent Voices */}
                <Text style={[styles.sessionsExpandedHeader, { color: colors.primaryText }]}>
                  AISA™ AGENT VOICES ({selectedNeuralVoice.name})
                </Text>
                {AISA_NEURAL_VOICES.map((v) => {
                  const isSelected = selectedNeuralVoice.id === v.id;
                  const isLoading = loadingPreviewVoiceId === v.id;
                  const isPlaying = previewingVoiceId === v.id;
                  return (
                    <TouchableOpacity
                      key={v.id}
                      onPress={() => void handleSelectNeuralVoice(v.id)}
                      activeOpacity={0.82}
                      style={[
                        styles.deviceRowCard,
                        {
                          backgroundColor: isSelected ? colors.pillBg : colors.surfaceBg,
                          borderColor: isSelected ? colors.primary : colors.borderLight,
                        },
                      ]}
                    >
                      <View
                        style={[styles.deviceIconCircle, { backgroundColor: colors.cardBg }]}
                      >
                        <Ionicons
                          name={v.gender === 'MALE' ? 'person-outline' : 'sparkles-outline'}
                          size={16}
                          color={colors.primaryText}
                        />
                      </View>
                      <View style={styles.flex}>
                        <Text style={[styles.deviceName, { color: colors.textDark }]}>
                          {v.name}
                        </Text>
                        <Text style={[styles.deviceMeta, { color: colors.textMuted }]}>
                          {v.tagline} • {v.accent} {v.gender === 'MALE' ? 'Male' : 'Female'}
                        </Text>
                      </View>
                      <TouchableOpacity
                        onPress={() => void handlePreviewNeuralVoice(v.id)}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        style={[
                          styles.deviceIconCircle,
                          {
                            backgroundColor: isPlaying ? colors.primary : colors.cardBg,
                            marginRight: isSelected ? 6 : 0,
                          },
                        ]}
                        accessibilityLabel={`Preview ${v.name}`}
                      >
                        {isLoading ? (
                          <ActivityIndicator size="small" color={colors.primaryText} />
                        ) : (
                          <Ionicons
                            name={isPlaying ? 'stop' : 'play'}
                            size={14}
                            color={isPlaying ? '#FFFFFF' : colors.primaryText}
                          />
                        )}
                      </TouchableOpacity>
                      {isSelected ? (
                        <Ionicons name="checkmark-circle" size={20} color={colors.primary} />
                      ) : null}
                    </TouchableOpacity>
                  );
                })}

                {/* Presets */}
                <Text style={[styles.sessionsExpandedHeader, { color: colors.primaryText }]}>
                  {t('voicePresetLabel')}
                </Text>
                <View style={styles.voiceChipsWrap}>
                  {VOICE_PRESETS.map((preset) => {
                    const active = voicePref.presetId === preset.id;
                    return (
                      <TouchableOpacity
                        key={preset.id}
                        onPress={() => {
                          void setVoicePref({
                            presetId: preset.id,
                            rate: preset.rate,
                            pitch: preset.pitch,
                          });
                        }}
                        activeOpacity={0.8}
                        style={[
                          styles.voiceChip,
                          {
                            backgroundColor: active ? colors.primary : colors.surfaceBg,
                            borderColor: active ? colors.primary : colors.borderLight,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.voiceChipText,
                            { color: active ? '#FFFFFF' : colors.textDark },
                          ]}
                        >
                          {preset.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* Speaking Speed */}
                <Text style={[styles.sessionsExpandedHeader, { color: colors.primaryText }]}>
                  {t('voiceSpeedLabel')}
                </Text>
                <View style={styles.voiceChipsWrap}>
                  {VOICE_SPEED_OPTIONS.map((opt) => {
                    const active = Math.abs((voicePref.rate || 1.0) - opt.value) < 0.02;
                    return (
                      <TouchableOpacity
                        key={opt.label}
                        onPress={() => {
                          const nextPresetId = detectMatchingPresetId(
                            opt.value,
                            voicePref.pitch || 1.0
                          );
                          void setVoicePref({
                            presetId: nextPresetId,
                            rate: opt.value,
                          });
                        }}
                        activeOpacity={0.8}
                        style={[
                          styles.voiceChip,
                          {
                            backgroundColor: active ? colors.primary : colors.surfaceBg,
                            borderColor: active ? colors.primary : colors.borderLight,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.voiceChipText,
                            { color: active ? '#FFFFFF' : colors.textDark },
                          ]}
                        >
                          {opt.tag} ({opt.label})
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* Voice Pitch / Tone */}
                <Text style={[styles.sessionsExpandedHeader, { color: colors.primaryText }]}>
                  {t('voicePitchLabel')}
                </Text>
                <View style={styles.voiceChipsWrap}>
                  {VOICE_PITCH_OPTIONS.map((opt) => {
                    const active = Math.abs((voicePref.pitch || 1.0) - opt.value) < 0.02;
                    return (
                      <TouchableOpacity
                        key={opt.label}
                        onPress={() => {
                          const nextPresetId = detectMatchingPresetId(
                            voicePref.rate || 1.0,
                            opt.value
                          );
                          void setVoicePref({
                            presetId: nextPresetId,
                            pitch: opt.value,
                          });
                        }}
                        activeOpacity={0.8}
                        style={[
                          styles.voiceChip,
                          {
                            backgroundColor: active ? colors.primary : colors.surfaceBg,
                            borderColor: active ? colors.primary : colors.borderLight,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.voiceChipText,
                            { color: active ? '#FFFFFF' : colors.textDark },
                          ]}
                        >
                          {opt.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* Device Voices List */}
                <View style={styles.langFilterRow}>
                  <Text style={[styles.sessionsExpandedHeader, { color: colors.primaryText }]}>
                    {t('voiceDeviceListLabel')} ({language.sttLocale || language.ttsLocale})
                  </Text>
                  <TouchableOpacity
                    onPress={() => setShowAllDeviceVoices((prev) => !prev)}
                    activeOpacity={0.75}
                  >
                    <Text style={[styles.langToggleLink, { color: colors.primary }]}>
                      {showAllDeviceVoices
                        ? t('voiceShowMatchingOnly')
                        : t('voiceShowAllDevices')}
                    </Text>
                  </TouchableOpacity>
                </View>

                {/* System Default Option */}
                <TouchableOpacity
                  onPress={() => {
                    void setVoicePref({ voiceId: '', voiceName: '' });
                  }}
                  activeOpacity={0.8}
                  style={[
                    styles.deviceRowCard,
                    {
                      backgroundColor: colors.surfaceBg,
                      borderColor: !voicePref.voiceId ? colors.primary : colors.borderLight,
                    },
                  ]}
                >
                  <View style={[styles.deviceIconCircle, { backgroundColor: colors.pillBg }]}>
                    <Ionicons name="sparkles-outline" size={17} color={colors.primaryText} />
                  </View>
                  <View style={styles.flex}>
                    <Text style={[styles.deviceName, { color: colors.textDark }]}>
                      {t('voiceSystemDefault')}
                    </Text>
                    <Text style={[styles.deviceMeta, { color: colors.textMuted }]}>
                      {t('voiceSystemDefaultDesc')}
                    </Text>
                  </View>
                  {!voicePref.voiceId ? (
                    <Ionicons name="checkmark-circle" size={20} color={colors.primary} />
                  ) : null}
                </TouchableOpacity>

                {loadingVoices ? (
                  <View style={styles.sessionsLoadingBox}>
                    <ActivityIndicator size="small" color={colors.primaryText} />
                  </View>
                ) : (
                  (() => {
                    const visibleVoices = showAllDeviceVoices
                      ? deviceVoices
                      : deviceVoices.filter((v) => v.isMatchingLocale);
                    if (visibleVoices.length === 0) {
                      return (
                        <Text style={[styles.sessionsExpandedEmpty, { color: colors.textMuted }]}>
                          {t('voiceNoVoicesFound')}
                        </Text>
                      );
                    }
                    return visibleVoices.map((v) => {
                      const isSelected = voicePref.voiceId === v.identifier;
                      return (
                        <TouchableOpacity
                          key={v.identifier}
                          onPress={() => {
                            void setVoicePref({
                              voiceId: v.identifier,
                              voiceName: v.displayLabel,
                            });
                          }}
                          activeOpacity={0.8}
                          style={[
                            styles.deviceRowCard,
                            {
                              backgroundColor: colors.surfaceBg,
                              borderColor: isSelected ? colors.primary : colors.borderLight,
                            },
                          ]}
                        >
                          <View
                            style={[styles.deviceIconCircle, { backgroundColor: colors.pillBg }]}
                          >
                            <Ionicons
                              name="mic-outline"
                              size={16}
                              color={colors.primaryText}
                            />
                          </View>
                          <View style={styles.flex}>
                            <Text style={[styles.deviceName, { color: colors.textDark }]}>
                              {v.displayLabel}
                            </Text>
                            <Text style={[styles.deviceMeta, { color: colors.textMuted }]}>
                              {v.language} • {v.quality}
                            </Text>
                          </View>
                          {isSelected ? (
                            <Ionicons name="checkmark-circle" size={20} color={colors.primary} />
                          ) : null}
                        </TouchableOpacity>
                      );
                    });
                  })()
                )}
              </ScrollView>

              <View style={styles.modalActions}>
                <TouchableOpacity
                  onPress={() => {
                    if (isTestingVoice) {
                      stopNeuralPreview();
                      return;
                    }
                    void handlePreviewNeuralVoice(selectedNeuralVoice.id);
                  }}
                  style={[
                    styles.modalCancelBtn,
                    {
                      backgroundColor: colors.surfaceBg,
                      borderColor: colors.borderLight,
                    },
                  ]}
                >
                  <Text style={[styles.modalCancelText, { color: colors.primaryText }]}>
                    {isTestingVoice ? t('voiceStopTestBtn') : t('voiceTestBtn')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => {
                    stopNeuralPreview();
                    setVoiceModalVisible(false);
                  }}
                  activeOpacity={0.86}
                  style={styles.modalSaveWrap}
                >
                  <LinearGradient
                    colors={[colors.primary, '#7C3AED']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.modalSaveBtn}
                  >
                    <Text style={styles.modalSaveText}>{t('close')}</Text>
                  </LinearGradient>
                </TouchableOpacity>
              </View>
            </LinearGradient>
          </View>
        </Modal>

        {/* Change Password Modal */}
        <Modal
          visible={changePwVisible}
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => setChangePwVisible(false)}
        >
          <KeyboardAvoidingView
            style={styles.flex}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
          <View
            style={[
              styles.modalOverlay,
              Platform.OS === 'android' && keyboardHeight > 0
                ? { paddingBottom: keyboardHeight }
                : null,
            ]}
            onTouchEnd={dismissKeyboardOnOutsideTap}
          >
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setChangePwVisible(false)}
            />
            <LinearGradient
              colors={colors.modalGradient}
              locations={[0, 0.5, 1]}
              style={[
                styles.modalCard,
                styles.modalCardKeyboardSafe,
                { borderColor: colors.suggestionBorder },
              ]}
            >
              <ScrollView
                ref={changePwScrollRef}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                bounces={false}
              >
              <Text style={[styles.modalTitle, { color: colors.textDark }]}>
                {t('changePassword')}
              </Text>

              <Text style={[styles.modalLabel, { color: colors.textMuted }]}>
                {t('currentPasswordLabel')}
              </Text>
              <View
                style={[
                  styles.modalInputRow,
                  {
                    backgroundColor: colors.surfaceBg,
                    borderColor: colors.borderLight,
                  },
                ]}
              >
                <TextInput
                  value={currentPassword}
                  onChangeText={setCurrentPassword}
                  secureTextEntry={!showCurrentPw}
                  placeholder={t('currentPasswordPlaceholder')}
                  placeholderTextColor={colors.textSubtle}
                  style={[styles.modalInputField, { color: colors.textDark }]}
                />
                <TouchableOpacity
                  onPress={() => setShowCurrentPw((v) => !v)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel="Toggle current password visibility"
                >
                  <Ionicons
                    name={showCurrentPw ? 'eye-off-outline' : 'eye-outline'}
                    size={18}
                    color={colors.textMuted}
                  />
                </TouchableOpacity>
              </View>

              <Text style={[styles.modalLabel, { color: colors.textMuted }]}>
                {t('newPasswordModalLabel')}
              </Text>
              <View
                style={[
                  styles.modalInputRow,
                  {
                    backgroundColor: colors.surfaceBg,
                    borderColor: colors.borderLight,
                  },
                ]}
              >
                <TextInput
                  value={newPassword}
                  onChangeText={setNewPassword}
                  secureTextEntry={!showNewPw}
                  placeholder={t('min6CharsPlaceholder')}
                  placeholderTextColor={colors.textSubtle}
                  onFocus={() => {
                    setTimeout(() => {
                      changePwScrollRef.current?.scrollTo({ y: 60, animated: true });
                    }, 120);
                  }}
                  style={[styles.modalInputField, { color: colors.textDark }]}
                />
                <TouchableOpacity
                  onPress={() => setShowNewPw((v) => !v)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel="Toggle new password visibility"
                >
                  <Ionicons
                    name={showNewPw ? 'eye-off-outline' : 'eye-outline'}
                    size={18}
                    color={colors.textMuted}
                  />
                </TouchableOpacity>
              </View>

              <Text style={[styles.modalLabel, { color: colors.textMuted }]}>
                {t('confirmPasswordModalLabel')}
              </Text>
              <View
                style={[
                  styles.modalInputRow,
                  {
                    backgroundColor: colors.surfaceBg,
                    borderColor: colors.borderLight,
                  },
                ]}
              >
                <TextInput
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  secureTextEntry={!showConfirmPw}
                  placeholder={t('confirmPasswordPlaceholder')}
                  placeholderTextColor={colors.textSubtle}
                  onFocus={() => {
                    setTimeout(() => {
                      changePwScrollRef.current?.scrollToEnd({ animated: true });
                    }, 120);
                  }}
                  style={[styles.modalInputField, { color: colors.textDark }]}
                />
                <TouchableOpacity
                  onPress={() => setShowConfirmPw((v) => !v)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel="Toggle confirm password visibility"
                >
                  <Ionicons
                    name={showConfirmPw ? 'eye-off-outline' : 'eye-outline'}
                    size={18}
                    color={colors.textMuted}
                  />
                </TouchableOpacity>
              </View>

              <View style={styles.modalActions}>
                <TouchableOpacity
                  onPress={() => setChangePwVisible(false)}
                  style={[
                    styles.modalCancelBtn,
                    {
                      backgroundColor: colors.surfaceBg,
                      borderColor: colors.borderLight,
                    },
                  ]}
                >
                  <Text style={[styles.modalCancelText, { color: colors.textMuted }]}>
                    {t('cancel')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={handleSubmitChangePassword}
                  disabled={savingPassword}
                  style={styles.modalSaveWrap}
                >
                  <LinearGradient
                    colors={[colors.primary, '#7C3AED']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.modalSaveBtn}
                  >
                    {savingPassword ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.modalSaveText}>{t('updateBtn')}</Text>
                    )}
                  </LinearGradient>
                </TouchableOpacity>
              </View>
              </ScrollView>
            </LinearGradient>
          </View>
          </KeyboardAvoidingView>
        </Modal>

        {/* Delete Account Confirmation Modal */}
        <Modal
          visible={deleteModalVisible}
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => {
            if (!deletingAccount) setDeleteModalVisible(false);
          }}
        >
          <KeyboardAvoidingView
            style={styles.flex}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
          <View
            style={[
              styles.modalOverlay,
              Platform.OS === 'android' && keyboardHeight > 0
                ? { paddingBottom: keyboardHeight }
                : null,
            ]}
            onTouchEnd={dismissKeyboardOnOutsideTap}
          >
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => {
                if (!deletingAccount) setDeleteModalVisible(false);
              }}
            />
            <LinearGradient
              colors={colors.modalGradient}
              locations={[0, 0.5, 1]}
              style={[
                styles.modalCard,
                styles.modalCardKeyboardSafe,
                { borderColor: colors.suggestionBorder },
              ]}
            >
              <ScrollView
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                bounces={false}
              >
              <View style={styles.deleteHeaderCenter}>
                <View style={styles.deleteIconBadge}>
                  <Ionicons name="warning-outline" size={24} color="#DC2626" />
                </View>
                <Text style={[styles.modalTitleNoMargin, { color: colors.textDark }]}>
                  {t('deleteAccount')}
                </Text>
                <Text style={[styles.deleteDescText, { color: colors.textMuted }]}>
                  {t('deleteAccountConfirmDesc')}
                </Text>
              </View>

              <Text style={[styles.deleteConfirmLabel, { color: colors.textMuted }]}>
                {t('typeWordPrefix')}{' '}
                <Text style={{ color: colors.textDark, fontWeight: '800' }}>
                  {t('deleteKeyword')}
                </Text>{' '}
                {t('toConfirmSuffix')}
              </Text>
              <View
                style={[
                  styles.modalInputRow,
                  {
                    backgroundColor: colors.surfaceBg,
                    borderColor:
                      deleteConfirmEmail.length > 0 && !isDeleteConfirmed
                        ? '#FCA5A5'
                        : colors.borderLight,
                  },
                ]}
              >
                <TextInput
                  value={deleteConfirmEmail}
                  onChangeText={setDeleteConfirmEmail}
                  placeholder="Delete"
                  placeholderTextColor={colors.textSubtle}
                  autoCapitalize="words"
                  autoCorrect={false}
                  editable={!deletingAccount}
                  style={[styles.modalInputField, { color: colors.textDark }]}
                />
              </View>

              {deleteConfirmEmail.length > 0 && !isDeleteConfirmed ? (
                <Text style={styles.deleteHintText}>
                  {t('typeDeleteHint')}
                </Text>
              ) : null}

              <View style={styles.modalActions}>
                <TouchableOpacity
                  onPress={() => setDeleteModalVisible(false)}
                  disabled={deletingAccount}
                  style={[
                    styles.modalCancelBtn,
                    {
                      backgroundColor: colors.surfaceBg,
                      borderColor: colors.borderLight,
                    },
                  ]}
                >
                  <Text style={[styles.modalCancelText, { color: colors.textMuted }]}>
                    {t('cancel')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={handleConfirmDeleteAccount}
                  disabled={!isDeleteConfirmed || deletingAccount}
                  activeOpacity={0.86}
                  style={[
                    styles.modalSaveWrap,
                    (!isDeleteConfirmed || deletingAccount) && styles.modalSaveWrapDisabled,
                  ]}
                >
                  <LinearGradient
                    colors={['#EF4444', '#DC2626']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.modalSaveBtn}
                  >
                    {deletingAccount ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.modalSaveText}>{t('deleteForeverBtn')}</Text>
                    )}
                  </LinearGradient>
                </TouchableOpacity>
              </View>
              </ScrollView>
            </LinearGradient>
          </View>
          </KeyboardAvoidingView>
        </Modal>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  gradient: { flex: 1 },
  safeArea: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 32,
    gap: 14,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  screenTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textDark,
  },
  headerSpacer: {
    width: 38,
  },
  heroCard: {
    borderRadius: 26,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.suggestionBorder,
    shadowColor: '#4F46E5',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.1,
    shadowRadius: 16,
    elevation: 5,
  },
  avatarWrap: {
    width: 88,
    height: 88,
    position: 'relative',
    marginBottom: 12,
  },
  avatarImage: {
    width: 88,
    height: 88,
    borderRadius: 24,
    borderWidth: 3,
    borderColor: '#FFFFFF',
  },
  avatarFallback: {
    width: 88,
    height: 88,
    borderRadius: 24,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    fontSize: 34,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  avatarLoadingOverlay: {
    ...StyleSheet.absoluteFill,
    borderRadius: 24,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraBadge: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#7C3AED',
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  heroName: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.textDark,
  },
  emailPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 6,
    marginBottom: 16,
  },
  emailPillText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  heroActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    width: '100%',
  },
  removeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: '#FFF5F5',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  removeBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
    letterSpacing: 0.8,
    color: '#DC2626',
  },
  card: {
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderRadius: 22,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    shadowColor: '#4F46E5',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 3,
  },
  displayNameHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  sectionIconBox: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: COLORS.pillBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  displayNameTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.textDark,
    letterSpacing: 0.5,
  },
  displayNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  displayNameInputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F8F7FF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === 'ios' ? 11 : 8,
  },
  displayNameInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textDark,
  },
  saveBtnWrap: {
    borderRadius: 14,
    overflow: 'hidden',
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  saveBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  sectionHeaderBlock: {
    paddingHorizontal: 4,
    marginTop: 4,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sectionHeading: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.textDark,
  },
  securityStack: {
    gap: 10,
  },
  securityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  securityLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  securityIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: COLORS.pillBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  securityTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textDark,
  },
  securityDesc: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  activePillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  activePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  sessionsExpandedCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.suggestionBorder,
    gap: 10,
  },
  sessionsExpandedHeader: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.8,
    color: COLORS.primaryText,
  },
  sessionsExpandedEmpty: {
    fontSize: 12.5,
    color: COLORS.textMuted,
  },
  deviceRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F8F7FF',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  deviceIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: COLORS.pillBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deviceName: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.textDark,
  },
  deviceMeta: {
    fontSize: 11.5,
    color: '#059669',
    fontWeight: '600',
    marginTop: 2,
  },
  deviceLogoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  deviceLogoutText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#DC2626',
  },
  activeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10B981',
  },
  activePillText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#059669',
    letterSpacing: 0.5,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  prefDivider: {
    height: 1,
    backgroundColor: COLORS.borderLight,
    marginVertical: 12,
  },
  prefRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
  },
  prefLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  prefRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  prefLabel: {
    fontSize: 13.5,
    fontWeight: '600',
    color: COLORS.textDark,
  },
  prefValue: {
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.primaryText,
  },
  bottomActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  bottomDangerBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: '#FFF1F2',
    borderWidth: 1,
    borderColor: '#FECDD3',
    borderRadius: 16,
    paddingVertical: 13,
  },
  bottomDangerText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#DC2626',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(18, 17, 26, 0.52)',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  modalCard: {
    borderRadius: 24,
    padding: 20,
    borderWidth: 1.2,
    borderColor: COLORS.suggestionBorder,
  },
  modalCardKeyboardSafe: {
    maxHeight: '88%',
  },
  sessionsModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  sessionsHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  sessionsRefreshBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sessionsLoadingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 14,
  },
  sessionsListScroll: {
    maxHeight: 360,
  },
  sessionsListContent: {
    gap: 10,
  },
  deviceTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  currentDeviceBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  currentDeviceBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  countryFlagIcon: {
    fontSize: 19,
  },
  langFilterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  langToggleLink: {
    fontSize: 12,
    fontWeight: '700',
  },
  langCodeBadge: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  modalTitleNoMargin: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.textDark,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textDark,
    marginBottom: 14,
  },
  modalLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textMuted,
    marginBottom: 6,
  },
  modalInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: 12,
    paddingHorizontal: 12,
    marginBottom: 12,
  },
  modalInputField: {
    flex: 1,
    minHeight: 42,
    paddingVertical: 8,
    fontSize: 14,
    color: COLORS.textDark,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  modalCancelBtn: {
    flex: 1,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.72)',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  modalCancelText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  modalSaveWrap: {
    flex: 1,
    borderRadius: 14,
    overflow: 'hidden',
  },
  modalSaveBtn: {
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSaveText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  legalScroll: {
    maxHeight: 320,
    marginBottom: 14,
  },
  legalScrollContent: {
    gap: 6,
    paddingRight: 4,
  },
  legalSectionTitle: {
    fontSize: 13,
    fontWeight: '800',
    marginTop: 6,
  },
  legalBodyText: {
    fontSize: 12.5,
    lineHeight: 18.5,
  },
  aboutHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  aboutVersionText: {
    fontSize: 11.5,
    fontWeight: '700',
    marginTop: 1,
  },
  deleteHeaderCenter: {
    alignItems: 'center',
    marginBottom: 14,
  },
  deleteIconBadge: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FECACA',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  deleteDescText: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 6,
  },
  deleteConfirmLabel: {
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 8,
  },
  deleteHintText: {
    fontSize: 11.5,
    color: '#DC2626',
    marginTop: -6,
    marginBottom: 10,
  },
  modalSaveWrapDisabled: {
    opacity: 0.45,
  },
  voiceModalScroll: {
    maxHeight: 380,
    marginBottom: 14,
  },
  voiceModalScrollContent: {
    gap: 10,
    paddingBottom: 4,
  },
  voiceChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  voiceChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  voiceChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
