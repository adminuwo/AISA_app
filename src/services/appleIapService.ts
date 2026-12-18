import { Platform } from 'react-native';
import {
  VerifyApplePurchaseResponse,
  verifyApplePurchase,
} from './billingApi';

export const APPLE_SUBSCRIPTION_SKUS = [
  'aisa_creator',
  'aisa_creator_yearly',
  'Aisa_Startup',
  'aisa_startup_yearly',
] as const;

// Voice Top-Up consumable is gated off on iOS for v1.0.15 until App Store Connect metadata is approved
export const APPLE_CONSUMABLE_SKUS = [] as const;

export const APPLE_ALL_SKUS = [...APPLE_SUBSCRIPTION_SKUS] as const;

export type AppleProductSku = (typeof APPLE_ALL_SKUS)[number];

type RnIapModule = typeof import('react-native-iap');

let iapConnected = false;
let activePurchaseInFlight = false;

function loadRnIap(): RnIapModule | null {
  if (Platform.OS !== 'ios') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('react-native-iap') as RnIapModule;
    if (typeof mod?.initConnection !== 'function') return null;
    if (typeof mod.isNitroReady === 'function' && !mod.isNitroReady()) {
      return null;
    }
    return mod;
  } catch {
    return null;
  }
}

export function isAppleIapSupported(): boolean {
  return Platform.OS === 'ios' && Boolean(loadRnIap());
}

async function ensureAppleIapConnected(): Promise<RnIapModule> {
  const iap = loadRnIap();
  if (!iap) {
    throw new Error(
      'Apple In-App Purchase requires an updated iOS build with StoreKit linked.'
    );
  }
  if (!iapConnected) {
    const ok = await iap.initConnection();
    if (!ok) {
      throw new Error('Unable to connect to the Apple App Store.');
    }
    iapConnected = true;
  }
  return iap;
}

/**
 * Fetches App Store localized prices for all approved AISA™ subscription SKUs on iOS.
 * Returns a map of { sku: localizedPriceString } (e.g. { aisa_creator: "₹99" or "$1.99" }).
 */
export async function fetchAppleLocalizedPrices(): Promise<Record<string, string>> {
  if (Platform.OS !== 'ios') return {};
  try {
    const iap = await ensureAppleIapConnected();
    const subs = await iap
      .fetchProducts({ skus: [...APPLE_SUBSCRIPTION_SKUS], type: 'subs' })
      .catch(() => []);

    const priceMap: Record<string, string> = {};
    const combined = Array.isArray(subs) ? subs : [];
    for (const item of combined) {
      const rec = item as { id?: string; productId?: string; displayPrice?: string; localizedPrice?: string };
      const sku = rec?.id || rec?.productId;
      const price = rec?.displayPrice || rec?.localizedPrice;
      if (sku && price) {
        priceMap[sku] = price;
      }
    }
    return priceMap;
  } catch {
    return {};
  }
}

type ApplePurchaseRecord = {
  productId?: string;
  id?: string;
  transactionId?: string;
  originalTransactionIdentifierIOS?: string;
  purchaseToken?: string | null;
  transactionReceipt?: string;
};

/**
 * Extracts StoreKit 2 JWS (`purchaseToken` / `getTransactionJwsIOS`) and/or legacy base64 receipt
 * for a given iOS purchase, covering react-native-iap v17 (OpenIAP / StoreKit 2) and TestFlight Sandbox.
 */
