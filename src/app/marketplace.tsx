import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Linking,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { SvgUri } from 'react-native-svg';
import { router } from 'expo-router';
import {
  MARKETPLACE_CATEGORIES,
  MarketplaceCategory,
} from '../constants/theme';
import {
  buyAgent,
  getAgentDetails,
  getMarketplaceAgents,
  getMyAgents,
  NormalizedAgent,
} from '../services/aiMallApi';
import { telemetry } from '../services/firebaseTelemetry';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { LoginRequiredModal } from '../components/LoginRequiredModal';
import { AppTextInput as TextInput } from '../components/AppTextInput';
import { AgentInfoModal } from '../components/AgentInfoModal';
import { AiMallLogo } from '../components/AiMallLogo';
import {
  HorizontalSlideBar,
  useHorizontalSlideBar,
} from '../components/HorizontalSlideBar';
import {
  AgentDownloadTarget,
  getAgentDownloadTarget,
  getFlagshipAgentLocalLogo,
  sortAllCategoryAgents,
} from '../utils/marketplaceAgents';

const API_CATEGORY_MAP: Record<string, Exclude<MarketplaceCategory, 'ALL CATEGORY'>> = {
  business: 'BUSINESS OS',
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

function mapCategoryLabel(rawCategory?: string): Exclude<MarketplaceCategory, 'ALL CATEGORY'> {
  if (!rawCategory) return 'BUSINESS OS';
  const normalized = rawCategory.trim().toLowerCase();
  return API_CATEGORY_MAP[normalized] || 'BUSINESS OS';
}

function AgentAvatar({
  uri,
  name,
  size = 64,
}: {
  uri: string | null;
  name: string;
  size?: number;
}) {
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const failed = Boolean(uri && failedUri === uri);

  const localLogo = getFlagshipAgentLocalLogo(name, uri);
  const isDefaultAisaSvg = Boolean(uri && uri.toLowerCase().includes('aisalogo.svg'));

  if (isDefaultAisaSvg && localLogo) {
    return (
      <Image
        source={localLogo}
        style={{ width: size, height: size, borderRadius: Math.round(size * 0.24) }}
        resizeMode="contain"
      />
    );
  }

  if (!uri || failed) {
    if (localLogo) {
      return (
        <Image
          source={localLogo}
          style={{ width: size, height: size, borderRadius: Math.round(size * 0.24) }}
          resizeMode="contain"
        />
      );
    }
    const initials = name
      .replace(/[^a-zA-Z0-9 ]/g, '')
      .trim()
      .slice(0, 2)
      .toUpperCase() || 'AI';
    return (
      <View style={[styles.logoBox, styles.monogramBox]}>
        <Text style={styles.monogramText}>{initials}</Text>
      </View>
    );
  }

  if (uri.toLowerCase().endsWith('.svg')) {
    return (
      <View style={styles.logoBox}>
        <SvgUri
          uri={uri}
          width={42}
          height={42}
          onError={() => setFailedUri(uri)}
        />
      </View>
    );
  }

  return (
    <View style={styles.logoBox}>
      <Image
        source={{ uri }}
        style={styles.logoImage}
        resizeMode="contain"
        onError={() => setFailedUri(uri)}
      />
    </View>
  );
}

/**
 * Ai Mall Marketplace screen connected to live https://aimall24.com/api/agents
 * with relative/absolute avatar resolution, category filtering, and Deploy/Buy actions.
 */
export default function MarketplaceScreen() {
  const navigation = useNavigation();
  const { width } = useWindowDimensions();
  const { isAuthenticated } = useAuth();
  const { colors } = useTheme();
  const { t } = useLanguage();
  const categoryListRef = useRef<FlatList<MarketplaceCategory> | null>(null);
  const hasPromptedScrollRef = useRef(false);
  const { scrollProps: categoryScrollProps, slideBarProps: categorySlideBarProps } =
    useHorizontalSlideBar((offsetX) => {
      categoryListRef.current?.scrollToOffset({ offset: offsetX, animated: false });
    });

  const getCategoryLabel = (cat: MarketplaceCategory): string => {
    switch (cat) {
      case 'ALL CATEGORY':
        return t('catAll');
      case 'BUSINESS OS':
        return t('catBusiness');
      case 'DATA & INTELLIGENCE':
        return t('catData');
      case 'SALES & MARKETING':
        return t('catSales');
      case 'HR & FINANCE':
        return t('catHr');
      case 'DESIGN & CREATIVE':
        return t('catDesign');
      case 'MEDICAL & HEALTH AI':
        return t('catMedical');
      case 'SOON':
        return t('catSoon');
    }
  };
  const numColumns = width >= 768 ? 3 : 2;

  const [tabMode, setTabMode] = useState<'marketplace' | 'my'>('marketplace');
  const [agents, setAgents] = useState<NormalizedAgent[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] =
    useState<MarketplaceCategory>('ALL CATEGORY');
  const [loginPromptAction, setLoginPromptAction] = useState<string | null>(null);
  const [selectedAgentForInfo, setSelectedAgentForInfo] =
    useState<NormalizedAgent | null>(null);

  const fetchAgents = useCallback(
    async (isRefresh = false, mode = tabMode) => {
      try {
        if (isRefresh) {
          setRefreshing(true);
        } else {
          setLoading(true);
        }
        setErrorMsg(null);
        const data =
          mode === 'my'
            ? await getMyAgents()
            : await getMarketplaceAgents(true);
        setAgents(data);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to load AI Mall agents.';
        setErrorMsg(message);
        if (mode === 'my') {
          setAgents([]);
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [tabMode]
  );

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) void fetchAgents(false, tabMode);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchAgents, tabMode]);

  const filteredAgents = useMemo(() => {
    const matched = agents.filter((agent) => {
      const mappedCategory = mapCategoryLabel(agent.category);
      const matchesCategory =
        selectedCategory === 'ALL CATEGORY' ||
        mappedCategory === selectedCategory;

      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        agent.agentName.toLowerCase().includes(q) ||
        (agent.description || '').toLowerCase().includes(q) ||
        mappedCategory.toLowerCase().includes(q);

      return matchesCategory && matchesSearch;
    });

    if (selectedCategory === 'ALL CATEGORY') {
      return sortAllCategoryAgents(matched);
    }
    return matched;
  }, [agents, searchQuery, selectedCategory]);

  const requireLoginPrompt = (actionLabel: string): boolean => {
    if (isAuthenticated) return true;
    setLoginPromptAction(actionLabel);
    return false;
  };

  const handleDownload = async (
    agent: NormalizedAgent,
    target: AgentDownloadTarget
  ) => {
    if (!requireLoginPrompt('open or install marketplace agents')) return;
    try {
      await Linking.openURL(target.url);
    } catch {
      Alert.alert(
        t('actionNoticeTitle'),
        `Unable to open install link for ${agent.agentName}.`
      );
    }
  };

  const handleDeploy = async (agent: NormalizedAgent) => {
    if (!requireLoginPrompt('deploy or use marketplace agents')) return;
    const targetUrl = agent.access?.redirectUrl || agent.url;
    if (targetUrl && targetUrl.startsWith('http')) {
      try {
        await Linking.openURL(targetUrl);
        return;
      } catch {
        // Fallback to Chat screen if URL cannot be opened
      }
    }

    router.navigate({
      pathname: '/',
      params: {
        initialPrompt: `Act as ${agent.agentName}: ${agent.description || ''}`,
      },
    });
  };

  const handleBuy = async (agent: NormalizedAgent) => {
    if (!requireLoginPrompt('subscribe to marketplace agents')) return;
    try {
      await buyAgent(agent.id || agent._id);
      telemetry.trackAgentSubscribed({
        agentId: String(agent.id || agent._id || ''),
        agentName: agent.agentName,
      });
      Alert.alert(
        t('subscribedTitle'),
        `${agent.agentName} ${t('subscribedAddedSuffix')}`
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Please log in to subscribe to this agent.';
      Alert.alert(t('actionNoticeTitle'), msg);
    }
  };

  const handlePreview = async (agent: NormalizedAgent) => {
    if (!requireLoginPrompt('view marketplace agent details')) return;
    telemetry.trackAgentOpened({
      agentId: String(agent.id || agent._id || ''),
      agentName: agent.agentName,
      category: agent.category,
    });
    setSelectedAgentForInfo(agent);
    try {
      const detail = await getAgentDetails(agent.id || agent._id, isAuthenticated);
      setSelectedAgentForInfo(detail);
    } catch {
      // Keep list item summary if detail endpoint requires auth
    }
  };

  return (
    <LinearGradient
      colors={[colors.bgTop, colors.bgMid, colors.bgBottom]}
      locations={[0, 0.55, 1]}
      style={{ flex: 1 }}
    >
      <SafeAreaView style={[styles.safeArea, { backgroundColor: 'transparent' }]} edges={['top', 'bottom']}>
        {/* Top Header */}
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => (navigation as any).openDrawer?.()}
            style={styles.backBtn}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel="Open menu"
          >
            <Ionicons name="menu-outline" size={24} color={colors.textDark} />
          </TouchableOpacity>
          <View style={styles.headerTitleRow}>
            <AiMallLogo size={22} />
            <Text style={[styles.headerTitle, { color: colors.textDark }]}>
              {t('marketplaceTitle')}
            </Text>
          </View>
          <View style={styles.headerSpacer} />
        </View>

        {/* Static Search + Category Pills above the scrollable agent list */}
        <View style={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8, gap: 10 }}>
          <View
            style={[
              styles.searchBox,
              {
                backgroundColor: colors.cardBg,
                borderColor: colors.cardBorder,
              },
            ]}
          >
            <Ionicons name="search-outline" size={18} color={colors.textSubtle} />
            <TextInput
              value={searchQuery}
              onChangeText={(text) => {
                if (!requireLoginPrompt('search marketplace agents')) return;
                setSearchQuery(text);
              }}
              placeholder={t('searchAgentsPlaceholder')}
              placeholderTextColor={colors.textSubtle}
              style={[styles.searchInput, { color: colors.textDark }]}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery('')}>
                <Ionicons name="close-circle" size={18} color={colors.textSubtle} />
              </TouchableOpacity>
            )}
          </View>

          <View>
            <FlatList
              ref={categoryListRef}
              data={MARKETPLACE_CATEGORIES}
              horizontal
              showsHorizontalScrollIndicator={false}
              {...categoryScrollProps}
              keyExtractor={(item) => item}
              contentContainerStyle={styles.categoryRow}
              renderItem={({ item }) => {
                const active = selectedCategory === item;
                return (
                  <TouchableOpacity
                    onPress={() => setSelectedCategory(item)}
                    style={[
                      styles.categoryChip,
                      !active && {
                        backgroundColor: colors.cardBg,
                        borderColor: colors.cardBorder,
                      },
                      active && styles.categoryChipActive,
                    ]}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.categoryText,
                        !active && { color: colors.textMuted },
                        active && styles.categoryTextActive,
                      ]}
                    >
                      {getCategoryLabel(item)}
                    </Text>
                  </TouchableOpacity>
                );
              }}
            />
            <HorizontalSlideBar
              {...categorySlideBarProps}
              style={{ marginBottom: 2 }}
            />
          </View>
        </View>

        <FlatList
          key={`marketplace-cols-${numColumns}`}
          data={filteredAgents}
          numColumns={numColumns}
          keyExtractor={(item) => item.id || item._id}
          initialNumToRender={8}
          maxToRenderPerBatch={10}
          windowSize={5}
          removeClippedSubviews
          contentContainerStyle={styles.listContent}
          columnWrapperStyle={styles.columnGap}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          scrollEnabled={isAuthenticated}
          onTouchMove={() => {
            if (!isAuthenticated && !loginPromptAction) {
              requireLoginPrompt('explore and scroll marketplace agents');
            }
          }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchAgents(true)}
              tintColor={colors.primary}
            />
          }
          ListHeaderComponent={
            <View style={styles.headerContent}>
              <LinearGradient
                colors={['#7C3AED', '#5B46F6', '#4F46E5']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.heroCard}
              >
                <Text style={styles.heroTitle}>{t('exploreAiAgents')}</Text>
                <Text style={styles.heroEyebrow}>
                  {t('builtForEveryWorkflow')}
                </Text>
                <Text style={styles.heroDesc}>
                  {t('marketplaceHeroDesc')}
                </Text>
              </LinearGradient>

              {errorMsg && (
                <TouchableOpacity
                  onPress={() => fetchAgents()}
                  style={styles.errorBanner}
                >
                  <Text style={styles.errorText}>
                    {errorMsg} — Tap to retry
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          }
          ListEmptyComponent={
            loading ? (
              <View style={styles.emptyBox}>
                <ActivityIndicator size="large" color={colors.primary} />
                <Text style={[styles.loadingText, { color: colors.textMuted }]}>
                  {t('loadingAgents')}
                </Text>
              </View>
            ) : (
              <View style={styles.emptyBox}>
                <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                  {t('noMatchingAgents')}
                </Text>
              </View>
            )
          }
          renderItem={({ item }) => {
            const categoryLabel = mapCategoryLabel(item.category);
            const downloadTarget = getAgentDownloadTarget(item);
            return (
              <View
                style={[
                  styles.card,
                  {
                    backgroundColor: colors.cardBg,
                    borderColor: colors.cardBorder,
                  },
                ]}
              >
                <View style={{ height: 68, alignItems: 'center', justifyContent: 'center', marginTop: 2, marginBottom: 8 }}>
                  <AgentAvatar uri={item.resolvedAvatar} name={item.agentName} size={64} />
                </View>

                <Text
                  style={[styles.cardTitle, { color: colors.textDark }]}
                  numberOfLines={1}
                >
                  {item.agentName}
                </Text>

                <Text
                  style={[styles.cardDesc, { color: colors.textMuted }]}
                  numberOfLines={2}
                >
                  {item.description || 'Intelligent AI agent for your workflow.'}
                </Text>

                <View style={[styles.categoryTag, { backgroundColor: colors.pillBg }]}>
                  <Text
                    style={[styles.categoryTagText, { color: colors.primaryText }]}
                    numberOfLines={1}
                  >
                    {getCategoryLabel(categoryLabel)}
                  </Text>
                </View>

                <View style={styles.cardActions}>
                  <TouchableOpacity
                    onPress={() => handlePreview(item)}
                    style={[styles.eyeBtn, { backgroundColor: colors.pillBg }]}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel={`Preview ${item.agentName}`}
                  >
                    <Ionicons name="eye-outline" size={16} color={colors.primaryText} />
                  </TouchableOpacity>

                  {downloadTarget ? (
                    <TouchableOpacity
                      onPress={() => void handleDownload(item, downloadTarget)}
                      style={[styles.eyeBtn, { backgroundColor: colors.pillBg }]}
                      activeOpacity={0.8}
                      accessibilityRole="button"
                      accessibilityLabel={downloadTarget.accessibilityLabel}
                    >
                      <Ionicons
                        name="download-outline"
                        size={16}
                        color={colors.primaryText}
                      />
                    </TouchableOpacity>
                  ) : null}

                  <TouchableOpacity
                    onPress={() => handleDeploy(item)}
                    style={[styles.deployBtn, { backgroundColor: colors.primary }]}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityLabel={`Use ${item.agentName}`}
                  >
                    <Ionicons name="play" size={11} color="#FFFFFF" />
                    <Text
                      style={styles.deployText}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.75}
                    >
                      {t('useBtn')}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          }}
        />
        <LoginRequiredModal
          visible={Boolean(loginPromptAction)}
          actionLabel={loginPromptAction || 'continue'}
          onClose={() => setLoginPromptAction(null)}
          onSignIn={() => {
            setLoginPromptAction(null);
            router.push('/login');
          }}
        />
        <AgentInfoModal
          agent={selectedAgentForInfo}
          allAgents={agents}
          isAuthenticated={isAuthenticated}
          onClose={() => setSelectedAgentForInfo(null)}
          onSelectAgent={(next) => setSelectedAgentForInfo(next)}
          onRequireLogin={(label) => {
            setSelectedAgentForInfo(null);
            setTimeout(() => setLoginPromptAction(label), 120);
          }}
        />
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FAF9FF',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  headerSpacer: {
    width: 36,
  },
  headerContent: {
    paddingBottom: 8,
  },
  heroCard: {
    borderRadius: 22,
    padding: 18,
    marginBottom: 14,
    shadowColor: '#5B46F6',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
    elevation: 5,
  },
  heroTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  heroEyebrow: {
    fontSize: 10,
    fontWeight: '700',
    color: 'rgba(255, 255, 255, 0.85)',
    letterSpacing: 1.4,
    marginTop: 4,
  },
  heroDesc: {
    fontSize: 12.5,
    lineHeight: 18,
    color: 'rgba(255, 255, 255, 0.92)',
    marginTop: 10,
  },
  tabSwitchRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  tabSwitchPill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  tabSwitchPillActive: {
    backgroundColor: '#7C3AED',
    borderColor: '#7C3AED',
  },
  tabSwitchText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#334155',
  },
  tabSwitchTextActive: {
    color: '#FFFFFF',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 999,
    paddingHorizontal: 14,
    height: 46,
    gap: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    shadowColor: '#64748B',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: '#0F172A',
  },
  categoryRow: {
    paddingVertical: 14,
    gap: 8,
  },
  categoryChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  categoryChipActive: {
    backgroundColor: '#7C3AED',
    borderColor: '#7C3AED',
  },
  categoryText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#334155',
    letterSpacing: 0.3,
  },
  categoryTextActive: {
    color: '#FFFFFF',
  },
  errorBanner: {
    backgroundColor: '#FEE2E2',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 8,
  },
  errorText: {
    color: '#B91C1C',
    fontSize: 12.5,
    fontWeight: '600',
    textAlign: 'center',
  },
  listContent: {
    paddingHorizontal: 14,
    paddingBottom: 24,
    gap: 12,
  },
  columnGap: {
    gap: 12,
  },
  card: {
    flex: 1,
    height: 256,
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.2)',
    shadowColor: '#4F46E5',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 3,
  },
  logoShadowWrap: {
    padding: 5,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    shadowColor: '#64748B',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
    marginBottom: 10,
  },
  logoBox: {
    width: 48,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: '#F8FAFC',
  },
  logoImage: {
    width: 42,
    height: 42,
  },
  monogramBox: {
    backgroundColor: '#6366F1',
  },
  monogramText: {
    fontSize: 17,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  cardTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center',
  },
  cardDesc: {
    fontSize: 11,
    lineHeight: 15,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 5,
    minHeight: 30,
  },
  categoryTag: {
    marginTop: 8,
    backgroundColor: '#F3EEFF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  categoryTagText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#7C3AED',
    letterSpacing: 0.4,
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
    width: '100%',
  },
  eyeBtn: {
    width: 31,
    height: 31,
    borderRadius: 15.5,
    backgroundColor: '#F3EEFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  deployBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 6,
    backgroundColor: '#7C3AED',
    height: 31,
    borderRadius: 999,
  },
  deployText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  emptyBox: {
    paddingVertical: 44,
    alignItems: 'center',
    gap: 10,
  },
  loadingText: {
    fontSize: 13,
    color: '#64748B',
  },
  emptyText: {
    fontSize: 14,
    color: '#64748B',
  },
});
