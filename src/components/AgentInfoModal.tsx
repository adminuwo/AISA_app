import React, { useMemo, useState } from 'react';
import {
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Path, SvgUri } from 'react-native-svg';
import { TranslationStrings } from '../constants/i18n';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { NormalizedAgent } from '../services/aiMallApi';
import {
  getAgentAppLinks,
  getFlagshipAgentLocalLogo,
} from '../utils/marketplaceAgents';

interface AgentInfoModalProps {
  agent: NormalizedAgent | null;
  allAgents: NormalizedAgent[];
  isAuthenticated?: boolean;
  onClose: () => void;
  onSelectAgent: (agent: NormalizedAgent) => void;
  onRequireLogin?: (actionLabel: string) => void;
}

const API_CATEGORY_LABEL_MAP: Record<string, string> = {
  business: 'BUSINESS',
  'business os': 'BUSINESS OS',
  'data & intelligence': 'DATA & INTELLIGENCE',
  'sales & marketing': 'SALES & MARKETING',
  'hr & finance': 'HR & FINANCE',
  'design & creative': 'DESIGN & CREATIVE',
  medical: 'MEDICAL & HEALTH AI',
  'medical & health ai': 'MEDICAL & HEALTH AI',
  upcoming: 'SOON',
  soon: 'SOON',
};

const API_CATEGORY_KEY_MAP: Record<string, keyof TranslationStrings> = {
  business: 'catBusiness',
  'business os': 'catBusiness',
  'data & intelligence': 'catData',
  'sales & marketing': 'catSales',
  'hr & finance': 'catHr',
  'design & creative': 'catDesign',
  medical: 'catMedical',
  'medical & health ai': 'catMedical',
  upcoming: 'catSoon',
  soon: 'catSoon',
};

function getDisplayCategoryKey(raw?: string): keyof TranslationStrings | null {
  if (!raw) return 'catBusiness';
  const normalized = raw.trim().toLowerCase();
  return API_CATEGORY_KEY_MAP[normalized] || null;
}

function getDisplayCategory(raw?: string): string {
  if (!raw) return 'BUSINESS';
  const normalized = raw.trim().toLowerCase();
  return API_CATEGORY_LABEL_MAP[normalized] || raw.trim().toUpperCase();
}

function PlayStoreIcon({ size = 22 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M3.609 1.814L13.792 12 3.61 22.186a2.023 2.023 0 0 1-.61-1.465V3.279c0-.57.228-1.096.609-1.465z"
        fill="#00C1FF"
      />
      <Path
        d="M17.24 8.552l-3.448 3.448 3.448 3.448 3.905-2.231a1.442 1.442 0 0 0 0-2.434l-3.905-2.231z"
        fill="#FFC800"
      />
      <Path
        d="M3.609 1.814l10.183 10.186 3.448-3.448L5.59 1.258a1.996 1.996 0 0 0-1.981.556z"
        fill="#00F076"
      />
      <Path
        d="M13.792 12L3.61 22.186c.557.557 1.425.688 1.98.372l11.65-6.656-3.448-3.902z"
        fill="#FF3A44"
      />
    </Svg>
  );
}

