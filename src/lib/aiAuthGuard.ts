import { NextResponse } from 'next/server';

const DEFAULT_APP_ID = 'homelab-au';
const DEFAULT_AI_DAILY_LIMIT = 25;
const MAX_QUOTA_CAS_RETRIES = 3;

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
} as const;

export const AI_OFF_ERROR =
  'AI is off. CAD, Dual-Gate compliance checks, and exports remain available.';
export const AI_AUTH_UNCONFIGURED_ERROR =
  'AI is off until Lab Account sign-in is configured. CAD, Dual-Gate compliance checks, and exports remain available.';
export const AI_AUTH_REQUIRED_ERROR =
  'Sign in with your free Lab Account to use AI Studio Copilot and renders.';
export const AI_QUOTA_EXCEEDED_ERROR =
  'You have reached today’s AI usage limit. CAD, Dual-Gate compliance checks and exports remain unlimited.';

interface SupabaseGuardConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  serviceRoleKey: string;
  dailyLimit: number;
}

interface SupabaseUserPayload {
  id?: string;
  email?: string;
}

interface DailyUsageRow {
  request_count?: number;
  count?: number;
  updated_at?: string;
}

export type AiAvailabilityResult =
  | { enabled: true }
  | { enabled: false; response: NextResponse };

export type AiAuthVerificationResult =
  | { allowed: true; mode: 'authenticated'; userId: string; email?: string }
  | { allowed: false; response: NextResponse };

export type AiQuotaCheckResult =
  | { allowed: true; used: number; limit: number }
  | { allowed: false; response: NextResponse };

export type AiGuardResult =
  | { allowed: true; mode: 'authenticated'; userId: string; email?: string; used: number; limit: number }
  | { allowed: false; response: NextResponse };

export interface AiGuardOptions {
  hasProviderKey?: boolean;
}

export function hasAnyAiProviderKey(): boolean {
  return Boolean(
    process.env.OPENAI_API_KEY?.trim() ||
      process.env.ANTHROPIC_API_KEY?.trim() ||
      process.env.GEMINI_API_KEY?.trim(),
  );
}

export function hasGeminiProviderKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export function getAiDailyLimit(): number {
  const rawLimit = process.env.AI_DAILY_LIMIT;
  if (rawLimit === undefined || rawLimit.trim() === '') {
    return DEFAULT_AI_DAILY_LIMIT;
  }
  const parsedLimit = Number(rawLimit.trim());
  if (!Number.isFinite(parsedLimit)) {
    return DEFAULT_AI_DAILY_LIMIT;
  }
  if (parsedLimit <= 0) {
    return 0;
  }
  return Math.floor(parsedLimit);
}

function getGuardConfig(): SupabaseGuardConfig | null {
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (!supabaseUrl || !supabaseUrl.startsWith('https://') || !serviceRoleKey) {
    return null;
  }

  const supabaseAnonKey = (
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    serviceRoleKey
  ).trim();

  return {
    supabaseUrl,
    supabaseAnonKey,
    serviceRoleKey,
    dailyLimit: getAiDailyLimit(),
  };
}

function aiOffResponse(): NextResponse {
  return NextResponse.json(
    {
      status: 'ai_off',
      aiOff: true,
      error: AI_OFF_ERROR,
    },
    { status: 503, headers: NO_STORE_HEADERS },
  );
}

function authUnconfiguredResponse(): NextResponse {
  return NextResponse.json(
    {
      status: 'auth_unconfigured',
      authUnconfigured: true,
      error: AI_AUTH_UNCONFIGURED_ERROR,
    },
    { status: 503, headers: NO_STORE_HEADERS },
  );
}

function unauthorizedResponse(): NextResponse {
  return NextResponse.json(
    {
      error: AI_AUTH_REQUIRED_ERROR,
      requiresAuth: true,
    },
    { status: 401, headers: NO_STORE_HEADERS },
  );
}

function quotaExceededResponse(): NextResponse {
  return NextResponse.json(
    {
      error: AI_QUOTA_EXCEEDED_ERROR,
      quotaExceeded: true,
    },
    { status: 429, headers: NO_STORE_HEADERS },
  );
}

