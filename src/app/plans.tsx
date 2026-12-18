import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Platform,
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
import {
  RazorpayCheckoutModal,
  isInAppWebViewAvailable,
} from '../components/RazorpayCheckoutModal';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import {
  AppleProductSku,
  fetchAppleLocalizedPrices,
  purchaseAppleProduct,
  restoreApplePurchases,
} from '../services/appleIapService';
import { recordNonFatalError, telemetry } from '../services/firebaseTelemetry';
import { usePaidPageVisit } from '../services/unifiedTelemetry';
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

function formatInr(amount: number): string {
  const safe = Math.max(0, Number(amount) || 0);
  return Number.isInteger(safe)
    ? safe.toLocaleString('en-IN')
    : safe.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function withGstTotal(baseInr: number, providedTotal?: number): number {
  if (typeof providedTotal === 'number' && providedTotal > 0) return providedTotal;
  return Number((Math.round(baseInr * 118) / 100).toFixed(2));
}

function resolveAppleSku(
  itemId: 'plus' | 'pro',
  cycle: BillingCycle
): AppleProductSku {
  if (itemId === 'plus') return cycle === 'yearly' ? 'aisa_creator_yearly' : 'aisa_creator';
  return cycle === 'yearly' ? 'aisa_startup_yearly' : 'Aisa_Startup';
}

/**
 * Subscription & Plan screen showing Free, Plus (₹99) & Pro (₹299) with live usage,
 * native Apple IAP on iOS, and hardened In-App Razorpay Modal on Android.
 */
export default function PlansScreen() {
  const { width } = useWindowDimensions();
  const isTablet = width >= 680;
  const [historyModalVisible, setHistoryModalVisible] = useState(false);
  const { user, isAuthenticated, updateLocalUser } = useAuth();
  const { colors } = useTheme();
  const { t } = useLanguage();
  const isIOS = Platform.OS === 'ios';

  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');
  const [billingData, setBillingData] = useState<BillingPlansResponse | null>(null);
  const [history, setHistory] = useState<PaymentHistoryItem[]>([]);
  const [applePrices, setApplePrices] = useState<Record<string, string>>({});
  const [applePricesLoading, setApplePricesLoading] = useState(Platform.OS === 'ios');
  const [refreshing, setRefreshing] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [payingItemId, setPayingItemId] = useState<string | null>(null);
  const [checkoutModal, setCheckoutModal] = useState<{
    visible: boolean;
    url: string | null;
    itemId: 'plus' | 'pro' | 'voice_topup_30' | null;
    title: string;
    prevPlan: string;
    prevBonus: number;
  }>({
    visible: false,
    url: null,
    itemId: null,
    title: 'Secure Checkout · AISA™',
    prevPlan: 'free',
    prevBonus: 0,
  });

  const telemetryUserId = user?.id || user?._id || user?.email;
  usePaidPageVisit(true, { page_path: '/pricing' }, telemetryUserId);
  usePaidPageVisit(
    checkoutModal.visible,
    {
      page_path: 'RazorpayCheckoutModal',
      modal_name: 'RazorpayCheckoutModal',
      ...(checkoutModal.itemId ? { plan: checkoutModal.itemId } : {}),
    },
    telemetryUserId
  );

  const updateLocalUserRef = useRef(updateLocalUser);
  const currentUserPlanRef = useRef(user?.plan || 'free');
  useEffect(() => {
    updateLocalUserRef.current = updateLocalUser;
    currentUserPlanRef.current = user?.plan || 'free';
  }, [updateLocalUser, user?.plan]);

  const loadBilling = useCallback(async () => {
    try {
      const [data, payments] = await Promise.all([
        getBillingPlans(),
        isAuthenticated ? getBillingHistory().catch(() => []) : Promise.resolve([]),
      ]);
      setBillingData(data);
      setHistory(payments);
      const nextPlan = data.current?.planId;
      if (nextPlan && nextPlan !== String(currentUserPlanRef.current).toLowerCase()) {
        updateLocalUserRef.current({ plan: nextPlan });
      }
      return data;
    } catch {
      return null;
    }
  }, [isAuthenticated]);

  useEffect(() => {
    let active = true;
    void (async () => {
      const [data, payments, iapPrices] = await Promise.all([
        getBillingPlans().catch(() => null),
        isAuthenticated ? getBillingHistory().catch(() => []) : Promise.resolve([]),
        Platform.OS === 'ios' ? fetchAppleLocalizedPrices() : Promise.resolve({}),
      ]);
      if (!active) return;
      if (data) {
        setBillingData(data);
        const nextPlan = data.current?.planId;
        telemetry.trackViewPlans({
          currentPlan: String(nextPlan || currentUserPlanRef.current || 'free'),
          billingCycle,
        });
        if (nextPlan && nextPlan !== String(currentUserPlanRef.current).toLowerCase()) {
          updateLocalUserRef.current({ plan: nextPlan });
        }
      }
      setHistory(payments);
      if (iapPrices && Object.keys(iapPrices).length > 0) {
        setApplePrices(iapPrices);
      }
      setApplePricesLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [isAuthenticated]);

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

  const handleRestoreApple = async () => {
    if (!isAuthenticated) {
      router.push('/login');
      return;
    }
    setRestoring(true);
    try {
      const res = await restoreApplePurchases();
      await loadBilling();
      if (res.restoredCount > 0) {
        Alert.alert(
          'Purchases Restored',
          'Your active App Store subscription has been restored to your AISA™ account.'
        );
      } else {
        Alert.alert(
          'No Active Purchases Found',
          'No active App Store subscriptions were found for this Apple ID.'
        );
      }
    } catch (err) {
      Alert.alert(
        'Restore Failed',
        err instanceof Error ? err.message : 'Unable to restore purchases right now.'
      );
    } finally {
      setRestoring(false);
    }
  };

  const finalizePostCheckoutRefresh = async (
    itemId: 'plus' | 'pro' | 'voice_topup_30',
    prevPlan: string,
    prevBonus: number
  ) => {
    const updated = await loadBilling();
    const newUsage = updated?.current;
    if (itemId === 'voice_topup_30' && (newUsage?.bonusVoiceSeconds || 0) > prevBonus) {
      telemetry.trackPurchaseSuccess({
        planId: itemId,
        billingCycle: 'one_time',
        provider: 'razorpay',
        valueInr: billingData?.voiceTopup?.totalInr ?? billingData?.voiceTopup?.priceInr ?? 49,
      });
      Alert.alert(
        'Voice Top-Up Added!',
        '30 extra voice minutes have been credited to your account (never expires).'
      );
    } else if (itemId !== 'voice_topup_30' && newUsage?.planId === itemId) {
      const matchedPlan = plans.find((p) => p.id === itemId);
      const val =
        billingCycle === 'yearly'
          ? matchedPlan?.yearlyTotalInr ?? matchedPlan?.yearlyPriceInr
          : matchedPlan?.monthlyTotalInr ?? matchedPlan?.monthlyPriceInr;
      telemetry.trackPurchaseSuccess({
        planId: itemId,
        billingCycle,
        provider: 'razorpay',
        valueInr: val,
      });
      Alert.alert(
        prevPlan === itemId ? 'Plan Extended!' : 'Plan Upgraded!',
        `Welcome to ${newUsage.planName}! Your upgraded limits are active right now.`
      );
    }
  };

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

    // 1. iOS: Native Apple In-App Purchase (App Store Guideline 3.1.1 compliant)
    if (isIOS) {
      if (itemId === 'voice_topup_30') {
        setPayingItemId(null);
        return;
      }
      const sku = resolveAppleSku(itemId, billingCycle);
      const matchedPlan = plans.find((p) => p.id === itemId);
      const valInr =
        billingCycle === 'yearly' ? matchedPlan?.yearlyPriceInr : matchedPlan?.monthlyPriceInr;
      telemetry.trackBeginCheckout({
        planId: itemId,
        billingCycle,
        provider: 'apple_iap',
        valueInr: valInr,
      });
      try {
        const verified = await purchaseAppleProduct(sku, false);
        telemetry.trackPurchaseSuccess({
          transactionId: verified.transactionId,
          planId: itemId,
          billingCycle,
          provider: 'apple_iap',
          valueInr: valInr,
        });
        updateLocalUser({ plan: verified.plan });
        await loadBilling();
        Alert.alert(
          'Plan Upgraded!',
          `Welcome to ${verified.usageSummary.planName}! Your upgraded limits are active right now.`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Apple purchase could not be completed.';
        if (msg !== 'PURCHASE_CANCELLED') {
          telemetry.trackPurchaseFailure({
            planId: itemId,
            billingCycle,
            provider: 'apple_iap',
            reason: msg,
          });
          recordNonFatalError(err, 'billing.apple_iap');
          Alert.alert('App Store Purchase', msg);
        }
      } finally {
        setPayingItemId(null);
      }
      return;
    }

    // 2. Android & Web: Razorpay Checkout (In-App WebView Modal on Android — zero browser bar!)
    telemetry.trackBeginCheckout({
      planId: itemId,
      billingCycle,
      provider: 'razorpay',
    });
    try {
      const order = await createRazorpayOrder(itemId, billingCycle);
      if (Platform.OS === 'android' && isInAppWebViewAvailable()) {
        setCheckoutModal({
          visible: true,
          url: order.checkoutUrl,
          itemId,
          title: 'Choose Payment Method · AISA™',
          prevPlan,
          prevBonus,
        });
        setPayingItemId(null);
        return;
      }

      await WebBrowser.openBrowserAsync(order.checkoutUrl, {
        presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
        dismissButtonStyle: 'done',
      });
      await finalizePostCheckoutRefresh(itemId, prevPlan, prevBonus);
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
            accessibilityLabel="Payment History"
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
            const totalPayable =
              plan.id === 'free'
                ? 0
                : withGstTotal(
                    price,
                    billingCycle === 'yearly' ? plan.yearlyTotalInr : plan.monthlyTotalInr
                  );
            const appleSku =
              plan.id === 'plus' || plan.id === 'pro'
                ? resolveAppleSku(plan.id, billingCycle)
                : null;
            const appleDisplayPrice = appleSku ? applePrices[appleSku] : undefined;
            const ctaPriceLabel = isIOS
              ? appleDisplayPrice || (applePricesLoading ? 'Loading...' : 'App Store')
              : `₹${formatInr(totalPayable)}`;
            const iosPriceUnavailable = isIOS && plan.id !== 'free' && !appleDisplayPrice;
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
                        {!isIOS &&
                        plan.id !== 'free' &&
                        billingCycle === 'monthly' &&
                        plan.originalMonthlyPriceInr > 0 ? (
                          <Text style={[styles.strikePrice, { color: colors.textMuted }]}>
                            ₹{plan.originalMonthlyPriceInr}
                          </Text>
                        ) : null}
                        <Text style={[styles.planPrice, { color: colors.primaryText }]}>
                          {plan.id === 'free'
                            ? isIOS
                              ? 'Free'
                              : '₹0'
                            : isIOS
                              ? appleDisplayPrice || (applePricesLoading ? '...' : 'App Store')
                              : `₹${price.toLocaleString('en-IN')}`}
                        </Text>
                        <Text style={[styles.pricePeriod, { color: colors.textMuted }]}>
                          {plan.id === 'free'
                            ? '/ forever'
                            : billingCycle === 'yearly'
                              ? '/ year'
                              : '/ month'}
                        </Text>
                      </View>
                      {!isIOS && plan.id !== 'free' ? (
                        <Text style={styles.yearlyNote}>
                          + 18% GST · Total Payable: ₹{formatInr(totalPayable)}
                        </Text>
                      ) : null}
                      {!isIOS && plan.id !== 'free' && billingCycle === 'yearly' ? (
                        <Text style={[styles.yearlySubNote, { color: colors.primaryText }]}>
                          Just ₹{Math.round(plan.yearlyPriceInr / 12)}/mo base · 2 months free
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
                    disabled={Boolean(payingItemId) || (isIOS && applePricesLoading)}
                    onPress={() => void handleCheckout(plan.id as 'plus' | 'pro')}
                    activeOpacity={0.86}
                    style={[
                      styles.ctaWrap,
                      (Boolean(payingItemId) || (isIOS && applePricesLoading)) && styles.ctaDisabled,
                    ]}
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
                          {iosPriceUnavailable
                            ? applePricesLoading
                              ? 'Loading App Store Price...'
                              : `Subscribe to ${plan.name.replace('AISA™ ', '')}`
                            : isCurrent
                              ? `Extend ${plan.name} — ${ctaPriceLabel}`
                              : `Upgrade to ${plan.name.replace('AISA™ ', '')} — ${ctaPriceLabel}`}
                        </Text>
                      )}
                    </LinearGradient>
                  </TouchableOpacity>
                ) : null}
              </View>
            );
          })}
          </View>

          {/* Optional Voice Top-Up Card — hidden on iOS for v1.0.15 until App Store Connect consumable is approved */}
          {!isIOS ? (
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
                    {`₹${billingData?.voiceTopup?.priceInr || 49} · One-Time (Never Expires)`}
                  </Text>
                  <Text style={styles.yearlyNote}>
                    + 18% GST · Total Payable: ₹
                    {formatInr(
                      withGstTotal(
                        billingData?.voiceTopup?.priceInr || 49,
                        billingData?.voiceTopup?.totalInr
                      )
                    )}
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
                  <Text style={styles.ctaText}>
                    {`Buy +30 Voice Mins — ₹${formatInr(
                      withGstTotal(
                        billingData?.voiceTopup?.priceInr || 49,
                        billingData?.voiceTopup?.totalInr
                      )
                    )}`}
                  </Text>
                )}
              </LinearGradient>
            </TouchableOpacity>
          </View>
          ) : null}

          {/* Apple App Store Required Restore Purchases & Legal Links (Guideline 3.1.1 & 3.1.2) */}
          {isIOS ? (
            <>
              <TouchableOpacity
                disabled={restoring}
                onPress={() => void handleRestoreApple()}
                activeOpacity={0.8}
                style={[
                  styles.restoreBtn,
                  { backgroundColor: colors.cardBg, borderColor: colors.cardBorder },
                ]}
              >
                {restoring ? (
                  <ActivityIndicator size="small" color={colors.primaryText} />
                ) : (
                  <Ionicons name="refresh-outline" size={16} color={colors.primaryText} />
                )}
                <Text style={[styles.restoreBtnText, { color: colors.primaryText }]}>
                  {restoring ? 'Restoring Purchases...' : 'Restore App Store Purchases'}
                </Text>
              </TouchableOpacity>

              <View style={styles.legalLinksRow}>
                <TouchableOpacity
                  onPress={() => void Linking.openURL('https://aisa24.com/terms')}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Text style={[styles.legalLinkText, { color: colors.primaryText }]}>
                    Terms of Use (EULA)
                  </Text>
                </TouchableOpacity>
                <Text style={[styles.legalSep, { color: colors.textMuted }]}>·</Text>
                <TouchableOpacity
                  onPress={() => void Linking.openURL('https://aisa24.com/privacy')}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Text style={[styles.legalLinkText, { color: colors.primaryText }]}>
                    Privacy Policy
                  </Text>
                </TouchableOpacity>
              </View>
            </>
          ) : null}
          <Text style={[styles.footnote, { color: colors.textMuted }]}>
            {isIOS
              ? 'Subscriptions automatically renew unless auto-renew is turned off at least 24 hours before the end of the current period. Payment is charged to your Apple ID account at confirmation of purchase, and your account will be charged for renewal within 24 hours prior to the end of the current period. Manage or cancel anytime in Settings → Apple Account → Subscriptions. Unlimited text chats include Fair Usage protection (Plus: 100/day, Pro: 300/day).'
              : '*Base prices exclude 18% GST (total payable shown above). Unlimited text chats include Fair Usage protection (Plus: 100/day, Pro: 300/day). UPI, Cards & NetBanking secured by Razorpay.'}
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
                  Payment History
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
                  No payment history yet.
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

        <RazorpayCheckoutModal
          visible={checkoutModal.visible}
          checkoutUrl={checkoutModal.url}
          title={checkoutModal.title}
          onSuccess={() => {
            const { itemId, prevPlan, prevBonus } = checkoutModal;
            setCheckoutModal((prev) => ({ ...prev, visible: false, url: null }));
            if (itemId) {
              void finalizePostCheckoutRefresh(itemId, prevPlan, prevBonus);
            }
          }}
          onClose={() => {
            const { itemId, prevPlan, prevBonus } = checkoutModal;
            setCheckoutModal((prev) => ({ ...prev, visible: false, url: null }));
            if (itemId) {
              void finalizePostCheckoutRefresh(itemId, prevPlan, prevBonus);
            }
          }}
        />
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
  yearlySubNote: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 1,
  },
  restoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: 1,
  },
  restoreBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  legalLinksRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginTop: 2,
  },
  legalLinkText: {
    fontSize: 12.5,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  legalSep: {
    fontSize: 12.5,
    fontWeight: '700',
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