async function extractAppleProof(
  iap: RnIapModule,
  purchase: ApplePurchaseRecord,
  productId: string
): Promise<{ jwsRepresentation: string; receiptData: string }> {
  const token = String(purchase?.purchaseToken || '').trim();
  const isTokenJws = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token);
  let jwsRepresentation = isTokenJws ? token : '';

  if (!jwsRepresentation && typeof iap.getTransactionJwsIOS === 'function') {
    jwsRepresentation = String((await iap.getTransactionJwsIOS(productId).catch(() => '')) || '').trim();
  }

  let receiptData = String(purchase?.transactionReceipt || (!isTokenJws ? token : '') || '').trim();
  if (!receiptData && typeof iap.getReceiptDataIOS === 'function') {
    receiptData = String((await iap.getReceiptDataIOS().catch(() => '')) || '').trim();
  }

  if (!jwsRepresentation && !receiptData && typeof iap.verifyPurchase === 'function') {
    try {
      const nativeVerify = (await iap.verifyPurchase({ apple: { sku: productId } })) as {
        receiptData?: string;
        jwsRepresentation?: string;
      } | null;
      if (nativeVerify?.jwsRepresentation) jwsRepresentation = String(nativeVerify.jwsRepresentation).trim();
      if (nativeVerify?.receiptData) receiptData = String(nativeVerify.receiptData).trim();
    } catch {
      // Fallback below
    }
  }

  if (!jwsRepresentation && !receiptData && typeof iap.requestReceiptRefreshIOS === 'function') {
    receiptData = String((await iap.requestReceiptRefreshIOS().catch(() => '')) || '').trim();
  }

  return { jwsRepresentation, receiptData };
}

/**
 * Starts a global StoreKit transaction listener on app launch so interrupted purchases,
 * Ask-to-Buy approvals, and background renewals are automatically verified and finished.
 */
export function startAppleIapTransactionObserver(
  onVerified?: (res: VerifyApplePurchaseResponse) => void
): () => void {
  if (Platform.OS !== 'ios') return () => {};
  let disposed = false;
  let updateSub: { remove: () => void } | null = null;

  void (async () => {
    try {
      const iap = await ensureAppleIapConnected();
      if (disposed) return;

      updateSub = iap.purchaseUpdatedListener((purchase) => {
        if (activePurchaseInFlight) return;
        const pRec = purchase as unknown as ApplePurchaseRecord;
        const productId = pRec.productId || pRec.id || '';
        if (!APPLE_ALL_SKUS.includes(productId as AppleProductSku)) return;

        void (async () => {
          try {
            const { jwsRepresentation, receiptData } = await extractAppleProof(iap, pRec, productId);
            if (!jwsRepresentation && !receiptData) return;

            const verified = await verifyApplePurchase({
              jwsRepresentation: jwsRepresentation || undefined,
              receiptData: receiptData || undefined,
              productId,
              transactionId: pRec.transactionId || undefined,
              originalTransactionId: pRec.originalTransactionIdentifierIOS || undefined,
            });
            await iap.finishTransaction({ purchase, isConsumable: false }).catch(() => {});
            onVerified?.(verified);
          } catch {
            // Leave unfinished so StoreKit retries on next launch or Restore Purchases
          }
        })();
      });
    } catch {
      // StoreKit unavailable in simulator/Expo Go
    }
  })();

  return () => {
    disposed = true;
    try {
      updateSub?.remove();
    } catch {
      // ignore
    }
  };
}

const PURCHASE_TIMEOUT_MS = 90_000;

/**
 * Executes a native Apple StoreKit purchase, verifies receipt server-side via
 * POST /api/billing/verify-apple, and calls finishTransaction ONLY after backend confirmation.
 */