function serviceUnavailableResponse(): NextResponse {
  return NextResponse.json(
    {
      error:
        'AI account verification is temporarily unavailable. CAD, Dual-Gate compliance checks and exports remain available — please retry.',
    },
    { status: 503, headers: NO_STORE_HEADERS },
  );
}

function extractBearerToken(request: Request): string | null {
  const header = request.headers.get('authorization') || request.headers.get('Authorization') || '';
  const match = header.trim().match(/^Bearer\s+([^\s]+)$/i);
  return match?.[1]?.trim() || null;
}

/**
 * Fail-closed pre-flight check for Home.lab AI routes:
 * 1. Checks provider key first — without one, returns `ai_off` without reading or writing `da_ai_usage_daily`.
 * 2. Treats `AI_DAILY_LIMIT=0` as `ai_off` without touching Supabase.
 * 3. Refuses when Supabase sign-in env vars are not configured instead of running unchecked.
 */
export function checkAiEnabled(
  hasProviderKey: boolean = hasAnyAiProviderKey(),
): AiAvailabilityResult {
  if (!hasProviderKey) {
    return { enabled: false, response: aiOffResponse() };
  }

  if (getAiDailyLimit() <= 0) {
    return { enabled: false, response: aiOffResponse() };
  }

  if (!getGuardConfig()) {
    return { enabled: false, response: authUnconfiguredResponse() };
  }

  return { enabled: true };
}

/**
 * Verifies the caller's Supabase Bearer JWT via `/auth/v1/user`.
 * Fails closed when Supabase server credentials are not configured.
 */
export async function verifyAiAuth(request: Request): Promise<AiAuthVerificationResult> {
  const config = getGuardConfig();
  if (!config) {
    return { allowed: false, response: authUnconfiguredResponse() };
  }

  const token = extractBearerToken(request);
  if (!token) {
    return { allowed: false, response: unauthorizedResponse() };
  }

  try {
    const userRes = await fetch(`${config.supabaseUrl}/auth/v1/user`, {
      method: 'GET',
      headers: {
        apikey: config.supabaseAnonKey,
        Authorization: `Bearer ${token}`,
      },
    });

    if (userRes.status >= 500) {
      return { allowed: false, response: serviceUnavailableResponse() };
    }
    if (!userRes.ok) {
      return { allowed: false, response: unauthorizedResponse() };
    }

    const userData = (await userRes.json().catch(() => ({}))) as SupabaseUserPayload;
    const userId = typeof userData?.id === 'string' ? userData.id.trim() : '';
    if (!userId) {
      return { allowed: false, response: unauthorizedResponse() };
    }

    return {
      allowed: true,
      mode: 'authenticated',
      userId,
      email: typeof userData.email === 'string' ? userData.email.trim().toLowerCase() : undefined,
    };
  } catch {
    return { allowed: false, response: serviceUnavailableResponse() };
  }
}

/**
 * Checks and increments the authenticated user's UTC daily AI usage counter in `da_ai_usage_daily`.
 * Enforces `AI_DAILY_LIMIT` (default 25/day per user per app; 0 = AI off) with optimistic concurrency retries.
 * Fails closed when Supabase server credentials are not configured.
 */
