import { createAppActivityMessage } from '@development-awareness/lab-contract';
import { getVerifiedHostOrigin, isAllowedHostOrigin } from '../bridge/originGuard';
import type { HomeLabOutboundMessage } from '../bridge/types';

export const ACTIVITY_ENDPOINT = 'https://development-awareness-website.vercel.app/api/activity';
const TAB_SESSION_STORAGE_KEY = 'da_home_tab_session_id_v1';
const APP_ID = 'homelab-au' as const;

const FORBIDDEN_META_KEY_RE =
  /email|name|address|file|path|user|token|secret|password|note|prompt|parcel|phone|client/i;

export type ActivityMetaValue = string | number | boolean;
export type ActivityMetaInput = Record<string, ActivityMetaValue | null | undefined>;

export interface ActivityEventPayload {
  source: 'home';
  event: string;
  target?: string;
  meta?: Record<string, ActivityMetaValue>;
  sessionId: string;
  ts: string;
}

export interface EmitActivityOptions {
  hostOrigin?: string;
  postToParent?: (message: HomeLabOutboundMessage) => void;
}

let cachedTabSessionId: string | null = null;

function generateUuidV4(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Returns an anonymous, tab-scoped UUID stored only in sessionStorage (zero PII, no user ID).
 */
export function getAnonymousTabSessionId(): string {
  if (typeof window !== 'undefined') {
    try {
      const existing = window.sessionStorage.getItem(TAB_SESSION_STORAGE_KEY)?.trim();
      if (existing && /^[0-9a-f-]{32,64}$/i.test(existing)) {
        cachedTabSessionId = existing;
        return existing;
      }
      const next = cachedTabSessionId ?? generateUuidV4();
      window.sessionStorage.setItem(TAB_SESSION_STORAGE_KEY, next);
      cachedTabSessionId = next;
      return next;
    } catch {
      // sessionStorage may be blocked in restricted iframes
    }
  }
  if (!cachedTabSessionId) {
    cachedTabSessionId = generateUuidV4();
  }
  return cachedTabSessionId;
}

function sanitizeEventName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_')
    .slice(0, 64);
}

function sanitizeShortToken(raw?: string): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes('@')) return undefined;
  const cleaned = trimmed.replace(/[^a-zA-Z0-9._:/ -]/g, '').slice(0, 64);
  return cleaned || undefined;
}

function sanitizeMeta(meta?: ActivityMetaInput): Record<string, ActivityMetaValue> | undefined {
  if (!meta || typeof meta !== 'object') return undefined;
  const clean: Record<string, ActivityMetaValue> = {};
  let count = 0;

  for (const [rawKey, rawVal] of Object.entries(meta)) {
    if (count >= 8) break;
    const key = rawKey.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
    if (!key || FORBIDDEN_META_KEY_RE.test(key)) continue;

    if (typeof rawVal === 'boolean') {
      clean[key] = rawVal;
      count += 1;
    } else if (typeof rawVal === 'number' && Number.isFinite(rawVal)) {
      clean[key] = Number(rawVal.toFixed(2));
      count += 1;
    } else if (typeof rawVal === 'string') {
      const safe = sanitizeShortToken(rawVal);
      if (safe) {
        clean[key] = safe;
        count += 1;
      }
    }
  }

  return count > 0 ? clean : undefined;
}

/**
 * Extracts only the safe lowercase file extension (e.g. 'dxf', 'ifc', 'pdf') — never the filename.
 */
export function extractSafeFileExtension(fileName?: string, fallbackFormat?: string): string {
  if (typeof fileName === 'string') {
    const match = fileName.trim().toLowerCase().match(/\.([a-z0-9]{1,8})$/);
    if (match?.[1]) return match[1];
  }
  if (typeof fallbackFormat === 'string') {
    const cleaned = fallbackFormat.trim().toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8);
    if (cleaned) return cleaned;
  }
  return 'unknown';
}

/**
 * Emits a zero-PII product milestone event (`source: 'home'`).
 * - When embedded in Lab Computer OS: relays via `@devaware/os-bridge` `APP_ACTIVITY` postMessage.
 * - When standalone: sends via `navigator.sendBeacon` to the central Development Awareness endpoint.
 */
export function emitActivity(
  event: string,
  target?: string,
  meta?: ActivityMetaInput,
  options?: EmitActivityOptions,
): ActivityEventPayload | null {
  if (typeof window === 'undefined') return null;

  const cleanEvent = sanitizeEventName(event);
  if (!cleanEvent) return null;

  const cleanTarget = sanitizeShortToken(target);
  const cleanMeta = sanitizeMeta(meta);
  const payload: ActivityEventPayload = {
    source: 'home',
    event: cleanEvent,
    ...(cleanTarget ? { target: cleanTarget } : {}),
    ...(cleanMeta ? { meta: cleanMeta } : {}),
    sessionId: getAnonymousTabSessionId(),
    ts: new Date().toISOString(),
  };

  const embedded = Boolean(window.parent && window.parent !== window);

  if (embedded) {
    const bridgeMsg: HomeLabOutboundMessage = createAppActivityMessage({
      event: cleanEvent.slice(0, 48),
      appId: APP_ID,
      ...(cleanTarget ? { target: cleanTarget } : {}),
      ...(cleanMeta ? { meta: cleanMeta } : {}),
    });
    if (options?.postToParent) {
      options.postToParent(bridgeMsg);
      return payload;
    }
    const targetOrigin =
      options?.hostOrigin && isAllowedHostOrigin(options.hostOrigin)
        ? options.hostOrigin
        : getVerifiedHostOrigin();
    if (!targetOrigin || !isAllowedHostOrigin(targetOrigin)) {
      return payload;
    }
    try {
      window.parent.postMessage(bridgeMsg, targetOrigin);
    } catch {
      // Safe standalone no-op; never fall back to '*'
    }
    return payload;
  }

  const serialized = JSON.stringify(payload);
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const sent = navigator.sendBeacon(ACTIVITY_ENDPOINT, serialized);
      if (sent) return payload;
    }
  } catch {
    // Fall back to keepalive fetch below
  }

  try {
    if (typeof fetch === 'function') {
      void fetch(ACTIVITY_ENDPOINT, {
        method: 'POST',
        mode: 'cors',
        keepalive: true,
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: serialized,
      }).catch(() => {
        // Never disrupt studio UX on telemetry outage
      });
    }
  } catch {
    // Safe no-op
  }

  return payload;
}
