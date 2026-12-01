import crypto from 'node:crypto';
import { NextResponse } from 'next/server';

const APP_ID = 'homelab-au';
const MIN_HANDOFF_CODE_LEN = 32;
const MAX_HANDOFF_CODE_LEN = 128;

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store',
} as const;

interface ExchangeRequestBody {
  handoffCode?: unknown;
}

interface HandoffRow {
  email?: string;
  user_email?: string;
  user_id?: string;
}

interface GenerateLinkResponse {
  hashed_token?: string;
  properties?: {
    hashed_token?: string;
  };
}

interface VerifyResponse {
  access_token?: string;
  refresh_token?: string;
  user?: {
    id?: string;
    email?: string;
    user_metadata?: {
      display_name?: string;
    };
  };
  session?: {
    access_token?: string;
    refresh_token?: string;
    user?: {
      id?: string;
      email?: string;
      user_metadata?: {
        display_name?: string;
      };
    };
  };
}

function getSupabaseServerConfig(): {
  supabaseUrl: string;
  supabaseAnonKey: string;
  serviceRoleKey: string;
} | null {
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const supabaseAnonKey = (
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    ''
  ).trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (!supabaseUrl || !supabaseUrl.startsWith('https://') || !supabaseAnonKey || !serviceRoleKey) {
    return null;
  }

  return { supabaseUrl, supabaseAnonKey, serviceRoleKey };
}

/**
 * Single-use OS Bridge SSO handoff exchange endpoint.
 * Atomically consumes a short-lived SHA-256 hashed handoff code minted for `homelab-au`
 * and mints a verified Supabase user session without requiring a second sign-in.
 */
export async function POST(request: Request): Promise<NextResponse> {
  let body: ExchangeRequestBody | undefined;
  try {
    body = (await request.json()) as ExchangeRequestBody;
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.' },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const rawCode = typeof body?.handoffCode === 'string' ? body.handoffCode.trim() : '';
  if (
    !rawCode ||
    rawCode.length < MIN_HANDOFF_CODE_LEN ||
    rawCode.length > MAX_HANDOFF_CODE_LEN ||
    /\s/.test(rawCode)
  ) {
    return NextResponse.json(
      { error: 'Invalid handoff code.' },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const config = getSupabaseServerConfig();
  if (!config) {
    return NextResponse.json(
      { error: 'Cloud sign-in is not configured yet.' },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }

  const codeHash = crypto.createHash('sha256').update(rawCode).digest('hex');
  const nowIso = new Date().toISOString();

  try {
    // 1. Atomically consume the single-use handoff record scoped strictly to homelab-au
    const consumeUrl =
      `${config.supabaseUrl}/rest/v1/da_auth_handoffs` +
      `?code_hash=eq.${codeHash}` +
      `&target_app_id=eq.${APP_ID}` +
      `&consumed_at=is.null` +
      `&expires_at=gt.${encodeURIComponent(nowIso)}`;

    const patchRes = await fetch(consumeUrl, {
      method: 'PATCH',
      headers: {
        apikey: config.serviceRoleKey,
        Authorization: `Bearer ${config.serviceRoleKey}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: JSON.stringify({ consumed_at: nowIso }),
    });

    if (!patchRes.ok) {
      return NextResponse.json(
        { error: 'Cloud sign-in is temporarily unavailable. Please try again.' },
        { status: 503, headers: NO_STORE_HEADERS },
      );
    }

    const consumedRows = (await patchRes.json().catch(() => [])) as unknown;
    const row: HandoffRow | undefined = Array.isArray(consumedRows)
      ? (consumedRows[0] as HandoffRow | undefined)
      : undefined;
    const email = (row?.email || row?.user_email || '').trim().toLowerCase();

    if (!row || !email) {
      return NextResponse.json(
        { error: 'Handoff code expired or already used.' },
        { status: 401, headers: NO_STORE_HEADERS },
      );
    }

    // 2. Generate a single-use Supabase Auth magiclink token for the verified email
    const linkRes = await fetch(`${config.supabaseUrl}/auth/v1/admin/generate_link`, {
      method: 'POST',
      headers: {
        apikey: config.serviceRoleKey,
        Authorization: `Bearer ${config.serviceRoleKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ type: 'magiclink', email }),
    });

    if (!linkRes.ok) {
      return NextResponse.json(
        { error: 'Unable to establish cloud sign-in session right now. Please try again.' },
        { status: 503, headers: NO_STORE_HEADERS },
      );
    }

    const linkData = (await linkRes.json().catch(() => ({}))) as GenerateLinkResponse;
    const hashedToken = (linkData.hashed_token || linkData.properties?.hashed_token || '').trim();
    if (!hashedToken) {
      return NextResponse.json(
        { error: 'Unable to establish cloud sign-in session right now. Please try again.' },
        { status: 503, headers: NO_STORE_HEADERS },
      );
    }

    // 3. Exchange the hashed magiclink token for a fresh user access & refresh token pair
    const verifyRes = await fetch(`${config.supabaseUrl}/auth/v1/verify`, {
      method: 'POST',
      headers: {
        apikey: config.supabaseAnonKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ type: 'magiclink', token_hash: hashedToken }),
    });

    if (!verifyRes.ok) {
      const status = verifyRes.status >= 500 ? 503 : 401;
      return NextResponse.json(
        {
          error:
            status === 503
              ? 'Cloud sign-in is temporarily unavailable. Please try again.'
              : 'Handoff code expired or already used.',
        },
        { status, headers: NO_STORE_HEADERS },
      );
    }

    const verifyData = (await verifyRes.json().catch(() => ({}))) as VerifyResponse;
    const accessToken = (verifyData.access_token || verifyData.session?.access_token || '').trim();
    const refreshToken = (
      verifyData.refresh_token ||
      verifyData.session?.refresh_token ||
      ''
    ).trim();
    const verifiedUser = verifyData.user ?? verifyData.session?.user;
    const userId = (verifiedUser?.id || row.user_id || '').trim();
    const userEmail = (verifiedUser?.email || email).trim().toLowerCase();
    const displayName = verifiedUser?.user_metadata?.display_name?.trim();

    if (!accessToken || !userId) {
      return NextResponse.json(
        { error: 'Unable to verify cloud sign-in session right now. Please try again.' },
        { status: 503, headers: NO_STORE_HEADERS },
      );
    }

    return NextResponse.json(
      {
        ok: true,
        access_token: accessToken,
        refresh_token: refreshToken,
        user: {
          id: userId,
          email: userEmail,
          ...(displayName ? { display_name: displayName } : {}),
        },
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch {
    return NextResponse.json(
      { error: 'Cloud sign-in is temporarily unavailable. Please try again.' },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }
}