export async function consumeAiDailyQuota(
  userId: string,
  appId: string = DEFAULT_APP_ID,
): Promise<AiQuotaCheckResult> {
  if (getAiDailyLimit() <= 0) {
    return { allowed: false, response: aiOffResponse() };
  }

  const config = getGuardConfig();
  if (!config) {
    return { allowed: false, response: authUnconfiguredResponse() };
  }

  const usageDate = new Date().toISOString().slice(0, 10);
  const serviceHeaders = {
    apikey: config.serviceRoleKey,
    Authorization: `Bearer ${config.serviceRoleKey}`,
    'Content-Type': 'application/json',
  };

  const baseFilter =
    `user_id=eq.${encodeURIComponent(userId)}` +
    `&app_id=eq.${encodeURIComponent(appId)}` +
    `&usage_date=eq.${encodeURIComponent(usageDate)}`;

  try {
    for (let attempt = 0; attempt < MAX_QUOTA_CAS_RETRIES; attempt += 1) {
      const readRes = await fetch(
        `${config.supabaseUrl}/rest/v1/da_ai_usage_daily?${baseFilter}&limit=1`,
        {
          method: 'GET',
          headers: serviceHeaders,
        },
      );

      if (!readRes.ok) {
        return { allowed: false, response: serviceUnavailableResponse() };
      }

      const rows = (await readRes.json().catch(() => [])) as unknown;
      const existing: DailyUsageRow | undefined = Array.isArray(rows)
        ? (rows[0] as DailyUsageRow | undefined)
        : undefined;

      if (!existing) {
        const insertPayload: Record<string, unknown> = {
          user_id: userId,
          app_id: appId,
          usage_date: usageDate,
          request_count: 1,
        };
        const insertRes = await fetch(`${config.supabaseUrl}/rest/v1/da_ai_usage_daily`, {
          method: 'POST',
          headers: {
            ...serviceHeaders,
            Prefer: 'return=representation',
          },
          body: JSON.stringify(insertPayload),
        });

        if (insertRes.ok) {
          return { allowed: true, used: 1, limit: config.dailyLimit };
        }
        if (insertRes.status === 409) {
          // Concurrent first-request insert won the race; retry read + atomic increment
          continue;
        }
        if (insertRes.status === 400) {
          const errText = await insertRes.text().catch(() => '');
          if (/request_count/i.test(errText)) {
            const altInsertRes = await fetch(`${config.supabaseUrl}/rest/v1/da_ai_usage_daily`, {
              method: 'POST',
              headers: {
                ...serviceHeaders,
                Prefer: 'return=representation',
              },
              body: JSON.stringify({
                user_id: userId,
                app_id: appId,
                usage_date: usageDate,
                count: 1,
              }),
            });
            if (altInsertRes.ok) {
              return { allowed: true, used: 1, limit: config.dailyLimit };
            }
            if (altInsertRes.status === 409) {
              continue;
            }
          }
        }
        return { allowed: false, response: serviceUnavailableResponse() };
      }

      const countField =
        typeof existing.request_count === 'number'
          ? 'request_count'
          : typeof existing.count === 'number'
            ? 'count'
            : 'request_count';
      const currentCount = Number(existing[countField] ?? 0);

      if (currentCount >= config.dailyLimit) {
        return { allowed: false, response: quotaExceededResponse() };
      }

      const nextCount = currentCount + 1;
      const patchBody: Record<string, unknown> = {
        [countField]: nextCount,
      };
      if ('updated_at' in existing) {
        patchBody.updated_at = new Date().toISOString();
      }

      const patchRes = await fetch(
        `${config.supabaseUrl}/rest/v1/da_ai_usage_daily?${baseFilter}&${countField}=eq.${currentCount}`,
        {
          method: 'PATCH',
          headers: {
            ...serviceHeaders,
            Prefer: 'return=representation',
          },
          body: JSON.stringify(patchBody),
        },
      );

      if (!patchRes.ok) {
        return { allowed: false, response: serviceUnavailableResponse() };
      }

      const updatedRows = (await patchRes.json().catch(() => [])) as unknown;
      if (Array.isArray(updatedRows) && updatedRows.length > 0) {
        return { allowed: true, used: nextCount, limit: config.dailyLimit };
      }
      // Compare-and-swap conflict from a concurrent request; retry loop
    }

    return { allowed: false, response: quotaExceededResponse() };
  } catch {
    return { allowed: false, response: serviceUnavailableResponse() };
  }
}

/**
 * Combined fail-closed server-side guard enforcing provider key availability,
 * AI_DAILY_LIMIT > 0, Supabase sign-in configuration, Lab Account auth, and daily AI limits.
 */
export async function enforceAiAuthAndQuota(
  request: Request,
  appId: string = DEFAULT_APP_ID,
  options?: AiGuardOptions,
): Promise<AiGuardResult> {
  const availability = checkAiEnabled(options?.hasProviderKey ?? hasAnyAiProviderKey());
  if (!availability.enabled) {
    return { allowed: false, response: availability.response };
  }

  const auth = await verifyAiAuth(request);
  if (!auth.allowed) {
    return auth;
  }

  const quota = await consumeAiDailyQuota(auth.userId, appId);
  if (!quota.allowed) {
    return quota;
  }

  return {
    allowed: true,
    mode: 'authenticated',
    userId: auth.userId,
    email: auth.email,
    used: quota.used,
    limit: quota.limit,
  };
}
