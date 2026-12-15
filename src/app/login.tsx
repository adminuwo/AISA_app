import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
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
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useGoogleAuth } from '../hooks/useGoogleAuth';
import { useKeyboardHeight } from '../utils/keyboardDismiss';
import {
  getStoredPendingShareId,
  getStoredRememberedEmail,
  setStoredPendingShareId,
  setStoredRememberedEmail,
} from '../services/secureStorage';

/**
 * Secure AI Gateway Login screen wired to POST /auth/login and POST /auth/google.
 */
export default function LoginScreen() {
  const { login, signInWithApple, appleLoading } = useAuth();
  const { signInWithGoogle, googleLoading } = useGoogleAuth();
  const { t } = useLanguage();
  const params = useLocalSearchParams<{ shareId?: string }>();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const keyboardHeight = useKeyboardHeight();

  useEffect(() => {
    const incomingShareId = params.shareId?.trim();
    if (incomingShareId) {
      void setStoredPendingShareId(incomingShareId);
    }
  }, [params.shareId]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setPassword('');
      setShowPassword(false);
      (async () => {
        const savedEmail = await getStoredRememberedEmail();
        if (!active) return;
        if (savedEmail) {
          setEmail(savedEmail);
          setRememberMe(true);
        } else {
          setEmail('');
          setRememberMe(false);
        }
      })();
      return () => {
        active = false;
      };
    }, [])
  );

  const handleLogin = async () => {
    const cleanEmail = email.trim();
    if (!cleanEmail || !password.trim()) {
      Alert.alert('Missing Credentials', 'Please enter your email and password.');
      return;
    }
    try {
      setSubmitting(true);
      await login(cleanEmail, password);
      if (rememberMe) {
        await setStoredRememberedEmail(cleanEmail);
      } else {
        await setStoredRememberedEmail(null);
        setEmail('');
      }
      setPassword('');
      setShowPassword(false);
      const pendingShareId =
        params.shareId?.trim() || (await getStoredPendingShareId());
      if (pendingShareId) {
        router.replace({ pathname: '/', params: { shareId: pendingShareId } });
      } else {
        router.replace({ pathname: '/', params: { newChat: String(Date.now()) } });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Login failed.';
      if (
        msg.toLowerCase().includes('no account exists') ||
        msg.toLowerCase().includes('not found')
      ) {
        Alert.alert('Account Not Found', msg, [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Sign Up',
            onPress: () =>
              router.push(
                params.shareId
                  ? { pathname: '/signup', params: { shareId: params.shareId } }
                  : '/signup'
              ),
          },
        ]);
      } else {
        Alert.alert('Login Error', msg);
      }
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
    Alert.alert(`${provider} Sign-In`, `Connecting to ${provider} authentication...`);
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
            {/* Main Frosted Card */}
            <LinearGradient
              colors={['#FFFFFF', '#F8FAFC', '#F1F5F9']}
              locations={[0, 0.5, 1]}
              style={styles.card}
            >
              <AisaLogo size={54} />

              <Text style={styles.title}>{t('welcome')}</Text>
              <Text style={styles.subtitle}>{t('signInSubtitle')}</Text>

              {/* Email Field */}
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>{t('emailAddress')}</Text>
                <View style={styles.inputBox}>
                  <View style={styles.inputIconBox}>
                    <Ionicons name="mail-outline" size={16} color="#6366F1" />
                  </View>
                  <TextInput
                    value={email}
                    onChangeText={setEmail}
                    placeholder="name@example.com"
                    placeholderTextColor="#94A3B8"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoComplete="off"
                    textContentType="none"
                    importantForAutofill="no"
                    style={styles.textInput}
                  />
                </View>
              </View>

              {/* Password Field */}
              <View style={styles.fieldGroup}>
                <View style={styles.passwordLabelRow}>
                  <Text style={styles.fieldLabel}>{t('password')}</Text>
                  <TouchableOpacity
                    onPress={() =>
                      router.push({
                        pathname: '/reset-password',
                        params: { from: 'login' },
                      })
                    }
                  >
                    <Text style={styles.forgotText}>{t('forgotPasswordQ')}</Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.inputBox}>
                  <View style={styles.inputIconBox}>
                    <Ionicons name="key-outline" size={16} color="#7C3AED" />
                  </View>
                  <TextInput
                    value={password}
                    onChangeText={setPassword}
                    placeholder={t('securePasswordPlaceholder')}
                    placeholderTextColor="#94A3B8"
                    secureTextEntry={!showPassword}
                    autoComplete="off"
                    textContentType="none"
                    importantForAutofill="no"
                    style={styles.textInput}
                  />
                  <TouchableOpacity
                    onPress={() => setShowPassword((prev) => !prev)}
                    style={styles.eyeToggle}
                    accessibilityRole="button"
                    accessibilityLabel="Toggle password visibility"
                  >
                    <Ionicons
                      name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                      size={16}
                      color="#64748B"
                    />
                  </TouchableOpacity>
                </View>
              </View>

              {/* Remember Me */}
              <TouchableOpacity
                onPress={() => setRememberMe((prev) => !prev)}
                activeOpacity={0.75}
                style={styles.rememberRow}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: rememberMe }}
              >
                <View
                  style={[
                    styles.rememberBox,
                    rememberMe && styles.rememberBoxChecked,
                  ]}
                >
                  {rememberMe ? (
                    <Ionicons name="checkmark" size={12} color="#FFFFFF" />
                  ) : null}
                </View>
                <Text style={styles.rememberText}>{t('rememberMe')}</Text>
              </TouchableOpacity>

              {/* Log In Button */}
              <TouchableOpacity
                onPress={handleLogin}
                disabled={submitting}
                activeOpacity={0.88}
                style={styles.loginBtnWrap}
              >
                <LinearGradient
                  colors={['#7C3AED', '#5B46F6']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.loginBtn}
                >
                  {submitting ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <>
                      <Text style={styles.loginBtnText}>{t('signInBtn')}</Text>
                      <View style={styles.loginArrowCircle}>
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

              {/* Social / SSO Buttons */}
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

              {/* Signup Link */}
              <View style={styles.signupRow}>
                <Text style={styles.signupPrompt}>
                  {t('dontHaveAccount')}{' '}
                </Text>
                <TouchableOpacity onPress={() => router.push('/signup')}>
                  <Text style={styles.signupLink}>{t('createAccountBtn')}</Text>
                </TouchableOpacity>
              </View>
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
    paddingHorizontal: 18,
    paddingVertical: 24,
    gap: 18,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 22,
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
    marginTop: 12,
    letterSpacing: 0.4,
  },
  subtitle: {
    fontSize: 12.5,
    color: '#64748B',
    marginTop: 3,
    marginBottom: 16,
  },
  fieldGroup: {
    width: '100%',
    marginBottom: 12,
  },
  fieldLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#475569',
    letterSpacing: 0.6,
    marginBottom: 6,
  },
  passwordLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  forgotText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#6366F1',
    letterSpacing: 0.4,
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingHorizontal: 10,
    height: 48,
    gap: 10,
    borderWidth: 1,
    borderColor: 'rgba(226, 232, 240, 0.9)',
  },
  inputIconBox: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: '#F3EEFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  textInput: {
    flex: 1,
    fontSize: 13.5,
    color: '#0F172A',
  },
  rememberRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
    paddingHorizontal: 2,
  },
  rememberBox: {
    width: 18,
    height: 18,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: '#A5B4FC',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rememberBoxChecked: {
    backgroundColor: '#6D4AFF',
    borderColor: '#6D4AFF',
  },
  rememberText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#475569',
  },
  eyeToggle: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loginBtnWrap: {
    width: '100%',
    marginTop: 6,
  },
  loginBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 48,
    borderRadius: 16,
    gap: 10,
  },
  loginBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  loginArrowCircle: {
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
    marginVertical: 16,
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
    flexDirection: 'column',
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
    flexDirection: 'column',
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
  signupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 16,
  },
  signupPrompt: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#64748B',
  },
  signupLink: {
    fontSize: 11.5,
    fontWeight: '700',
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
});

