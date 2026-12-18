import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { getStoredUser } from './secureStorage';

const UNIFIED_TELEMETRY_ENDPOINT = 'https://uwo24.com/api/telemetry/event';
const UNIFIED_APP_CODE = 'aisa';

export function getTelemetryPlatform(): string {
  return Platform?.OS || 'mobile';
}

async function resolveTelemetryUserId(explicitUserId?: string | number | null): Promise<string> {
  if (explicitUserId !== undefined && explicitUserId !== null && String(explicitUserId).trim()) {
    return String(explicitUserId).trim();
  }

  try {
    const stored = await getStoredUser<{
      id?: string;
      _id?: string;
      userId?: string;
      email?: string;
    }>();
    const resolved = stored?.id || stored?._id || stored?.userId || stored?.email;
    if (resolved) {
      return String(resolved);
    }
  } catch {
    // Non-blocking fallback
  }

  return 'guest';
}

export interface UnifiedTelemetryParams {
  eventName: string;
  userId?: string | number | null;
  platform?: string;
  sessionId?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Sends a non-blocking event to the UWO24 Unified Admin Dashboard (`uwo24.com/api/telemetry/event`).
 */
export function trackUnifiedEvent({
  eventName,
  userId,
  platform = getTelemetryPlatform(),
  sessionId = '',
  metadata = {},
}: UnifiedTelemetryParams): void {
  if (!eventName) return;

  void resolveTelemetryUserId(userId)
    .then((resolvedUserId) =>
      fetch(UNIFIED_TELEMETRY_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify({
          app_code: UNIFIED_APP_CODE,
          event_name: eventName,
          user_id: resolvedUserId || 'guest',
          platform,
          session_id: sessionId,
          metadata,
          timestamp: new Date().toISOString(),
        }),
      })
    )
    .catch(() => {});
}

/**
 * Fires `paid_page_visit` once each time a pricing screen or checkout modal transitions open.
 */
export function usePaidPageVisit(
  isOpen: boolean,
  metadata: Record<string, unknown> = {},
  userId?: string | number | null
): void {
  const wasOpenRef = useRef(false);
  const latestRef = useRef({ metadata, userId });

  useEffect(() => {
    latestRef.current = { metadata, userId };
  }, [metadata, userId]);

  useEffect(() => {
    const active = Boolean(isOpen);
    if (active && !wasOpenRef.current) {
      wasOpenRef.current = true;
      trackUnifiedEvent({
        eventName: 'paid_page_visit',
        userId: latestRef.current.userId,
        metadata: latestRef.current.metadata,
      });
    } else if (!active) {
      wasOpenRef.current = false;
    }
  }, [isOpen]);
}
