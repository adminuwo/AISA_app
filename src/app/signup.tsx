import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { AisaLogo } from '../components/AisaLogo';
import { AppTextInput as TextInput } from '../components/AppTextInput';
import { GoogleLogo } from '../components/GoogleLogo';
import { AppleLogo } from '../components/AppleLogo';
import { LegalPoliciesModal, LegalTab } from '../components/LegalPoliciesModal';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useGoogleAuth } from '../hooks/useGoogleAuth';
import { useKeyboardHeight } from '../utils/keyboardDismiss';
import {
  getStoredPendingShareId,
  setStoredPendingShareId,
} from '../services/secureStorage';

type GenderOption = 'Male' | 'Female' | 'Other';

const ROLE_OPTIONS: Array<{ value: string; labelKey: keyof import('../constants/i18n').TranslationStrings }> = [
  { value: 'Student', labelKey: 'roleStudent' },
  { value: 'Developer / Engineer', labelKey: 'roleDeveloper' },
  { value: 'Founder / Entrepreneur', labelKey: 'roleFounder' },
  { value: 'Designer / Creative', labelKey: 'roleDesigner' },
  { value: 'Sales & Marketing', labelKey: 'roleSales' },
  { value: 'Business & Finance', labelKey: 'roleFinance' },
  { value: 'Researcher', labelKey: 'roleResearcher' },
  { value: 'Other', labelKey: 'roleOther' },
];

/**
 * Secure AI Onboarding (Create Account) screen matching the frosted card layout,
 * gender selector, role picker modal, password validation hint, and SSO options.
 */