export async function purchaseAppleProduct(
  sku: AppleProductSku,
  isConsumable = false
): Promise<VerifyApplePurchaseResponse> {
  const iap = await ensureAppleIapConnected();

  // Warm StoreKit product cache before initiating purchase
  await iap
    .fetchProducts({ skus: [sku], type: isConsumable ? 'in-app' : 'subs' })
    .catch(() => []);

  activePurchaseInFlight = true;

  return new Promise<VerifyApplePurchaseResponse>((resolve, reject) => {
    let settled = false;
    let updateSub: { remove: () => void } | null = null;
    let errorSub: { remove: () => void } | null = null;

    const timeoutTimer = setTimeout(() => {
      fail(new Error('App Store request timed out. Please tap Restore App Store Purchases if charged.'));
    }, PURCHASE_TIMEOUT_MS);

    const cleanup = () => {
      activePurchaseInFlight = false;
      clearTimeout(timeoutTimer);
      try {
        updateSub?.remove();
      } catch {
        // ignore
      }
      try {
        errorSub?.remove();
      } catch {
        // ignore
      }
    };

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const succeed = (res: VerifyApplePurchaseResponse) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(res);
    };

    // Disable StoreKit transaction deduplication inside an explicit user purchase attempt
    // so retries or re-subscriptions on an already-delivered transactionId never silently time out.
    updateSub = iap.purchaseUpdatedListener(
      (purchase) => {
        const pRec = purchase as unknown as ApplePurchaseRecord;
        const boughtSku = pRec.productId || pRec.id || sku;
        if (!APPLE_ALL_SKUS.includes(boughtSku as AppleProductSku)) return;

        void (async () => {
          try {
            const { jwsRepresentation, receiptData } = await extractAppleProof(
              iap,
              pRec,
              boughtSku
            );
            if (!jwsRepresentation && !receiptData) {
              throw new Error(
                'Could not read Apple App Store receipt. Please tap Restore Purchases.'
              );
            }

            const verified = await verifyApplePurchase({
              jwsRepresentation: jwsRepresentation || undefined,
              receiptData: receiptData || undefined,
              productId: boughtSku,
              transactionId: pRec.transactionId || undefined,
              originalTransactionId: pRec.originalTransactionIdentifierIOS || undefined,
            });

            // Finalize StoreKit transaction ONLY after our server confirmed and activated it
            await iap
              .finishTransaction({ purchase, isConsumable })
              .catch(() => {});

            succeed(verified);
          } catch (verifyErr) {
            fail(
              verifyErr instanceof Error
                ? verifyErr
                : new Error('Apple purchase verification failed.')
            );
          }
        })();
      },
      { dedupeTransactionIOS: false }
    );

    errorSub = iap.purchaseErrorListener((error) => {
      const eRec = error as unknown as { code?: string; message?: string };
      const code = String(eRec?.code || '').toLowerCase();
      if (code.includes('cancel') || code === 'e_user_cancelled') {
        fail(new Error('PURCHASE_CANCELLED'));
        return;
      }
      fail(new Error(eRec?.message || 'Apple purchase could not be completed.'));
    });

    void iap
      .requestPurchase({
        request: {
          apple: { sku },
        },
        type: isConsumable ? 'in-app' : 'subs',
      })
      .catch((reqErr: unknown) => {
        const msg =
          reqErr instanceof Error ? reqErr.message : 'Unable to start Apple checkout.';
        fail(new Error(msg));
      });
  });
}

/**
 * Restores active Apple subscriptions & unfinished purchases (required by Apple App Store Guideline 3.1.1).
 */
export async function restoreApplePurchases(): Promise<{
  restoredCount: number;
  latest?: VerifyApplePurchaseResponse;
}> {
  const iap = await ensureAppleIapConnected();
  const purchases = (await iap.getAvailablePurchases({ onlyIncludeActiveItemsIOS: true })) || [];

  let restoredCount = 0;
  let latest: VerifyApplePurchaseResponse | undefined;

  for (const purchase of purchases) {
    const pRec = purchase as unknown as ApplePurchaseRecord;
    const productId = pRec.productId || pRec.id || '';
    if (!APPLE_ALL_SKUS.includes(productId as AppleProductSku)) continue;
    const { jwsRepresentation, receiptData } = await extractAppleProof(iap, pRec, productId);
    if (!jwsRepresentation && !receiptData) continue;

    try {
      const verified = await verifyApplePurchase({
        jwsRepresentation: jwsRepresentation || undefined,
        receiptData: receiptData || undefined,
        productId,
        transactionId: pRec.transactionId || undefined,
        originalTransactionId: pRec.originalTransactionIdentifierIOS || undefined,
      });
      await iap
        .finishTransaction({
          purchase,
          isConsumable: false,
        })
        .catch(() => {});
      restoredCount += 1;
      latest = verified;
    } catch {
      // Skip expired or already-refunded historical items
    }
  }

  return { restoredCount, latest };
}
