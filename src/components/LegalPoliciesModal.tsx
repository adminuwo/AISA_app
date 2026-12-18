import React, { useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';

export type LegalTab = 'privacy' | 'terms' | 'cookies';

interface LegalPoliciesModalProps {
  visible: boolean;
  initialTab?: LegalTab;
  onClose: () => void;
}

/**
 * Full-page Privacy Policy, Terms of Service, and Cookie Policy viewer
 * shared by Profile & Signup screens.
 */
export function LegalPoliciesModal({
  visible,
  initialTab = 'privacy',
  onClose,
}: LegalPoliciesModalProps) {
  const { colors } = useTheme();
  const { t } = useLanguage();
  const [legalTab, setLegalTab] = useState<LegalTab>(initialTab);
  const openKey = `${visible}:${initialTab}`;
  const [prevOpenKey, setPrevOpenKey] = useState(openKey);
  if (openKey !== prevOpenKey) {
    setPrevOpenKey(openKey);
    if (visible) {
      setLegalTab(initialTab);
    }
  }

  return (
    <Modal
      visible={visible}
      transparent={false}
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <LinearGradient
        colors={[colors.bgTop, colors.bgMid, colors.bgBottom]}
        locations={[0, 0.55, 1]}
        style={styles.gradient}
      >
        <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
          <View style={styles.pageWrapper}>
            <View style={styles.topBar}>
              <TouchableOpacity
                onPress={onClose}
                style={[styles.backBtn, { backgroundColor: colors.backBtnBg }]}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                accessibilityRole="button"
                accessibilityLabel="Close Privacy and Terms"
              >
                <Ionicons name="arrow-back" size={20} color={colors.textDark} />
              </TouchableOpacity>
              <Text style={[styles.screenTitle, { color: colors.textDark }]}>
                {t('legalTitle')}
              </Text>
              <View style={styles.headerSpacer} />
            </View>

            <View
              style={[
                styles.tabBar,
                {
                  backgroundColor: colors.cardBg,
                  borderColor: colors.cardBorder,
                },
              ]}
            >
              <TouchableOpacity
                onPress={() => setLegalTab('privacy')}
                style={[
                  styles.tabBtn,
                  legalTab === 'privacy' && { backgroundColor: colors.primary },
                ]}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.tabText,
                    { color: legalTab === 'privacy' ? '#FFFFFF' : colors.textMuted },
                  ]}
                >
                  {t('legalTabPrivacy')}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setLegalTab('terms')}
                style={[
                  styles.tabBtn,
                  legalTab === 'terms' && { backgroundColor: colors.primary },
                ]}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.tabText,
                    { color: legalTab === 'terms' ? '#FFFFFF' : colors.textMuted },
                  ]}
                >
                  {t('legalTabTerms')}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setLegalTab('cookies')}
                style={[
                  styles.tabBtn,
                  legalTab === 'cookies' && { backgroundColor: colors.primary },
                ]}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.tabText,
                    { color: legalTab === 'cookies' ? '#FFFFFF' : colors.textMuted },
                  ]}
                >
                  {t('legalTabCookies')}
                </Text>
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.pageScroll}
              contentContainerStyle={styles.pageScrollContent}
              showsVerticalScrollIndicator={false}
            >
              {legalTab === 'privacy' ? (
                <>
                  <View style={styles.sectionBlock}>
                    <Text style={[styles.sectionTitle, { color: colors.primaryText }]}>
                      {t('legalPrivacy1Title')}
                    </Text>
                    <Text style={[styles.bodyText, { color: colors.textDark }]}>
                      {t('legalPrivacy1Body')}
                    </Text>
                  </View>

                  <View style={[styles.divider, { backgroundColor: colors.borderLight }]} />

                  <View style={styles.sectionBlock}>
                    <Text style={[styles.sectionTitle, { color: colors.primaryText }]}>
                      {t('legalPrivacy2Title')}
                    </Text>
                    <Text style={[styles.bodyText, { color: colors.textDark }]}>
                      {t('legalPrivacy2Body')}
                    </Text>
                  </View>

                  <View style={[styles.divider, { backgroundColor: colors.borderLight }]} />

                  <View style={styles.sectionBlock}>
                    <Text style={[styles.sectionTitle, { color: colors.primaryText }]}>
                      {t('legalPrivacy3Title')}
                    </Text>
                    <Text style={[styles.bodyText, { color: colors.textDark }]}>
                      {t('legalPrivacy3Body')}
                    </Text>
                  </View>

                  <View style={[styles.divider, { backgroundColor: colors.borderLight }]} />

                  <View style={styles.sectionBlock}>
                    <Text style={[styles.sectionTitle, { color: colors.primaryText }]}>
                      {t('legalPrivacy4Title')}
                    </Text>
                    <Text style={[styles.bodyText, { color: colors.textDark }]}>
                      {t('legalPrivacy4Body')}
                    </Text>
                  </View>

                  <View style={[styles.divider, { backgroundColor: colors.borderLight }]} />

                  <View style={styles.sectionBlock}>
                    <Text style={[styles.sectionTitle, { color: colors.primaryText }]}>
                      {t('legalPrivacy5Title')}
                    </Text>
                    <Text style={[styles.bodyText, { color: colors.textDark }]}>
                      {t('legalPrivacy5Body')}
                    </Text>
                  </View>
                </>
              ) : legalTab === 'terms' ? (
                <>
                  <Text style={[styles.metaLine, { color: colors.textMuted }]}>
                    {t('legalTermsMeta')}
                  </Text>

                  <View style={styles.sectionBlock}>
                    <Text style={[styles.sectionTitle, { color: colors.primaryText }]}>
                      {t('legalTerms1Title')}
                    </Text>
                    <Text style={[styles.bodyText, { color: colors.textDark }]}>
                      {t('legalTerms1Body')}
                    </Text>
                  </View>

                  <View style={[styles.divider, { backgroundColor: colors.borderLight }]} />

                  <View style={styles.sectionBlock}>
                    <Text style={[styles.sectionTitle, { color: colors.primaryText }]}>
                      {t('legalTerms2Title')}
                    </Text>
                    <Text style={[styles.bodyText, { color: colors.textDark }]}>
                      {t('legalTerms2Body')}
                    </Text>
                  </View>

                  <View style={[styles.divider, { backgroundColor: colors.borderLight }]} />

                  <View style={styles.sectionBlock}>
                    <Text style={[styles.sectionTitle, { color: colors.primaryText }]}>
                      {t('legalTerms3Title')}
                    </Text>
                    <Text style={[styles.bodyText, { color: colors.textDark }]}>
                      {t('legalTerms3Body')}
                    </Text>
                  </View>

                  <View style={[styles.divider, { backgroundColor: colors.borderLight }]} />

                  <View style={styles.sectionBlock}>
                    <Text style={[styles.sectionTitle, { color: colors.primaryText }]}>
                      {t('legalTerms4Title')}
                    </Text>
                    <Text style={[styles.bodyText, { color: colors.textDark }]}>
                      {t('legalTerms4Body')}
                    </Text>
                  </View>

                  <View style={[styles.divider, { backgroundColor: colors.borderLight }]} />

                  <View style={styles.sectionBlock}>
                    <Text style={[styles.sectionTitle, { color: colors.primaryText }]}>
                      {t('legalTerms5Title')}
                    </Text>
                    <Text style={[styles.bodyText, { color: colors.textDark }]}>
                      {t('legalTerms5Body')}
                    </Text>
                  </View>

                  <View style={[styles.divider, { backgroundColor: colors.borderLight }]} />

                  <View style={styles.sectionBlock}>
                    <Text style={[styles.sectionTitle, { color: colors.primaryText }]}>
                      {t('legalTerms6Title')}
                    </Text>
                    <Text style={[styles.bodyText, { color: colors.textDark }]}>
                      {t('legalTerms6Body')}
                    </Text>
                  </View>
                </>
              ) : (
                <>
                  <View style={styles.sectionBlock}>
                    <Text style={[styles.sectionTitle, { color: colors.primaryText }]}>
                      {t('legalCookie1Title')}
                    </Text>
                    <Text style={[styles.bodyText, { color: colors.textDark }]}>
                      {t('legalCookie1Body')}
                    </Text>
                  </View>

                  <View style={[styles.divider, { backgroundColor: colors.borderLight }]} />

                  <View style={styles.sectionBlock}>
                    <Text style={[styles.sectionTitle, { color: colors.primaryText }]}>
                      {t('legalCookie2Title')}
                    </Text>
                    <Text style={[styles.bodyText, { color: colors.textDark }]}>
                      {t('legalCookie2Body')}
                    </Text>
                  </View>

                  <View style={[styles.divider, { backgroundColor: colors.borderLight }]} />

                  <View style={styles.sectionBlock}>
                    <Text style={[styles.sectionTitle, { color: colors.primaryText }]}>
                      {t('legalCookie3Title')}
                    </Text>
                    <Text style={[styles.bodyText, { color: colors.textDark }]}>
                      {t('legalCookie3Body')}
                    </Text>
                  </View>

                  <View style={[styles.divider, { backgroundColor: colors.borderLight }]} />

                  <View style={styles.sectionBlock}>
                    <Text style={[styles.sectionTitle, { color: colors.primaryText }]}>
                      {t('legalCookie4Title')}
                    </Text>
                    <Text style={[styles.bodyText, { color: colors.textDark }]}>
                      {t('legalCookie4Body')}
                    </Text>
                  </View>
                </>
              )}
            </ScrollView>
          </View>
        </SafeAreaView>
      </LinearGradient>
    </Modal>
  );
}

const styles = StyleSheet.create({
  gradient: { flex: 1 },
  safeArea: { flex: 1 },
  pageWrapper: {
    flex: 1,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingTop: 8,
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
    alignItems: 'center',
    justifyContent: 'center',
  },
  screenTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  headerSpacer: {
    width: 38,
  },
  tabBar: {
    flexDirection: 'row',
    borderRadius: 12,
    borderWidth: 1,
    padding: 4,
    gap: 6,
    marginTop: 8,
    marginBottom: 12,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  pageScroll: {
    flex: 1,
  },
  pageScrollContent: {
    paddingHorizontal: 4,
    paddingTop: 6,
    paddingBottom: 32,
  },
  sectionBlock: {
    paddingVertical: 10,
    gap: 6,
  },
  divider: {
    height: 1,
    marginVertical: 4,
  },
  metaLine: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 4,
    marginBottom: 4,
  },
  sectionTitle: {
    fontSize: 14.5,
    fontWeight: '800',
  },
  bodyText: {
    fontSize: 13.5,
    lineHeight: 20.5,
  },
});