export default function SignupScreen() {
  const { signup, verifyEmailOtp, resendEmailOtp, signInWithApple, appleLoading } = useAuth();
  const { signInWithGoogle, googleLoading } = useGoogleAuth();
  const { t } = useLanguage();
  const params = useLocalSearchParams<{ shareId?: string }>();
  const [step, setStep] = useState<'form' | 'verify'>('form');
  const keyboardHeight = useKeyboardHeight();
  const [fullName, setFullName] = useState('');
  const [gender, setGender] = useState<GenderOption>('Male');
  const [role, setRole] = useState('');
  const [roleModalVisible, setRoleModalVisible] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [legalTab, setLegalTab] = useState<LegalTab>('terms');
  const [legalModalVisible, setLegalModalVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const incomingShareId = params.shareId?.trim();
    if (incomingShareId) {
      void setStoredPendingShareId(incomingShareId);
    }
  }, [params.shareId]);

  useFocusEffect(
    useCallback(() => {
      setStep('form');
      setFullName('');
      setEmail('');
      setPassword('');
      setOtpCode('');
      setShowPassword(false);
    }, [])
  );

  const openLegalTab = (tab: LegalTab) => {
    setLegalTab(tab);
    setLegalModalVisible(true);
  };

  const handleCreateAccount = async () => {
    if (!fullName.trim() || !email.trim() || !password.trim()) {
      Alert.alert(
        'Missing Fields',
        'Please fill in your full name, email address, and password.'
      );
      return;
    }
    if (!agreed) {
      Alert.alert(
        'Terms Required',
        'Please agree to the Terms of Service, Privacy Policy & Cookie Policy.'
      );
      return;
    }
    try {
      setSubmitting(true);
      const res = await signup({
        name: fullName.trim(),
        email: email.trim(),
        password,
        gender,
        role: role || undefined,
      });
      if (res.requiresVerification) {
        setStep('verify');
        Alert.alert(
          'Verify Email',
          res.message || 'Please enter the verification code sent to your email.'
        );
      } else {
        setFullName('');
        setEmail('');
        setPassword('');
        setShowPassword(false);
        const pendingShareId =
          params.shareId?.trim() || (await getStoredPendingShareId());
        if (pendingShareId) {
          router.replace({ pathname: '/', params: { shareId: pendingShareId } });
        } else {
          router.replace({ pathname: '/', params: { newChat: String(Date.now()) } });
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Signup failed.';
      Alert.alert('Signup Error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyEmail = async () => {
    if (!otpCode.trim()) {
      Alert.alert('Code Required', 'Please enter the verification code from your email.');
      return;
    }
    try {
      setSubmitting(true);
      await verifyEmailOtp(email.trim(), otpCode.trim());
      const pendingShareId =
        params.shareId?.trim() || (await getStoredPendingShareId());
      if (pendingShareId) {
        router.replace({ pathname: '/', params: { shareId: pendingShareId } });
      } else {
        router.replace({ pathname: '/', params: { newChat: String(Date.now()) } });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Verification failed.';
      Alert.alert('Verification Error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendEmailOtp = async () => {
    try {
      setSubmitting(true);
      const msg = await resendEmailOtp(email.trim());
      Alert.alert('Code Resent', msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to resend code.';
      Alert.alert('Resend Error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSso = (provider: string) => {
    if (provider === 'Google') {
      signInWithGoogle();
      return;
    }
    if (provider === 'Apple') {
      void signInWithApple();
      return;
    }
    Alert.alert(`${provider} Sign-Up`, `Connecting to ${provider}...`);
  };

  return (
    <LinearGradient
      colors={['#D5EAFA', '#CFE5F8', '#D7EBF9']}
      style={styles.outerBg}
    >
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={[
              styles.scrollContent,
              Platform.OS === 'android' && keyboardHeight > 0
                ? { paddingBottom: 24 + keyboardHeight }
                : null,
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <LinearGradient
              colors={['#FFFFFF', '#F8FAFC', '#F1F5F9']}
              locations={[0, 0.5, 1]}
              style={styles.card}
            >
              <AisaLogo size={52} />

              <Text style={styles.title}>
                {step === 'form' ? t('createAccount') : t('verifyEmail')}
              </Text>
              <Text style={styles.subtitle}>
                {step === 'form'
                  ? t('joinCommunity')
                  : `${t('enterCodeSentTo')} ${email.trim()}`}
              </Text>

              {step === 'verify' ? (
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>{t('verificationCodeLabel')}</Text>
                  <View style={styles.inputBox}>
                    <View
                      style={[styles.iconBox, { backgroundColor: '#F3EEFF' }]}
                    >
                      <Ionicons
                        name="shield-checkmark-outline"
                        size={16}
                        color="#6366F1"
                      />
                    </View>
                    <TextInput
                      value={otpCode}
                      onChangeText={setOtpCode}
                      placeholder={t('enter6DigitCode')}
                      placeholderTextColor="#94A3B8"
                      keyboardType="number-pad"
                      style={styles.textInput}
                    />
                  </View>

                  <TouchableOpacity
                    onPress={handleVerifyEmail}
                    disabled={submitting}
                    activeOpacity={0.88}
                    style={[styles.ctaWrap, { marginTop: 16 }]}
                  >
                    <LinearGradient
                      colors={['#7C3AED', '#5B46F6']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={styles.ctaBtn}
                    >
                      {submitting ? (
                        <ActivityIndicator color="#FFFFFF" />
                      ) : (
                        <Text style={styles.ctaText}>{t('verifyAndContinue')}</Text>
                      )}
                    </LinearGradient>
                  </TouchableOpacity>

                  <View style={styles.loginRow}>
                    <TouchableOpacity
                      onPress={handleResendEmailOtp}
                      disabled={submitting}
                    >
                      <Text style={styles.loginLink}>{t('resendCode')}</Text>
                    </TouchableOpacity>
                    <Text style={styles.loginPrompt}>  •  </Text>
                    <TouchableOpacity onPress={() => setStep('form')}>
                      <Text style={styles.loginPrompt}>{t('editDetails')}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <>

              {/* Full Name */}
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>{t('fullName')}</Text>
                <View style={styles.inputBox}>
                  <View style={[styles.iconBox, { backgroundColor: '#EFF6FF' }]}>
                    <Ionicons name="person-outline" size={16} color="#3B82F6" />
                  </View>
                  <TextInput
                    value={fullName}
                    onChangeText={setFullName}
                    placeholder={t('fullNamePlaceholder')}
                    placeholderTextColor="#94A3B8"
                    style={styles.textInput}
                  />
                </View>
              </View>

              {/* Gender */}
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>{t('gender')}</Text>
                <View style={styles.genderRow}>
                  {(
                    [
                      { key: 'Male', label: t('male'), emoji: '👨' },
                      { key: 'Female', label: t('female'), emoji: '👩' },
                      { key: 'Other', label: t('other'), emoji: '✨' },
                    ] as const
                  ).map((item) => {
                    const selected = gender === item.key;
                    return (
                      <TouchableOpacity
                        key={item.key}
                        onPress={() => setGender(item.key)}
                        style={[
                          styles.genderPill,
                          selected && styles.genderPillSelected,
                        ]}
                        activeOpacity={0.85}
                      >
                        <Text style={styles.genderEmoji}>{item.emoji}</Text>
                        <Text
                          style={[
                            styles.genderLabel,
                            selected && styles.genderLabelSelected,
                          ]}
                          numberOfLines={1}
                        >
                          {item.label}
                        </Text>
                        {selected && (
                          <Ionicons
                            name="checkmark-circle"
                            size={15}
                            color="#5B46F6"
                          />
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              {/* Email */}
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>{t('emailAddress')}</Text>
                <View style={styles.inputBox}>
                  <View style={[styles.iconBox, { backgroundColor: '#F3EEFF' }]}>
                    <Ionicons name="mail-outline" size={16} color="#6366F1" />
                  </View>
                  <TextInput
                    value={email}
                    onChangeText={setEmail}
                    placeholder="name@example.com"
                    placeholderTextColor="#94A3B8"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    style={styles.textInput}
                  />
                </View>
              </View>

              {/* Password */}
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>{t('password')}</Text>
                <View style={styles.inputBox}>
                  <View style={[styles.iconBox, { backgroundColor: '#F3EEFF' }]}>
                    <Ionicons name="key-outline" size={16} color="#7C3AED" />
                  </View>
                  <TextInput
                    value={password}
                    onChangeText={setPassword}
                    placeholder="••••••••"
                    placeholderTextColor="#94A3B8"
                    secureTextEntry={!showPassword}
                    style={styles.textInput}
                  />
                  <TouchableOpacity
                    onPress={() => setShowPassword((prev) => !prev)}
                    style={styles.eyeToggle}
                  >
                    <Ionicons
                      name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                      size={16}
                      color="#64748B"
                    />
                  </TouchableOpacity>
                </View>

                <View style={styles.hintRow}>
                  <Ionicons
                    name="shield-checkmark-outline"
                    size={12}
                    color="#64748B"
                  />
                  <Text style={styles.hintText}>
                    {t('passwordHint')}
                  </Text>
                </View>
              </View>

              {/* Terms Checkbox */}
              <View style={styles.termsRow}>
                <TouchableOpacity
                  onPress={() => setAgreed((prev) => !prev)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  activeOpacity={0.85}
                  style={[styles.checkbox, agreed && styles.checkboxChecked]}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: agreed }}
                >
                  {agreed && (
                    <Ionicons name="checkmark" size={12} color="#FFFFFF" />
                  )}
                </TouchableOpacity>
                <Text style={styles.termsText}>
                  <Text onPress={() => setAgreed((prev) => !prev)}>
                    {t('iAgreeTo')}{' '}
                  </Text>
                  <Text
                    style={styles.termsLink}
                    onPress={() => openLegalTab('terms')}
                  >
                    {t('termsOfService')}
                  </Text>
                  <Text onPress={() => setAgreed((prev) => !prev)}>, </Text>
                  <Text
                    style={styles.termsLink}
                    onPress={() => openLegalTab('privacy')}
                  >
                    {t('privacyPolicy')}
                  </Text>
                  <Text onPress={() => setAgreed((prev) => !prev)}> &amp; </Text>
                  <Text
                    style={styles.termsLink}
                    onPress={() => openLegalTab('cookies')}
                  >
                    {t('cookiePolicy')}
                  </Text>
                </Text>
              </View>

              {/* Create Account CTA */}
              <TouchableOpacity
                onPress={handleCreateAccount}
                disabled={submitting}
                activeOpacity={0.88}
                style={styles.ctaWrap}
              >
                <LinearGradient
                  colors={['#7C3AED', '#5B46F6']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.ctaBtn}
                >
                  {submitting ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <>
                      <Text style={styles.ctaText}>{t('createAccountBtn')}</Text>
                      <View style={styles.ctaArrowCircle}>
                        <Ionicons
                          name="arrow-forward"
                          size={14}
                          color="#FFFFFF"
                        />
                      </View>
                    </>
                  )}
                </LinearGradient>
              </TouchableOpacity>

              {/* Divider */}
              <View style={styles.dividerRow}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerText}>{t('orContinueWith')}</Text>
                <View style={styles.dividerLine} />
              </View>

              {/* Sign in with Apple (iOS Only — App Store Guideline 4.8) */}
              {Platform.OS === 'ios' ? (
                <TouchableOpacity
                  onPress={() => handleSso('Apple')}
                  disabled={appleLoading || googleLoading}
                  style={styles.appleBtn}
                  activeOpacity={0.85}
                >
                  {appleLoading ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Ionicons name="logo-apple" size={18} color="#FFFFFF" />
                      <Text style={styles.appleBtnText}>Continue with Apple</Text>
                    </>
                  )}
                </TouchableOpacity>
              ) : null}

              {/* SSO Buttons */}
              <View style={styles.ssoRow}>
                <TouchableOpacity
                  onPress={() => handleSso('Google')}
                  disabled={googleLoading}
                  style={styles.googleBtn}
                  activeOpacity={0.82}
                >
                  {googleLoading ? (
                    <ActivityIndicator size="small" color="#EA4335" />
                  ) : (
                    <>
                      <GoogleLogo size={20} />
                      <Text style={styles.googleText}>Google</Text>
                    </>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => handleSso('UWO SSO')}
                  style={styles.uwoBtn}
                  activeOpacity={0.82}
                >
                  <View style={styles.boltCircle}>
                    <Ionicons name="flash" size={12} color="#EAB308" />
                  </View>
                  <Text style={styles.uwoText}>UWO SSO</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => handleSso('Apple')}
                  style={styles.googleBtn}
                  activeOpacity={0.82}
                >
                  <AppleLogo size={17} color="#0F172A" />
                  <Text style={styles.googleText}>Apple</Text>
                </TouchableOpacity>
              </View>

              {/* Login Link */}
              <View style={styles.loginRow}>
                <Text style={styles.loginPrompt}>
                  {t('alreadyHaveAccount')}{' '}
                </Text>
                <TouchableOpacity onPress={() => router.replace('/login')}>
                  <Text style={styles.loginLink}>{t('signInBtn')}</Text>
                </TouchableOpacity>
              </View>
                </>
              )}
            </LinearGradient>

            {/* Back to Dashboard Pill */}
            <TouchableOpacity
              onPress={() => router.replace('/')}
              style={styles.backDashboardPill}
              activeOpacity={0.85}
            >
              <View style={styles.backCircle}>
                <Ionicons name="arrow-back" size={14} color="#6366F1" />
              </View>
              <Text style={styles.backDashboardText}>{t('backToDashboard')}</Text>
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>

        {/* Role Picker Modal */}
        <Modal
          visible={roleModalVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setRoleModalVisible(false)}
        >
          <TouchableOpacity
            style={styles.modalOverlay}
            activeOpacity={1}
            onPress={() => setRoleModalVisible(false)}
          >
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>{t('selectYourRole')}</Text>
              {ROLE_OPTIONS.map((item) => (
                <TouchableOpacity
                  key={item.value}
                  onPress={() => {
                    setRole(item.value);
                    setRoleModalVisible(false);
                  }}
                  style={[
                    styles.roleOption,
                    role === item.value && styles.roleOptionActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.roleOptionText,
                      role === item.value && styles.roleOptionTextActive,
                    ]}
                  >
                    {t(item.labelKey)}
                  </Text>
                  {role === item.value && (
                    <Ionicons name="checkmark" size={16} color="#6D4AFF" />
                  )}
                </TouchableOpacity>
              ))}
            </View>
          </TouchableOpacity>
        </Modal>

        <LegalPoliciesModal
          visible={legalModalVisible}
          initialTab={legalTab}
          onClose={() => setLegalModalVisible(false)}
        />
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  outerBg: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 18,
    gap: 18,
  },
  card: {
    width: '100%',
    maxWidth: 440,
    borderRadius: 28,
    paddingHorizontal: 18,
    paddingTop: 20,
    paddingBottom: 20,
    alignItems: 'center',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.85)',
    shadowColor: '#4F46E5',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.1,
    shadowRadius: 20,
    elevation: 6,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 10,
    letterSpacing: 0.4,
  },
  subtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
    marginBottom: 14,
  },
  fieldGroup: {
    width: '100%',
    marginBottom: 11,
  },
  fieldLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#475569',
    letterSpacing: 0.6,
    marginBottom: 5,
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 15,
    paddingHorizontal: 10,
    height: 46,
    gap: 10,
    borderWidth: 1,
    borderColor: 'rgba(226, 232, 240, 0.9)',
  },
  iconBox: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textInput: {
    flex: 1,
    fontSize: 13.5,
    color: '#0F172A',
  },
  roleText: {
    flex: 1,
    fontSize: 13.5,
    color: '#0F172A',
  },
  rolePlaceholder: {
    color: '#94A3B8',
  },
  genderRow: {
    flexDirection: 'row',
    gap: 8,
  },
  genderPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    borderRadius: 13,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  genderPillSelected: {
    borderColor: '#6D4AFF',
    borderWidth: 1.5,
    backgroundColor: '#FAF7FF',
  },
  genderEmoji: {
    fontSize: 13,
  },
  genderLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  genderLabelSelected: {
    color: '#5B46F6',
  },
  eyeToggle: {
    width: 28,
    height: 28,
    borderRadius: 9,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 5,
    marginLeft: 2,
  },
  hintText: {
    fontSize: 10.5,
    color: '#64748B',
  },
  termsRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    width: '100%',
    marginTop: 2,
    marginBottom: 14,
  },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  checkboxChecked: {
    backgroundColor: '#6D4AFF',
    borderColor: '#6D4AFF',
  },
  termsText: {
    flex: 1,
    fontSize: 11,
    lineHeight: 16,
    color: '#475569',
  },
  termsLink: {
    color: '#6366F1',
    fontWeight: '700',
  },
  ctaWrap: {
    width: '100%',
  },
  ctaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 48,
    borderRadius: 16,
    gap: 10,
  },
  ctaText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  ctaArrowCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    gap: 10,
    marginVertical: 14,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#E2E8F0',
  },
  dividerText: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#94A3B8',
    letterSpacing: 0.7,
  },
  ssoRow: {
    flexDirection: 'row',
    width: '100%',
    gap: 10,
  },
  appleBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#000000',
    borderRadius: 14,
    paddingVertical: 12,
    marginBottom: 10,
  },
  appleBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  googleBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  googleText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#334155',
  },
  uwoBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#DDD6FE',
  },
  boltCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FEF9C3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  uwoText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#6D28D9',
  },
  loginRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
  },
  loginPrompt: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#64748B',
  },
  loginLink: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#6366F1',
  },
  backDashboardPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 999,
    shadowColor: '#4F46E5',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  backCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  backDashboardText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#334155',
    letterSpacing: 0.6,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  modalCard: {
    width: '100%',
    maxWidth: 400,
    alignSelf: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 18,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 10,
  },
  roleOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  roleOptionActive: {
    backgroundColor: '#F3EEFF',
  },
  roleOptionText: {
    fontSize: 14,
    color: '#334155',
    fontWeight: '600',
  },
  roleOptionTextActive: {
    color: '#6D4AFF',
    fontWeight: '700',
  },
});

