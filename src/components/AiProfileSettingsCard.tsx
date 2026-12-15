import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { AppTextInput } from './AppTextInput';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { getAiProfile, updateAiProfile } from '../services/userWorkspaceApi';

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

const LABEL_HI: Record<string, string> = {
  Student: 'छात्र / छात्रा',
  'Working Professional': 'कार्यरत पेशेवर',
  'Software Developer / IT Professional': 'सॉफ्टवेयर डेवलपर / आईटी पेशेवर',
  'Business Owner / Entrepreneur': 'व्यवसाय मालिक / उद्यमी',
  'Freelancer / Consultant': 'फ्रीलांसर / सलाहकार',
  'Teacher / Educator': 'शिक्षक / प्रशिक्षक',
  'Researcher / Academic': 'शोधकर्ता / शिक्षाविद',
  'Job Seeker': 'नौकरी की तलाश में',
  'Content Creator': 'कंटेंट क्रिएटर',
  'Designer / Creative Professional': 'डिज़ाइनर / क्रिएटिव पेशेवर',
  'Government Employee': 'सरकारी कर्मचारी',
  Homemaker: 'गृहिणी',
  'Learning & Education': 'सीखना और शिक्षा',
  'Coding & Software Development': 'कोडिंग और सॉफ्टवेयर डेवलपमेंट',
  'Work & Productivity': 'काम और उत्पादकता',
  'Business & Entrepreneurship': 'व्यवसाय और उद्यमिता',
  'Research & Analysis': 'शोध और विश्लेषण',
  'Writing & Content Creation': 'लेखन और कंटेंट निर्माण',
  'Career & Job Preparation': 'करियर और नौकरी की तैयारी',
  'Marketing & Social Media': 'मार्केटिंग और सोशल मीडिया',
  'Data Analysis': 'डेटा विश्लेषण',
  'Creative Ideas & Brainstorming': 'रचनात्मक विचार और मंथन',
  'Personal Assistance & Daily Tasks': 'व्यक्तिगत सहायता और दैनिक कार्य',
  Other: 'अन्य',
};