function CircularAvatar({
  uri,
  name,
  size,
}: {
  uri: string | null;
  name: string;
  size: number;
}) {
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const failed = Boolean(uri && failedUri === uri);
  const innerSize = size * 0.72;

  const localLogo = getFlagshipAgentLocalLogo(name, uri);
  const isDefaultAisaSvg = Boolean(uri && uri.toLowerCase().includes('aisalogo.svg'));

  if (isDefaultAisaSvg && localLogo) {
    return (
      <View
        style={[
          styles.avatarCircle,
          { width: size, height: size, borderRadius: size / 2 },
        ]}
      >
        <Image
          source={localLogo}
          style={{ width: innerSize, height: innerSize }}
          resizeMode="contain"
        />
      </View>
    );
  }

  if (!uri || failed) {
    if (localLogo) {
      return (
        <View
          style={[
            styles.avatarCircle,
            { width: size, height: size, borderRadius: size / 2 },
          ]}
        >
          <Image
            source={localLogo}
            style={{ width: innerSize, height: innerSize }}
            resizeMode="contain"
          />
        </View>
      );
    }
    const initials =
      name
        .replace(/[^a-zA-Z0-9 ]/g, '')
        .trim()
        .slice(0, 2)
        .toUpperCase() || 'AI';
    return (
      <View
        style={[
          styles.avatarCircle,
          styles.monogramCircle,
          { width: size, height: size, borderRadius: size / 2 },
        ]}
      >
        <Text style={[styles.monogramText, { fontSize: size * 0.34 }]}>
          {initials}
        </Text>
      </View>
    );
  }

  if (uri.toLowerCase().endsWith('.svg')) {
    return (
      <View
        style={[
          styles.avatarCircle,
          { width: size, height: size, borderRadius: size / 2 },
        ]}
      >
        <SvgUri
          uri={uri}
          width={innerSize}
          height={innerSize}
          onError={() => setFailedUri(uri)}
        />
      </View>
    );
  }

  return (
    <View
      style={[
        styles.avatarCircle,
        { width: size, height: size, borderRadius: size / 2 },
      ]}
    >
      <Image
        source={{ uri }}
        style={{ width: innerSize, height: innerSize }}
        resizeMode="contain"
        onError={() => setFailedUri(uri)}
      />
    </View>
  );
}

/**
 * Rich agent details popup matching AI Mall Marketplace's Agent Info card:
 * logo, category badge, description, Mobile & Web launch buttons,
 * "MORE IN <CATEGORY>" 2-column related agent cards, and bottom CANCEL button.
 */
