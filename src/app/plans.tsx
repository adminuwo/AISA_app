import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import {
  BillingCycle,
  BillingPlansResponse,
  PaymentHistoryItem,
  PlanCatalogItem,
  createRazorpayOrder,
  getBillingHistory,
  getBillingPlans,
} from '../services/billingApi';

const FALLBACK_CATALOG: PlanCatalogItem[] = [
  {
    id: 'free',
    name: 'AISA™ Free',
    badge: '',
    tagline: 'Daily discovery & habit building',
    monthlyPriceInr: 0,
    yearlyPriceInr: 0,
    originalMonthlyPriceInr: 0,
    limits: {
      dailyChats: 10,
      unlimitedLabel: false,
      monthlyUploads: 2,
      monthlyVoiceMinutes: 2,
      maxMemories: 5,
      pastChatsEnabled: false,
      voiceCount: 1,
      premiumAgents: false,
    },
    features: [
      '10 AI chats every day (resets daily)',
      '2 PDF / document / image uploads per month',
      '2 mins Live Voice & neural audio per month (Ananya voice)',
      '5 cross-chat Saved Memories',
      'Access to free AI-MALL Marketplace agents',
    ],
  },
  {
    id: 'plus',
    name: 'AISA™ Plus',
    badge: 'Most Popular',
    tagline: 'Students, creators & everyday users',
    monthlyPriceInr: 99,
    yearlyPriceInr: 999,
    originalMonthlyPriceInr: 199,
    limits: {
      dailyChats: 100,
      unlimitedLabel: true,
      monthlyUploads: 20,
      monthlyVoiceMinutes: 15,
      maxMemories: 25,
      pastChatsEnabled: true,
      voiceCount: 10,
      premiumAgents: false,
    },
    features: [
      'Unlimited* AI text chats in 19+ languages',
      '20 PDF / document / image uploads per month',
      '15 mins Voice Pool / month (Live Voice + Speaker + Mic)',
      'All 10 Hindi, Hinglish & Indian/Global neural voices',
      '25 Saved Memories + 50-Chat Past History recall',
    ],
  },
  {
    id: 'pro',
    name: 'AISA™ Pro',
    badge: 'Best Value',
    tagline: 'Power users, developers & founders',
    monthlyPriceInr: 299,
    yearlyPriceInr: 2999,
    originalMonthlyPriceInr: 499,
    limits: {
      dailyChats: 300,
      unlimitedLabel: true,
      monthlyUploads: 100,
      monthlyVoiceMinutes: 90,
      maxMemories: 50,
      pastChatsEnabled: true,
      voiceCount: 10,
      premiumAgents: true,
    },
    features: [
      'Unlimited* Priority AI chats in 19+ languages',
      '100 PDF / document / image uploads per month (5× Plus)',
      '90 mins Voice Pool / month (6× Plus)',
      'All 10 Hindi, Hinglish & Indian/Global neural voices',
      '50 Saved Memories + full access to all 145 AI-MALL agents',
    ],
  },
];

function formatVoiceMins(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  if (safe < 60) return `${safe}s`;
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
}

/**
 * Subscription & Plan screen showing Free, Plus (₹99) & Pro (₹299) with live usage & Razorpay checkout.
 */
