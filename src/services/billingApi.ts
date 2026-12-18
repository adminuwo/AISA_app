import { Platform } from 'react-native';
import { apiClient } from './apiClient';

export type PlanId = 'free' | 'plus' | 'pro';
export type BillingCycle = 'monthly' | 'yearly';

export interface PlanCatalogItem {
  id: PlanId;
  name: string;
  badge: string;
  tagline: string;
  monthlyPriceInr: number;
  yearlyPriceInr: number;
  originalMonthlyPriceInr: number;
  gstPercent?: number;
  monthlyGstInr?: number;
  monthlyTotalInr?: number;
  yearlyGstInr?: number;
  yearlyTotalInr?: number;
  appleProductIds?: { monthly: string; yearly: string } | null;
  limits: {
    dailyChats: number;
    unlimitedLabel: boolean;
    monthlyUploads: number;
    monthlyVoiceMinutes: number;
    maxMemories: number;
    pastChatsEnabled: boolean;
    voiceCount: number;
    premiumAgents: boolean;
  };
  features: string[];
}

export interface VoiceTopupAddon {
  id: 'voice_topup_30';
  name: string;
  priceInr: number;
  gstInr?: number;
  totalInr?: number;
  appleProductId?: string;
  bonusSeconds: number;
  description: string;
}

export interface UsageSummary {
  planId: PlanId;
  planName: string;
  subscriptionStatus: string;
  billingCycle: string | null;
  expiresAt: string | null;
  dailyChatCount: number;
  dailyChatLimit: number;
  monthlyUploadCount: number;
  monthlyUploadLimit: number;
  monthlyVoiceSecondsUsed: number;
  monthlyVoiceSecondsLimit: number;
  bonusVoiceSeconds: number;
  voiceSecondsRemaining: number;
  maxMemories: number;
  pastChatsEnabled: boolean;
  allowedVoiceIds: string[];
}

export interface BillingPlansResponse {
  currency: string;
  razorpayConfigured: boolean;
  razorpayKeyId: string;
  plans: PlanCatalogItem[];
  voiceTopup: VoiceTopupAddon;
  current: UsageSummary | null;
}

export interface CreateOrderResponse {
  keyId: string;
  orderId: string;
  amount: number;
  baseAmountInr?: number;
  gstInr?: number;
  gstPercent?: number;
  amountInr: number;
  currency: string;
  planId: string;
  itemType: 'plan' | 'voice_topup';
  billingCycle: 'monthly' | 'yearly' | 'one_time';
  name: string;
  description: string;
  logoUrl?: string;
  prefill: { name: string; email: string };
  checkoutUrl: string;
}

export interface VerifyApplePurchaseResponse {
  success: boolean;
  alreadyPaid?: boolean;
  plan: PlanId;
  usageSummary: UsageSummary;
  transactionId: string;
}

export interface PaymentHistoryItem {
  id: string;
  invoiceNumber?: string;
  itemName?: string;
  planId: string;
  itemType: 'plan' | 'voice_topup' | string;
  billingCycle: 'monthly' | 'yearly' | 'one_time' | string;
  amountInr: number;
  currency: string;
  razorpayOrderId: string;
  razorpayPaymentId?: string;
  status: 'created' | 'paid' | 'failed' | 'refunded' | string;
  paidAt?: string | null;
  expiresAt?: string | null;
  refundedAt?: string | null;
  createdAt: string;
}

export async function getBillingPlans(): Promise<BillingPlansResponse> {
  const { data } = await apiClient.get<BillingPlansResponse>('/billing/plans');
  return data;
}

export async function getBillingUsage(): Promise<UsageSummary> {
  const { data } = await apiClient.get<UsageSummary>('/billing/usage');
  return data;
}

export async function getBillingHistory(): Promise<PaymentHistoryItem[]> {
  const { data } = await apiClient.get<{ payments?: PaymentHistoryItem[] }>('/billing/history');
  return Array.isArray(data?.payments) ? data.payments : [];
}

export async function createRazorpayOrder(
  planId: 'plus' | 'pro' | 'voice_topup_30',
  billingCycle: BillingCycle = 'monthly'
): Promise<CreateOrderResponse> {
  const { data } = await apiClient.post<CreateOrderResponse>('/billing/create-order', {
    planId,
    billingCycle,
    platform: Platform.OS === 'android' || Platform.OS === 'ios' ? Platform.OS : 'web',
  });
  return data;
}

export async function verifyApplePurchase(payload: {
  receiptData?: string;
  jwsRepresentation?: string;
  productId: string;
  transactionId?: string;
  originalTransactionId?: string;
}): Promise<VerifyApplePurchaseResponse> {
  const { data } = await apiClient.post<VerifyApplePurchaseResponse>(
    '/billing/verify-apple',
    payload
  );
  return data;
}