export function AgentInfoModal({
  agent,
  allAgents,
  isAuthenticated = false,
  onClose,
  onSelectAgent,
  onRequireLogin,
}: AgentInfoModalProps) {
  const { colors } = useTheme();
  const { t } = useLanguage();

  const relatedAgents = useMemo(() => {
    if (!agent) return [];
    const currentId = agent.id || agent._id;
    const currentCategory = getDisplayCategory(agent.category);
    return allAgents
      .filter(
        (item) =>
          (item.id || item._id) !== currentId &&
          getDisplayCategory(item.category) === currentCategory
      )
      .slice(0, 4);
  }, [agent, allAgents]);

  if (!agent) return null;

  const categoryKey = getDisplayCategoryKey(agent.category);
  const categoryLabel = categoryKey
    ? t(categoryKey)
    : getDisplayCategory(agent.category);
  const appLinks = getAgentAppLinks(agent);
  const hasLinks = Boolean(appLinks.playStore || appLinks.appStore || appLinks.web);
  const domainLabel = appLinks.web.replace(/^https?:\/\//, '').replace(/\/$/, '');

  const handleLaunchUrl = (url: string, actionLabel: string) => {
    if (!isAuthenticated) {
      if (onRequireLogin) {
        onRequireLogin(actionLabel);
      } else {
        onClose();
      }
      return;
    }
    void Linking.openURL(url);
  };

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.cardBg,
              borderColor: colors.cardBorder,
            },
          ]}
        >
          <ScrollView
            showsVerticalScrollIndicator={false}
            bounces={false}
          >
            {/* Top Tinted Header Block */}
            <View
              style={[
                styles.topSection,
                {
                  backgroundColor: colors.isDark ? colors.surfaceBg : '#E5EBF3',
                  borderBottomColor: colors.borderLight,
                },
              ]}
            >
              <TouchableOpacity
                onPress={onClose}
                style={[
                  styles.closeBtn,
                  { backgroundColor: colors.isDark ? colors.cardBg : 'rgba(255,255,255,0.75)' },
                ]}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityRole="button"
                accessibilityLabel="Close agent details"
              >
                <Ionicons name="close" size={18} color={colors.textMuted} />
              </TouchableOpacity>

              <View style={styles.heroRow}>
                <CircularAvatar
                  uri={agent.resolvedAvatar}
                  name={agent.agentName}
                  size={74}
                />

                <View style={styles.heroInfo}>
                  <Text style={[styles.agentTitle, { color: colors.textDark }]}>
                    {agent.agentName}
                  </Text>
                  <View style={[styles.categoryPill, { backgroundColor: colors.pillBg }]}>
                    <Text style={[styles.categoryPillText, { color: colors.primaryText }]}>
                      {categoryLabel}
                    </Text>
                  </View>
                  <Text style={[styles.agentDesc, { color: colors.textMuted }]}>
                    {agent.description || t('agentFallbackDesc')}
                  </Text>
                </View>
              </View>

              {hasLinks ? (
                <View style={[styles.linksDividerWrap, { borderTopColor: colors.borderLight }]}>
                  <View style={styles.linksHeaderRow}>
                    <Text style={[styles.linksHeaderTitle, { color: colors.textMuted }]}>
                      {t('agentAvailableOn')}
                    </Text>
                    {appLinks.playStore || appLinks.appStore ? (
                      <View style={[styles.officialPill, { backgroundColor: colors.pillBg }]}>
                        <Text style={[styles.officialPillText, { color: colors.primaryText }]}>
                          {t('agentOfficialApps')}
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  {appLinks.playStore || appLinks.appStore ? (
                    <View style={styles.storeRow}>
                      {appLinks.playStore ? (
                        <TouchableOpacity
                          onPress={() =>
                            handleLaunchUrl(appLinks.playStore, 'open or install marketplace agents')
                          }
                          activeOpacity={0.85}
                          style={styles.storeBtn}
                        >
                          <PlayStoreIcon size={22} />
                          <View style={styles.flex}>
                            <Text style={styles.storeSub}>{t('agentGetItOn')}</Text>
                            <Text style={styles.storeTitle}>Google Play</Text>
                          </View>
                          <Ionicons name="open-outline" size={13} color="#94A3B8" />
                        </TouchableOpacity>
                      ) : null}

                      {appLinks.appStore ? (
                        <TouchableOpacity
                          onPress={() =>
                            handleLaunchUrl(appLinks.appStore, 'open or install marketplace agents')
                          }
                          activeOpacity={0.85}
                          style={styles.storeBtn}
                        >
                          <Ionicons name="logo-apple" size={23} color="#FFFFFF" />
                          <View style={styles.flex}>
                            <Text style={styles.storeSub}>{t('agentDownloadOn')}</Text>
                            <Text style={styles.storeTitle}>App Store</Text>
                          </View>
                          <Ionicons name="open-outline" size={13} color="#94A3B8" />
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  ) : null}

                  {appLinks.web ? (
                    <TouchableOpacity
                      onPress={() =>
                        handleLaunchUrl(appLinks.web, 'launch marketplace agents')
                      }
                      activeOpacity={0.85}
                      style={[
                        styles.webBtn,
                        {
                          backgroundColor: colors.isDark ? colors.pillBg : '#F5F3FF',
                          borderColor: colors.isDark ? colors.cardBorder : '#DDD6FE',
                        },
                      ]}
                    >
                      <Ionicons name="globe-outline" size={15} color={colors.primaryText} />
                      <Text
                        style={[styles.webBtnText, { color: colors.primaryText }]}
                        numberOfLines={1}
                      >
                        {t('agentLaunchWeb')} ({domainLabel || 'Open'})
                      </Text>
                      <Ionicons name="open-outline" size={13} color={colors.primaryText} />
                    </TouchableOpacity>
                  ) : null}
                </View>
              ) : null}
            </View>

            {/* Bottom Related Agents Section */}
            <View
              style={[
                styles.bottomSection,
                { backgroundColor: colors.isDark ? colors.bgTop : '#FFFFFF' },
              ]}
            >
              <Text style={[styles.moreHeading, { color: colors.textDark }]}>
                {t('agentMoreIn')} {categoryLabel}
              </Text>

              {relatedAgents.length === 0 ? (
                <Text style={[styles.emptyRelated, { color: colors.textMuted }]}>
                  {t('agentNoOtherApps')}
                </Text>
              ) : (
                <View style={styles.relatedGrid}>
                  {relatedAgents.map((other) => (
                    <TouchableOpacity
                      key={other.id || other._id}
                      onPress={() => onSelectAgent(other)}
                      activeOpacity={0.8}
                      style={[
                        styles.relatedCard,
                        {
                          backgroundColor: colors.isDark ? colors.surfaceBg : '#FAFAFC',
                          borderColor: colors.borderLight,
                        },
                      ]}
                    >
                      <CircularAvatar
                        uri={other.resolvedAvatar}
                        name={other.agentName}
                        size={38}
                      />
                      <View style={styles.flex}>
                        <Text
                          style={[styles.relatedTitle, { color: colors.textDark }]}
                          numberOfLines={1}
                        >
                          {other.agentName.toUpperCase()}
                        </Text>
                        <Text style={[styles.relatedAction, { color: colors.primaryText }]}>
                          {t('agentViewInfo')}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>
              )}

              <View
                style={[
                  styles.footerDivider,
                  { borderTopColor: colors.borderLight },
                ]}
              >
                <TouchableOpacity
                  onPress={onClose}
                  activeOpacity={0.82}
                  style={[
                    styles.cancelBtn,
                    colors.isDark && {
                      backgroundColor: 'rgba(239, 68, 68, 0.14)',
                      borderColor: 'rgba(239, 68, 68, 0.35)',
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Cancel"
                >
                  <Text style={styles.cancelBtnText}>{t('agentCancelUpper')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.56)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 24,
  },
  card: {
    width: '100%',
    maxWidth: 440,
    maxHeight: '90%',
    borderRadius: 28,
    overflow: 'hidden',
    borderWidth: 1,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.25,
    shadowRadius: 26,
    elevation: 14,
  },
  flex: {
    flex: 1,
  },
  topSection: {
    padding: 18,
    borderBottomWidth: 1,
  },
  closeBtn: {
    position: 'absolute',
    top: 14,
    right: 14,
    zIndex: 10,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    paddingRight: 28,
  },
  avatarCircle: {
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    shadowColor: '#334155',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 3,
  },
  monogramCircle: {
    backgroundColor: '#6366F1',
  },
  monogramText: {
    fontWeight: '800',
    color: '#FFFFFF',
  },
  heroInfo: {
    flex: 1,
    alignItems: 'flex-start',
    gap: 6,
  },
  agentTitle: {
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: -0.2,
  },
  categoryPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  categoryPillText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  agentDesc: {
    fontSize: 12.5,
    lineHeight: 18,
    fontWeight: '500',
  },
  linksDividerWrap: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    gap: 10,
  },
  linksHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  linksHeaderTitle: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  officialPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  officialPillText: {
    fontSize: 9.5,
    fontWeight: '700',
  },
  storeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  storeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#050507',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  storeSub: {
    fontSize: 8,
    fontWeight: '700',
    color: '#94A3B8',
    letterSpacing: 0.4,
  },
  storeTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  webBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  webBtnText: {
    fontSize: 12,
    fontWeight: '700',
    flexShrink: 1,
  },
  bottomSection: {
    padding: 18,
  },
  moreHeading: {
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 0.8,
    marginBottom: 12,
  },
  emptyRelated: {
    fontSize: 12.5,
    fontStyle: 'italic',
    textAlign: 'center',
    paddingVertical: 14,
  },
  relatedGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  relatedCard: {
    width: '48%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 16,
    borderWidth: 1,
  },
  relatedTitle: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  relatedAction: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.5,
    marginTop: 2,
  },
  footerDivider: {
    marginTop: 18,
    paddingTop: 14,
    borderTopWidth: 1,
    alignItems: 'center',
  },
  cancelBtn: {
    minWidth: 150,
    paddingHorizontal: 28,
    paddingVertical: 13,
    borderRadius: 20,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontSize: 11.5,
    fontWeight: '900',
    letterSpacing: 1,
    color: '#EF4444',
  },
});