export function AiProfileSettingsCard({ defaultExpanded = false }: { defaultExpanded?: boolean }) {
  const { user, isAuthenticated, updateLocalUser } = useAuth();
  const { language } = useLanguage();
  const isHindi = language?.name === 'Hindi';
  const { colors } = useTheme();
  const [roles, setRoles] = useState<string[]>([]);
  const [customRole, setCustomRole] = useState('');
  const [interests, setInterests] = useState<string[]>([]);
  const [customInterests, setCustomInterests] = useState('');
  const [aboutUser, setAboutUser] = useState('');
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');

  useEffect(() => {
    if (!isAuthenticated) return;
    let mounted = true;
    getAiProfile()
      .then((p) => {
        if (!mounted) return;
        setRoles(p.roles || []);
        setCustomRole(p.customRole || '');
        setInterests(p.interests || []);
        setCustomInterests(p.customInterests || '');
        setAboutUser(p.aboutUser || '');
        setUpdatedAt(p.profileUpdatedAt || null);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [isAuthenticated]);

  if (!isAuthenticated || !user) return null;

  const toggle = (list: string[], setList: (v: string[]) => void, item: string) => {
    setSavedMsg('');
    setList(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  };

  const handleSave = async () => {
    setSaving(true);
    setSavedMsg('');
    try {
      const res = await updateAiProfile({
        roles,
        customRole: roles.includes('Other') ? customRole.trim() : '',
        interests,
        customInterests: interests.includes('Other') ? customInterests.trim() : '',
        aboutUser: aboutUser.trim(),
        onboardingCompleted: true,
        onboardingSnoozed: false,
        chatsSinceOnboardingSkip: 0,
      });
      if (res.personalizations) {
        updateLocalUser({ personalizations: res.personalizations });
      }
      setUpdatedAt(res.userProfile?.profileUpdatedAt || new Date().toISOString());
      setSavedMsg('AI profile saved.');
      setExpanded(false);
    } catch {
      setSavedMsg('Failed to save AI profile.');
    } finally {
      setSaving(false);
    }
  };

  if (!defaultExpanded) {
    return (
      <View
        style={[
          styles.card,
          { backgroundColor: colors.cardBg, borderColor: colors.cardBorder },
        ]}
      >
        <View style={styles.header}>
          <LinearGradient colors={['#4F46E5', '#7C3AED']} style={styles.badge}>
            <Ionicons name="person-circle-outline" size={20} color="#FFFFFF" />
          </LinearGradient>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: colors.textDark }]}>
              {isHindi ? 'एआई व्यक्तिगत संदर्भ' : 'AI Personal Context'}
            </Text>
          </View>
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => router.push('/ai-profile')}
          >
            <LinearGradient colors={['#4F46E5', '#7C3AED']} style={styles.saveBtn}>
              <Text style={styles.saveText}>{isHindi ? 'संपादित करें' : 'Edit'}</Text>
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.flatWrap}>
      <Text style={[styles.label, { color: colors.primary }]}>
        {isHindi ? 'भूमिकाएँ' : 'ROLES'}
      </Text>
      <View style={styles.chipWrap}>
        {ROLE_OPTIONS.map((opt) => {
          const active = roles.includes(opt);
          return (
            <TouchableOpacity
              key={opt}
              activeOpacity={0.8}
              onPress={() => toggle(roles, setRoles, opt)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? colors.primary : colors.inputBg,
                  borderColor: active ? colors.primary : colors.cardBorder,
                },
              ]}
            >
              <Text style={[styles.chipText, { color: active ? '#FFFFFF' : colors.textDark }]}>
                {isHindi ? LABEL_HI[opt] || opt : opt}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {roles.includes('Other') && (
        <AppTextInput
          value={customRole}
          editable={!saving}
          showSoftInputOnFocus
          onChangeText={setCustomRole}
          placeholder="Tell us what you do..."
          placeholderTextColor={colors.textMuted}
          style={[
            styles.input,
            { backgroundColor: colors.inputBg, borderColor: colors.cardBorder, color: colors.textDark },
          ]}
        />
      )}

      <Text style={[styles.label, { color: colors.primary, marginTop: 18 }]}>
        {isHindi ? 'मुख्य उपयोग / रुचियाँ' : 'MAINLY USE AISA FOR / INTERESTS'}
      </Text>
      <View style={styles.chipWrap}>
        {USE_CASE_OPTIONS.map((opt) => {
          const active = interests.includes(opt);
          return (
            <TouchableOpacity
              key={opt}
              activeOpacity={0.8}
              onPress={() => toggle(interests, setInterests, opt)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? colors.primary : colors.inputBg,
                  borderColor: active ? colors.primary : colors.cardBorder,
                },
              ]}
            >
              <Text style={[styles.chipText, { color: active ? '#FFFFFF' : colors.textDark }]}>
                {isHindi ? LABEL_HI[opt] || opt : opt}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {interests.includes('Other') && (
        <AppTextInput
          value={customInterests}
          editable={!saving}
          showSoftInputOnFocus
          onChangeText={setCustomInterests}
          placeholder="Custom use case..."
          placeholderTextColor={colors.textMuted}
          style={[
            styles.input,
            { backgroundColor: colors.inputBg, borderColor: colors.cardBorder, color: colors.textDark },
          ]}
        />
      )}

      <Text style={[styles.label, { color: colors.primary, marginTop: 18 }]}>
        {isHindi ? 'मेरे बारे में' : 'ABOUT ME'}
      </Text>
      <AppTextInput
        value={aboutUser}
        editable={!saving}
        showSoftInputOnFocus
        onChangeText={setAboutUser}
        multiline
        numberOfLines={3}
        textAlignVertical="top"
        placeholder={
          isHindi
            ? 'AISA को अपने, अपने काम, रुचियों या वर्तमान प्रोजेक्ट्स के बारे में बताएं...'
            : 'Tell AISA about yourself, your work, interests, or current projects...'
        }
        placeholderTextColor={colors.textMuted}
        style={[
          styles.textarea,
          { backgroundColor: colors.inputBg, borderColor: colors.cardBorder, color: colors.textDark },
        ]}
      />

      <View style={styles.footer}>
        <Text style={[styles.savedText, { color: colors.textMuted }]}>{savedMsg}</Text>
        <TouchableOpacity disabled={saving} activeOpacity={0.85} onPress={() => void handleSave()}>
          <LinearGradient colors={['#4F46E5', '#7C3AED']} style={styles.saveBtn}>
            <Text style={styles.saveText}>
              {saving ? (isHindi ? 'सहेजा जा रहा है...' : 'Saving...') : isHindi ? 'एआई प्रोफ़ाइल सहेजें' : 'Save AI Profile'}
            </Text>
          </LinearGradient>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flatWrap: {
    paddingVertical: 4,
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    marginTop: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  badge: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  label: {
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 10,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '500',
  },
  input: {
    marginTop: 10,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
  },
  textarea: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
    minHeight: 80,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
  },
  savedText: {
    fontSize: 12,
    fontWeight: '600',
  },
  saveBtn: {
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  saveText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});