export default function PlansScreen() {
  const { width } = useWindowDimensions();
  const isTablet = width >= 680;
  const [historyModalVisible, setHistoryModalVisible] = useState(false);
  const { user, isAuthenticated, updateLocalUser } = useAuth();
  const { colors } = useTheme();
  const { t } = useLanguage();

  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');
  const [billingData, setBillingData] = useState<BillingPlansResponse | null>(null);
  const [history, setHistory] = useState<PaymentHistoryItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [payingItemId, setPayingItemId] = useState<string | null>(null);

  const loadBilling = useCallback(async () => {
    try {
      const [data, payments] = await Promise.all([
        getBillingPlans(),
        isAuthenticated ? getBillingHistory().catch(() => []) : Promise.resolve([]),
      ]);
      setBillingData(data);
      setHistory(payments);
      if (data.current?.planId) {
        updateLocalUser({ plan: data.current.planId });
      }
      return data;
    } catch {
      return null;
    }
  }, [isAuthenticated, updateLocalUser]);

  useEffect(() => {
    let active = true;
    void (async () => {
      const [data, payments] = await Promise.all([
        getBillingPlans().catch(() => null),
        isAuthenticated ? getBillingHistory().catch(() => []) : Promise.resolve([]),
      ]);
      if (!active) return;
      if (data) {
        setBillingData(data);
        if (data.current?.planId) {
          updateLocalUser({ plan: data.current.planId });
        }
      }
      setHistory(payments);
    })();
    return () => {
      active = false;
    };
  }, [isAuthenticated, updateLocalUser]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadBilling();
    setRefreshing(false);
  };

  const plans = billingData?.plans?.length ? billingData.plans : FALLBACK_CATALOG;
  const usage = billingData?.current || null;
  const rawPlan = String(usage?.planId || user?.plan || 'free').toLowerCase();
  const activePlanId: 'free' | 'plus' | 'pro' =
    rawPlan === 'plus' || rawPlan === 'starter'
      ? 'plus'
      : rawPlan === 'pro' || rawPlan === 'quantum' || rawPlan === 'team'
        ? 'pro'
        : 'free';

  const handleCheckout = async (itemId: 'plus' | 'pro' | 'voice_topup_30') => {
    if (!isAuthenticated) {
      Alert.alert(
        'Sign In Required',
        'Please sign in to your AISA™ account to upgrade or buy a Voice Top-Up.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Sign In', onPress: () => router.push('/login') },
        ]
      );
      return;
    }

    setPayingItemId(itemId);
    const prevPlan = activePlanId;
    const prevBonus = usage?.bonusVoiceSeconds || 0;
    try {
      const order = await createRazorpayOrder(itemId, billingCycle);
      await WebBrowser.openBrowserAsync(order.checkoutUrl, {
        presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
        dismissButtonStyle: 'done',
      });
      // Refresh status right after checkout window closes
      const updated = await loadBilling();
      const newUsage = updated?.current;
      if (itemId === 'voice_topup_30' && (newUsage?.bonusVoiceSeconds || 0) > prevBonus) {
        Alert.alert(
          'Voice Top-Up Added!',
          '30 extra voice minutes have been credited to your account (never expires).'
        );
      } else if (itemId !== 'voice_topup_30' && newUsage?.planId === itemId && prevPlan !== itemId) {
        Alert.alert(
          'Plan Upgraded!',
          `Welcome to ${newUsage.planName}! Your upgraded limits are active right now.`
        );
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to start Razorpay checkout right now. Please try again.';
      Alert.alert('Checkout Unavailable', msg);
    } finally {
      setPayingItemId(null);
    }
  };

  const voiceTotalBudget = usage
    ? usage.monthlyVoiceSecondsLimit + usage.bonusVoiceSeconds
    : 120;
  const chatPct = usage
    ? Math.min(100, Math.round((usage.dailyChatCount / Math.max(1, usage.dailyChatLimit)) * 100))
    : 0;
  const uploadPct = usage
    ? Math.min(
        100,
        Math.round((usage.monthlyUploadCount / Math.max(1, usage.monthlyUploadLimit)) * 100)
      )
    : 0;
  const voiceLeftPct = usage
    ? Math.max(
        0,
        Math.min(100, Math.round((usage.voiceSecondsRemaining / Math.max(1, voiceTotalBudget)) * 100))
      )
    : 100;

  return (
    <LinearGradient
      colors={[colors.bgTop, colors.bgMid, colors.bgBottom]}
      locations={[0, 0.55, 1]}
      style={styles.gradient}
    >
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={[styles.header, { borderBottomColor: colors.borderLight }]}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={[styles.backBtn, { backgroundColor: colors.backBtnBg }]}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Ionicons name="arrow-back" size={20} color={colors.textDark} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.textDark }]}>
            {t('plansScreenTitle') || 'AISA™ Plans'}
          </Text>
          <TouchableOpacity
            onPress={() => setHistoryModalVisible(true)}
            style={[styles.backBtn, { backgroundColor: colors.backBtnBg }]}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel={t('paymentHistory') || 'Payment History'}
          >
            <Ionicons name="receipt-outline" size={20} color={colors.textDark} />
          </TouchableOpacity>
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void onRefresh()}
              tintColor={colors.primary}
            />
          }
        >
          {/* Monthly / Yearly Switcher */}
          <View style={styles.toggleRow}>
            <View
              style={[
                styles.toggleShell,
                { backgroundColor: colors.cardBg, borderColor: colors.cardBorder },
              ]}
            >
              <TouchableOpacity
                onPress={() => setBillingCycle('monthly')}
                style={[
                  styles.togglePill,
                  billingCycle === 'monthly' && { backgroundColor: colors.primary },
                ]}
              >
                <Text
                  style={[
                    styles.toggleText,
                    { color: billingCycle === 'monthly' ? '#FFFFFF' : colors.textDark },
                  ]}
                >
                  Monthly
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setBillingCycle('yearly')}
                style={[
                  styles.togglePill,
                  billingCycle === 'yearly' && { backgroundColor: colors.primary },
                ]}
              >
                <Text
                  style={[
                    styles.toggleText,
                    { color: billingCycle === 'yearly' ? '#FFFFFF' : colors.textDark },
                  ]}
                >
                  Yearly
                </Text>
                <View
                  style={[
                    styles.saveChip,
                    {
                      backgroundColor:
                        billingCycle === 'yearly' ? 'rgba(255,255,255,0.22)' : colors.pillBg,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.saveChipText,
                      { color: billingCycle === 'yearly' ? '#FFFFFF' : colors.primaryText },
                    ]}
                  >
                    Save 16%
                  </Text>
                </View>
              </TouchableOpacity>
            </View>
          </View>

          {/* Live Usage Summary Card */}
          {isAuthenticated && usage ? (
            <View
              style={[
                styles.usageCard,
                { backgroundColor: colors.cardBg, borderColor: colors.cardBorder },
              ]}
            >
              <View style={styles.usageHeader}>
                <View style={styles.flex}>
                  <Text style={[styles.usagePlanLabel, { color: colors.primaryText }]}>
                    ACTIVE · {usage.planName.toUpperCase()}
                  </Text>
                  <Text style={[styles.usageSub, { color: colors.textMuted }]}>
                    {usage.expiresAt && activePlanId !== 'free'
                      ? `Valid until ${new Date(usage.expiresAt).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}`
                      : 'Daily chat allowance resets at midnight (IST)'}
                  </Text>
                </View>
                {usage.bonusVoiceSeconds > 0 ? (
                  <View style={[styles.badge, { backgroundColor: colors.pillBg }]}>
                    <Text style={[styles.badgeText, { color: colors.primaryText }]}>
                      +{formatVoiceMins(usage.bonusVoiceSeconds)} BONUS
                    </Text>
                  </View>
                ) : null}
              </View>

              <View style={[styles.meterList, isTablet && { flexDirection: 'row', gap: 16 }]}>
                <View style={[styles.meterItem, isTablet && { flex: 1 }]}>
                  <View style={styles.meterRow}>
                    <Text style={[styles.meterLabel, { color: colors.textDark }]}>Daily Chats</Text>
                    <Text style={[styles.meterVal, { color: colors.textMuted }]}>
                      {activePlanId === 'free'
                        ? `${usage.dailyChatCount} / ${usage.dailyChatLimit}`
                        : `${usage.dailyChatCount} used (Unlimited*)`}
                    </Text>
                  </View>
                  <View style={[styles.meterTrack, { backgroundColor: colors.pillBg }]}>
                    <View
                      style={[
                        styles.meterFill,
                        { width: `${chatPct}%`, backgroundColor: colors.primary },
                      ]}
                    />
                  </View>
                </View>

                <View style={[styles.meterItem, isTablet && { flex: 1 }]}>
                  <View style={styles.meterRow}>
                    <Text style={[styles.meterLabel, { color: colors.textDark }]}>
                      Monthly Uploads
                    </Text>
                    <Text style={[styles.meterVal, { color: colors.textMuted }]}>
                      {usage.monthlyUploadCount} / {usage.monthlyUploadLimit}
                    </Text>
                  </View>
                  <View style={[styles.meterTrack, { backgroundColor: colors.pillBg }]}>
                    <View
                      style={[
                        styles.meterFill,
                        { width: `${uploadPct}%`, backgroundColor: colors.primary },
                      ]}
                    />
                  </View>
                </View>

                <View style={[styles.meterItem, isTablet && { flex: 1 }]}>
                  <View style={styles.meterRow}>
                    <Text style={[styles.meterLabel, { color: colors.textDark }]}>
                      Voice Pool Remaining
                    </Text>
                    <Text style={[styles.meterVal, { color: colors.textMuted }]}>
                      {formatVoiceMins(usage.voiceSecondsRemaining)} /{' '}
                      {formatVoiceMins(voiceTotalBudget)}
                    </Text>
                  </View>
                  <View style={[styles.meterTrack, { backgroundColor: colors.pillBg }]}>
                    <View
                      style={[
                        styles.meterFill,
                        { width: `${voiceLeftPct}%`, backgroundColor: '#10B981' },
                      ]}
                    />
                  </View>
                </View>
              </View>
            </View>
          ) : null}

          {/* 3 Plan Cards: Free, Plus (₹99), Pro (₹299) */}
          <View style={isTablet ? { width: '100%', maxWidth: 520, alignSelf: 'center', gap: 14, marginBottom: 14 } : undefined}>
          {plans.map((plan) => {
            const isCurrent = activePlanId === plan.id;
            const isPopular = plan.id === 'plus';
            const price =
              billingCycle === 'yearly' ? plan.yearlyPriceInr : plan.monthlyPriceInr;
            const iconName =
              plan.id === 'free'
                ? 'sparkles-outline'
                : plan.id === 'plus'
                  ? 'star-outline'
                  : 'diamond-outline';
            const isBusy = payingItemId === plan.id;

            return (
              <View
                key={plan.id}
                style={[
                  styles.planCard,
                  isTablet && { marginBottom: 0 },
                  {
                    backgroundColor: colors.cardBg,
                    borderColor: isPopular || isCurrent ? colors.primary : colors.cardBorder,
                    borderWidth: isPopular ? 2 : isCurrent ? 1.6 : 1,
                  },
                ]}
              >
                <View style={styles.planTopRow}>
                  <View style={styles.planTitleRow}>
                    <View style={[styles.iconBox, { backgroundColor: colors.pillBg }]}>
                      <Ionicons name={iconName} size={19} color={colors.primaryText} />
                    </View>
                    <View style={styles.flex}>
                      <Text style={[styles.planTitle, { color: colors.textDark }]}>
                        {plan.name}
                      </Text>
                      <View style={styles.priceRow}>
                        {plan.id !== 'free' &&
                        billingCycle === 'monthly' &&
                        plan.originalMonthlyPriceInr > 0 ? (
                          <Text style={[styles.strikePrice, { color: colors.textMuted }]}>
                            ₹{plan.originalMonthlyPriceInr}
                          </Text>
                        ) : null}
                        <Text style={[styles.planPrice, { color: colors.primaryText }]}>
                          ₹{price.toLocaleString('en-IN')}
                        </Text>
                        <Text style={[styles.pricePeriod, { color: colors.textMuted }]}>
                          {plan.id === 'free'
                            ? '/ forever'
                            : billingCycle === 'yearly'
                              ? '/ year'
                              : '/ month'}
                        </Text>
                      </View>
                      {plan.id !== 'free' && billingCycle === 'yearly' ? (
                        <Text style={styles.yearlyNote}>
                          Just ₹{Math.round(plan.yearlyPriceInr / 12)}/mo · 2 months free
                        </Text>
                      ) : null}
                    </View>
                  </View>

                  <View style={styles.badgeStack}>
                    {plan.badge ? (
                      <View
                        style={[
                          styles.badge,
                          { backgroundColor: isPopular ? colors.primary : colors.pillBg },
                        ]}
                      >
                        <Text
                          style={[
                            styles.badgeText,
                            { color: isPopular ? '#FFFFFF' : colors.primaryText },
                          ]}
                        >
                          {plan.badge.toUpperCase()}
                        </Text>
                      </View>
                    ) : null}
                    {isCurrent ? (
                      <View style={[styles.badge, { backgroundColor: '#10B981' }]}>
                        <Text style={[styles.badgeText, { color: '#FFFFFF' }]}>
                          {t('activePlanBadge') || 'ACTIVE'}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>

                <Text style={[styles.planDesc, { color: colors.textMuted }]}>
                  {plan.tagline}
                </Text>

                <View style={[styles.divider, { backgroundColor: colors.borderLight }]} />

                <View style={styles.featureList}>
                  {plan.features.map((feat, idx) => (
                    <View key={`${plan.id}-feat-${idx}`} style={styles.featureRow}>
                      <Ionicons
                        name="checkmark-circle"
                        size={16}
                        color={colors.primary}
                        style={styles.featureIcon}
                      />
                      <Text style={[styles.featureItem, { color: colors.textDark }]}>
                        {feat}
                      </Text>
                    </View>
                  ))}
                </View>

                {plan.id !== 'free' ? (
                  <TouchableOpacity
                    disabled={Boolean(payingItemId)}
                    onPress={() => void handleCheckout(plan.id as 'plus' | 'pro')}
                    activeOpacity={0.86}
                    style={[styles.ctaWrap, Boolean(payingItemId) && styles.ctaDisabled]}
                  >
                    <LinearGradient
                      colors={[colors.primary, '#7C3AED']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={styles.ctaBtn}
                    >
                      {isBusy ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <Text style={styles.ctaText}>
                          {isCurrent
                            ? `Extend ${plan.name} — ₹${price.toLocaleString('en-IN')}`
                            : `Upgrade to ${plan.name.replace('AISA™ ', '')} — ₹${price.toLocaleString('en-IN')}`}
                        </Text>
                      )}
                    </LinearGradient>
                  </TouchableOpacity>
                ) : null}
              </View>
            );
          })}
          </View>

          {/* Optional Voice Top-Up Card (₹49 for +30 mins, Never Expires) */}
          <View
            style={[
              styles.planCard,
              {
                backgroundColor: colors.cardBg,
                borderColor: colors.cardBorder,
                borderWidth: 1,
              },
            ]}
          >
            <View style={styles.planTopRow}>
              <View style={styles.planTitleRow}>
                <View style={[styles.iconBox, { backgroundColor: colors.pillBg }]}>
                  <Ionicons name="mic-outline" size={19} color={colors.primaryText} />
                </View>
                <View style={styles.flex}>
                  <Text style={[styles.planTitle, { color: colors.textDark }]}>
                    {billingData?.voiceTopup?.name || 'Voice Top-Up (+30 Mins)'}
                  </Text>
                  <Text style={[styles.planPrice, { color: colors.primaryText }]}>
                    ₹49 · One-Time (Never Expires)
                  </Text>
                </View>
              </View>
            </View>
            <Text style={[styles.planDesc, { color: colors.textMuted }]}>
              {billingData?.voiceTopup?.description ||
                'Add 30 extra minutes of Live Voice, Speaker TTS & Mic transcription anytime.'}
            </Text>
            <TouchableOpacity
              disabled={Boolean(payingItemId)}
              onPress={() => void handleCheckout('voice_topup_30')}
              activeOpacity={0.86}
              style={[styles.ctaWrap, Boolean(payingItemId) && styles.ctaDisabled]}
            >
              <LinearGradient
                colors={['#059669', '#10B981']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.ctaBtn}
              >
                {payingItemId === 'voice_topup_30' ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.ctaText}>Buy +30 Voice Mins — ₹49</Text>
                )}
              </LinearGradient>
            </TouchableOpacity>
          </View>

          <Text style={[styles.footnote, { color: colors.textMuted }]}>
            *Unlimited text chats include Fair Usage protection (Plus: 100/day, Pro: 300/day). UPI,
            Cards &amp; NetBanking secured by Razorpay.
          </Text>
        </ScrollView>

        {/* Responsive Payment History Modal */}
        <Modal
          visible={historyModalVisible}
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => setHistoryModalVisible(false)}
        >
          <View
            style={{
              flex: 1,
              backgroundColor: 'rgba(15, 10, 32, 0.5)',
              justifyContent: 'center',
              alignItems: 'center',
              paddingHorizontal: 18,
            }}
          >
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setHistoryModalVisible(false)}
            />
            <View
              style={[
                styles.usageCard,
                {
                  width: '100%',
                  maxWidth: isTablet ? 520 : 380,
                  maxHeight: '78%',
                  backgroundColor: colors.cardBg,
                  borderColor: colors.cardBorder,
                  marginBottom: 0,
                },
              ]}
            >
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 12,
                }}
              >
                <Text style={[styles.historyTitle, { color: colors.textDark, marginBottom: 0 }]}>
                  {t('paymentHistory') || 'Payment History'}
                </Text>
                <TouchableOpacity
                  onPress={() => setHistoryModalVisible(false)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  style={[styles.backBtn, { backgroundColor: colors.backBtnBg, width: 32, height: 32 }]}
                >
                  <Ionicons name="close" size={18} color={colors.textDark} />
                </TouchableOpacity>
              </View>

              {!isAuthenticated || history.length === 0 ? (
                <Text
                  style={{
                    color: colors.textMuted,
                    fontSize: 13.5,
                    textAlign: 'center',
                    paddingVertical: 24,
                  }}
                >
                  {t('noPaymentsYet') || 'No payment history yet.'}
                </Text>
              ) : (
                <ScrollView showsVerticalScrollIndicator={false}>
                  <View style={styles.historyList}>
                    {history.map((item, idx) => {
                      const statusColor =
                        item.status === 'paid'
                          ? '#10B981'
                          : item.status === 'refunded'
                            ? '#D97706'
                            : item.status === 'failed'
                              ? '#EF4444'
                              : colors.textMuted;
                      const statusLabel =
                        item.status === 'paid'
                          ? 'PAID'
                          : item.status === 'refunded'
                            ? 'REFUNDED'
                            : item.status === 'failed'
                              ? 'FAILED'
                              : 'PENDING';
                      return (
                        <View
                          key={item.id}
                          style={[
                            styles.historyRow,
                            idx > 0 && {
                              borderTopWidth: StyleSheet.hairlineWidth,
                              borderTopColor: colors.borderLight,
                              paddingTop: 10,
                            },
                          ]}
                        >
                          <View style={styles.flex}>
                            <Text
                              style={[styles.historyItemName, { color: colors.textDark }]}
                              numberOfLines={1}
                            >
                              {item.itemName || `AISA™ ${item.planId.toUpperCase()}`}
                            </Text>
                            <Text style={[styles.historyMeta, { color: colors.textMuted }]}>
                              {item.invoiceNumber ? `${item.invoiceNumber} · ` : ''}
                              {new Date(item.paidAt || item.createdAt).toLocaleDateString('en-IN', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                              })}
                            </Text>
                          </View>
                          <View style={styles.historyRight}>
                            <Text style={[styles.historyAmount, { color: colors.textDark }]}>
                              ₹{item.amountInr.toLocaleString('en-IN')}
                            </Text>
                            <View style={[styles.badge, { backgroundColor: colors.pillBg }]}>
                              <Text style={[styles.badgeText, { color: statusColor }]}>
                                {statusLabel}
                              </Text>
                            </View>
                          </View>
                        </View>
                      );
                    })}
                  </View>
                </ScrollView>
              )}
            </View>
          </View>
        </Modal>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  gradient: { flex: 1 },
  safeArea: { flex: 1 },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  headerSpacer: {
    width: 38,
  },
  scrollContent: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 36,
    gap: 14,
  },
  toggleRow: {
    alignItems: 'center',
  },
  toggleShell: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 4,
    borderRadius: 999,
    borderWidth: 1,
    gap: 4,
  },
  togglePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
  },
  toggleText: {
    fontSize: 13,
    fontWeight: '700',
  },
  saveChip: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  saveChipText: {
    fontSize: 10,
    fontWeight: '800',
  },
  usageCard: {
    borderRadius: 20,
    padding: 15,
    borderWidth: 1,
    gap: 12,
  },
  usageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  usagePlanLabel: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  usageSub: {
    fontSize: 11.5,
    marginTop: 2,
  },
  meterList: {
    gap: 9,
  },
  meterItem: {
    gap: 5,
  },
  meterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  meterLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  meterVal: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  meterTrack: {
    height: 7,
    borderRadius: 999,
    overflow: 'hidden',
  },
  meterFill: {
    height: '100%',
    borderRadius: 999,
  },
  planCard: {
    borderRadius: 22,
    padding: 16,
    gap: 10,
  },
  planTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  planTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  planTitle: {
    fontSize: 16.5,
    fontWeight: '800',
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    marginTop: 2,
  },
  strikePrice: {
    fontSize: 12.5,
    fontWeight: '600',
    textDecorationLine: 'line-through',
  },
  planPrice: {
    fontSize: 18,
    fontWeight: '900',
  },
  pricePeriod: {
    fontSize: 12,
    fontWeight: '600',
  },
  yearlyNote: {
    fontSize: 11,
    fontWeight: '700',
    color: '#10B981',
    marginTop: 2,
  },
  badgeStack: {
    alignItems: 'flex-end',
    gap: 4,
  },
  badge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  planDesc: {
    fontSize: 13,
    lineHeight: 19,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
  },
  featureList: {
    gap: 7,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  featureIcon: {
    marginTop: 2,
  },
  featureItem: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
  },
  ctaWrap: {
    marginTop: 6,
    borderRadius: 14,
    overflow: 'hidden',
  },
  ctaDisabled: {
    opacity: 0.65,
  },
  ctaBtn: {
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  historyTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  historyList: {
    gap: 10,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  historyItemName: {
    fontSize: 13,
    fontWeight: '700',
  },
  historyMeta: {
    fontSize: 11,
    marginTop: 2,
  },
  historyRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  historyAmount: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  footnote: {
    fontSize: 11.5,
    lineHeight: 17,
    textAlign: 'center',
    paddingHorizontal: 8,
    marginTop: 4,
  },
});
