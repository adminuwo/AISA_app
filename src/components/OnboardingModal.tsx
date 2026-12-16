import React, { useState } from 'react';
import { usePathname } from 'expo-router';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { AppTextInput } from './AppTextInput';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { updateAiProfile } from '../services/userWorkspaceApi';

const ROLE_OPTIONS = [
  'Student',
  'Working Professional',
  'Software Developer / IT Professional',
  'Business Owner / Entrepreneur',
  'Freelancer / Consultant',
  'Teacher / Educator',
  'Researcher / Academic',
  'Job Seeker',
  'Content Creator',
  'Designer / Creative Professional',
  'Government Employee',
  'Homemaker',
  'Other',
];

const USE_CASE_OPTIONS = [
  'Learning & Education',
  'Coding & Software Development',
  'Work & Productivity',
  'Business & Entrepreneurship',
  'Research & Analysis',
  'Writing & Content Creation',
  'Career & Job Preparation',
  'Marketing & Social Media',
  'Data Analysis',
  'Creative Ideas & Brainstorming',
  'Personal Assistance & Daily Tasks',
  'Other',
];

export function OnboardingModal() {
  const pathname = usePathname();
  const { user, isAuthenticated, updateLocalUser } = useAuth();
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [roles, setRoles] = useState<string[]>([]);
  const [customRole, setCustomRole] = useState('');
  const [interests, setInterests] = useState<string[]>([]);
  const [customInterests, setCustomInterests] = useState('');
  const [aboutUser, setAboutUser] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const isChatScreen = pathname === '/' || pathname === '/index';
  const visible =
    isChatScreen &&
    isAuthenticated &&
    Boolean(user) &&
    user?.personalizations?.onboardingCompleted !== true &&
    (!user?.personalizations?.onboardingSnoozed ||
      Number(user?.personalizations?.chatsSinceOnboardingSkip || 0) >= 3);

  if (!visible) return null;

  const toggleItem = (list: string[], setList: (v: string[]) => void, item: string) => {
    setError('');
    setList(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  };

  const handleNext = () => {
    setError('');
    if (step === 1) {
      if (!roles.length) {
        setError('Please select at least one option that describes you.');
        return;
      }
      if (roles.includes('Other') && !customRole.trim()) {
        setError('Please tell us what you do.');
        return;
      }
      setStep(2);
      return;
    }
    if (step === 2) {
      if (!interests.length) {
        setError('Please select at least one way you plan to use AISA.');
        return;
      }
      if (interests.includes('Other') && !customInterests.trim()) {
        setError('Please specify your custom use case.');
        return;
      }
      setStep(3);
    }
  };

  const handleSave = async (skipped = false) => {
    setSaving(true);
    setError('');
    const payload = skipped
      ? {
          onboardingCompleted: false,
          onboardingSnoozed: true,
          chatsSinceOnboardingSkip: 0,
        }
      : {
          roles,
          customRole: roles.includes('Other') ? customRole.trim() : '',
          interests,
          customInterests: interests.includes('Other') ? customInterests.trim() : '',
          aboutUser: aboutUser.trim(),
          onboardingCompleted: true,
          onboardingSnoozed: false,
          chatsSinceOnboardingSkip: 0,
        };

    try {
      const res = await updateAiProfile(payload);
      updateLocalUser({
        personalizations: res.personalizations || {
          ...(user?.personalizations || {}),
          onboardingCompleted: Boolean(payload.onboardingCompleted),
          onboardingSnoozed: Boolean(payload.onboardingSnoozed),
          chatsSinceOnboardingSkip: Number(payload.chatsSinceOnboardingSkip || 0),
        },
      });
    } catch {
      updateLocalUser({
        personalizations: {
          ...(user?.personalizations || {}),
          onboardingCompleted: Boolean(payload.onboardingCompleted),
          onboardingSnoozed: Boolean(payload.onboardingSnoozed),
          chatsSinceOnboardingSkip: Number(payload.chatsSinceOnboardingSkip || 0),
        },
      });
    } finally {
      setSaving(false);
    }
  };

  const cardWidth = Math.min(width - 24, 620);
  const maxCardHeight = Math.min(height * 0.88, 760);

  return (
    <View style={styles.overlay}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View
          style={[
            styles.card,
            {
              width: cardWidth,
              maxHeight: maxCardHeight,
              backgroundColor: colors.cardBg,
              borderColor: colors.cardBorder,
            },
          ]}
        >
          {/* Header */}
          <View style={[styles.headerWrap, { borderBottomColor: colors.cardBorder }]}>
            <View style={styles.headerRow}>
              <LinearGradient colors={['#4F46E5', '#7C3AED']} style={styles.iconBadge}>
                <Ionicons name="sparkles" size={20} color="#FFFFFF" />
              </LinearGradient>
              <View style={{ flex: 1 }}>
                <Text style={[styles.title, { color: colors.textDark }]}>
                  Let&apos;s personalize your AISA experience
                </Text>
                <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                  Tell us a little about yourself so AISA can provide more relevant answers and assistance.
                </Text>
              </View>
            </View>
            <View style={styles.progressRow}>
              {[1, 2, 3].map((s) => (
                <View
                  key={s}
                  style={[
                    styles.progressBar,
                    { backgroundColor: s <= step ? colors.primary : colors.cardBorder },
                  ]}
                />
              ))}
              <Text style={[styles.stepLabel, { color: colors.textMuted }]}>
                Step {step} of 3
              </Text>
            </View>
          </View>

          {/* Body */}
          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {step === 1 && (
              <View>
                <Text style={[styles.questionTitle, { color: colors.textDark }]}>
                  Which best describes you?{' '}
                  <Text style={[styles.questionHint, { color: colors.textMuted }]}>
                    (Select all that apply)
                  </Text>
                </Text>
                <View style={styles.chipWrap}>
                  {ROLE_OPTIONS.map((opt) => {
                    const active = roles.includes(opt);
                    return (
                      <TouchableOpacity
                        key={opt}
                        activeOpacity={0.8}
                        onPress={() => toggleItem(roles, setRoles, opt)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? colors.primary : colors.inputBg,
                            borderColor: active ? colors.primary : colors.cardBorder,
                          },
                        ]}
                      >
                        {active && (
                          <Ionicons name="checkmark" size={14} color="#FFFFFF" style={{ marginRight: 4 }} />
                        )}
                        <Text style={[styles.chipText, { color: active ? '#FFFFFF' : colors.textDark }]}>
                          {opt}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                {roles.includes('Other') && (
                  <View style={{ marginTop: 12 }}>
                    <Text style={[styles.inputLabel, { color: colors.textMuted }]}>
                      Tell us what you do.
                    </Text>
                    <AppTextInput
                      value={customRole}
                      editable={!saving}
                      showSoftInputOnFocus
                      onChangeText={(v) => {
                        setError('');
                        setCustomRole(v);
                      }}
                      placeholder="Example: Digital Marketer, Doctor, Lawyer, Farmer, CA, etc."
                      placeholderTextColor={colors.textMuted}
                      style={[
                        styles.input,
                        {
                          backgroundColor: colors.inputBg,
                          borderColor: colors.cardBorder,
                          color: colors.textDark,
                        },
                      ]}
                    />
                  </View>
                )}
              </View>
            )}

            {step === 2 && (
              <View>
                <Text style={[styles.questionTitle, { color: colors.textDark }]}>
                  What do you mainly use AISA for?{' '}
                  <Text style={[styles.questionHint, { color: colors.textMuted }]}>
                    (Select all that apply)
                  </Text>
                </Text>
                <View style={styles.chipWrap}>
                  {USE_CASE_OPTIONS.map((opt) => {
                    const active = interests.includes(opt);
                    return (
                      <TouchableOpacity
                        key={opt}
                        activeOpacity={0.8}
                        onPress={() => toggleItem(interests, setInterests, opt)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? colors.primary : colors.inputBg,
                            borderColor: active ? colors.primary : colors.cardBorder,
                          },
                        ]}
                      >
                        {active && (
                          <Ionicons name="checkmark" size={14} color="#FFFFFF" style={{ marginRight: 4 }} />
                        )}
                        <Text style={[styles.chipText, { color: active ? '#FFFFFF' : colors.textDark }]}>
                          {opt}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                {interests.includes('Other') && (
                  <View style={{ marginTop: 12 }}>
                    <Text style={[styles.inputLabel, { color: colors.textMuted }]}>
                      Tell us what else you use AISA for.
                    </Text>
                    <AppTextInput
                      value={customInterests}
                      editable={!saving}
                      showSoftInputOnFocus
                      onChangeText={(v) => {
                        setError('');
                        setCustomInterests(v);
                      }}
                      placeholder="Describe your custom use case..."
                      placeholderTextColor={colors.textMuted}
                      style={[
                        styles.input,
                        {
                          backgroundColor: colors.inputBg,
                          borderColor: colors.cardBorder,
                          color: colors.textDark,
                        },
                      ]}
                    />
                  </View>
                )}
              </View>
            )}

            {step === 3 && (
              <View>
                <Text style={[styles.questionTitle, { color: colors.textDark }]}>
                  Tell us a little more about yourself.{' '}
                  <Text style={[styles.questionHint, { color: colors.textMuted }]}>
                    (Optional)
                  </Text>
                </Text>
                <AppTextInput
                  value={aboutUser}
                  editable={!saving}
                  showSoftInputOnFocus
                  onChangeText={setAboutUser}
                  multiline
                  numberOfLines={4}
                  textAlignVertical="top"
                  placeholder="Tell AISA about yourself, your work, interests, current projects, or anything that helps it understand you better."
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.textarea,
                    {
                      backgroundColor: colors.inputBg,
                      borderColor: colors.cardBorder,
                      color: colors.textDark,
                    },
                  ]}
                />
                <Text style={[styles.exampleText, { color: colors.textMuted }]}>
                  Example: &ldquo;I&apos;m a computer science student learning web development and preparing for technical interviews.&rdquo;
                </Text>
              </View>
            )}

            {!!error && <Text style={styles.errorText}>{error}</Text>}
          </ScrollView>

          {/* Footer */}
          <View style={[styles.footer, { borderTopColor: colors.cardBorder }]}>
            <View style={styles.footerLeft}>
              {step > 1 && (
                <TouchableOpacity
                  disabled={saving}
                  onPress={() => {
                    setError('');
                    setStep((s) => (s === 3 ? 2 : 1));
                  }}
                  style={[styles.backBtn, { borderColor: colors.cardBorder }]}
                >
                  <Text style={[styles.backText, { color: colors.textDark }]}>Back</Text>
                </TouchableOpacity>
              )}
              {step === 1 && (
                <TouchableOpacity
                  disabled={saving}
                  onPress={() => void handleSave(true)}
                  style={styles.skipBtn}
                >
                  <Text style={[styles.skipText, { color: colors.textMuted }]}>Skip</Text>
                </TouchableOpacity>
              )}
            </View>

            {step < 3 ? (
              <TouchableOpacity activeOpacity={0.85} onPress={handleNext}>
                <LinearGradient colors={['#4F46E5', '#7C3AED']} style={styles.submitBtn}>
                  <Text style={styles.submitText}>Continue</Text>
                </LinearGradient>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                disabled={saving}
                activeOpacity={0.85}
                onPress={() => void handleSave(false)}
              >
                <LinearGradient colors={['#4F46E5', '#7C3AED']} style={styles.submitBtn}>
                  <Text style={styles.submitText}>
                    {saving ? 'Saving...' : 'Finish & Continue'}
                  </Text>
                </LinearGradient>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 9999,
    elevation: 20,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
  },
  card: {
    borderRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
  },
  headerWrap: {
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconBadge: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
  },
  progressBar: {
    flex: 1,
    height: 5,
    borderRadius: 99,
  },
  stepLabel: {
    fontSize: 11,
    fontWeight: '600',
    marginLeft: 6,
  },
  body: {
    flexGrow: 0,
  },
  bodyContent: {
    paddingHorizontal: 18,
    paddingVertical: 16,
  },
  questionTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 10,
  },
  questionHint: {
    fontSize: 12,
    fontWeight: '400',
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
  },
  textarea: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    minHeight: 96,
  },
  exampleText: {
    fontSize: 11,
    marginTop: 8,
  },
  errorText: {
    color: '#EF4444',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 10,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderTopWidth: 1,
  },
  footerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  backBtn: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  backText: {
    fontSize: 13,
    fontWeight: '600',
  },
  skipBtn: {
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  skipText: {
    fontSize: 13,
    fontWeight: '600',
  },
  submitBtn: {
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  submitText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
