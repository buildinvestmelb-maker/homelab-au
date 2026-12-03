import crypto from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as exchangePost } from '../src/app/api/auth/exchange/route';
import { POST as aiCopilotPost } from '../src/app/api/ai-copilot/route';
import { POST as aiRenderPost } from '../src/app/api/ai-render/route';
import { isHostToChildMessage, useOSBridge } from '../src/bridge/useOSBridge';
import { loadActiveSession, setSession, signOutUser } from '../src/data/cloudHomeStore';
import { ACTIVE_TRADING_ESTATES } from '../src/data/tradingEstates';
import { queryAiDesignCopilot } from '../src/engines/ai/copilotClient';
import { requestAiRenderEnhancement } from '../src/engines/ai/renderClient';
import { ComplianceAndCopilotRail } from '../src/components/ComplianceAndCopilotRail';
import {
  createInitialDesignForEstate,
  evaluateDualGateCompliance,
} from '../src/engines/compliance/dualGateEngine';
import {
  ACTIVITY_ENDPOINT,
  emitActivity,
  extractSafeFileExtension,
} from '../src/lib/activity';
import {
  AI_AUTH_REQUIRED_ERROR,
  AI_AUTH_UNCONFIGURED_ERROR,
  AI_OFF_ERROR,
  AI_QUOTA_EXCEEDED_ERROR,
  enforceAiAuthAndQuota,
} from '../src/lib/aiAuthGuard';
import type { LotGeometry } from '../src/types/homeDesign';

const ENV_KEYS = [
  'SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_URL',
  'SUPABASE_ANON_KEY',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'AI_DAILY_LIMIT',
  'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY',
  'GEMINI_API_KEY',
] as const;

const savedEnv: Record<string, string | undefined> = {};

function clearSupabaseEnv() {
  for (const key of ENV_KEYS) {
    delete process.env[key];
  }
}

function configureSupabaseEnv(dailyLimit?: string) {
  process.env.SUPABASE_URL = 'https://example-project.supabase.co';
  process.env.SUPABASE_ANON_KEY = 'test-anon-key';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
  if (dailyLimit !== undefined) {
    process.env.AI_DAILY_LIMIT = dailyLimit;
  } else {
    delete process.env.AI_DAILY_LIMIT;
  }
}

function makeSampleLot(): LotGeometry {
  return {
    widthM: 14,
    depthM: 32,
    frontageType: 'standard',
    orientationDeg: 180,
    state: 'VIC',
    lga: 'Melton',
    address: '12 Sample St, VIC',
    parcelId: 'Lot 101',
    lat: -37.72,
    lng: 144.66,
    slopePct: 1,
    balRating: 'BAL-LOW',
    rearEasementM: 2.0,
    sideEasementM: 0,
  };
}

beforeEach(() => {
  for (const key of ENV_KEYS) {
    savedEnv[key] = process.env[key];
  }
  clearSupabaseEnv();
  signOutUser();
});

afterEach(() => {
  vi.restoreAllMocks();
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = savedEnv[key];
    }
  }
  signOutUser();
});

describe('POST /api/auth/exchange — single-use OS Bridge SSO handoff', () => {
  it('validates handoffCode length (32..128 chars) and JSON syntax', async () => {
    const badJsonReq = new Request('https://homelab.example.com/api/auth/exchange', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: 'not-json',
    });
    const badJsonRes = await exchangePost(badJsonReq);
    expect(badJsonRes.status).toBe(400);
    expect(badJsonRes.headers.get('cache-control')).toBe('no-store');

    const shortReq = new Request('https://homelab.example.com/api/auth/exchange', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ handoffCode: 'too-short' }),
    });
    expect((await exchangePost(shortReq)).status).toBe(400);

    const longReq = new Request('https://homelab.example.com/api/auth/exchange', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ handoffCode: 'a'.repeat(129) }),
    });
    expect((await exchangePost(longReq)).status).toBe(400);
  });

  it('returns calm 503 when Supabase cloud sign-in env vars are unconfigured', async () => {
    const validCode = 'a'.repeat(48);
    const req = new Request('https://homelab.example.com/api/auth/exchange', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ handoffCode: validCode }),
    });
    const res = await exchangePost(req);
    expect(res.status).toBe(503);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ error: 'Cloud sign-in is not configured yet.' });
  });

  it('atomically exchanges a valid single-use handoffCode once and rejects replay with 401', async () => {
    configureSupabaseEnv();
    const rawCode = 'homelab_sso_handoff_code_1234567890abcdef1234567890';
    const expectedHash = crypto.createHash('sha256').update(rawCode).digest('hex');

    let consumed = false;
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();

      if (url.includes('/rest/v1/da_auth_handoffs')) {
        expect(init?.method).toBe('PATCH');
        expect(url).toContain(`code_hash=eq.${expectedHash}`);
        expect(url).toContain('target_app_id=eq.homelab-au');
        expect(url).toContain('consumed_at=is.null');
        expect(url).toContain('expires_at=gt.');
        const headers = new Headers(init?.headers);
        expect(headers.get('prefer')).toBe('return=representation');

        if (consumed) {
          return new Response(JSON.stringify([]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        consumed = true;
        return new Response(
          JSON.stringify([{ email: 'architect@practice.com.au', user_id: 'usr-123' }]),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        );
      }

      if (url.endsWith('/auth/v1/admin/generate_link')) {
        expect(init?.method).toBe('POST');
        const body = JSON.parse(String(init?.body)) as { type: string; email: string };
        expect(body).toEqual({ type: 'magiclink', email: 'architect@practice.com.au' });
        return new Response(
          JSON.stringify({ properties: { hashed_token: 'hashed-magic-token-xyz' } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url.endsWith('/auth/v1/verify')) {
        expect(init?.method).toBe('POST');
        const headers = new Headers(init?.headers);
        expect(headers.get('apikey')).toBe('test-anon-key');
        const body = JSON.parse(String(init?.body)) as { type: string; token_hash: string };
        expect(body).toEqual({ type: 'magiclink', token_hash: 'hashed-magic-token-xyz' });
        return new Response(
          JSON.stringify({
            access_token: 'jwt-access-token-1',
            refresh_token: 'jwt-refresh-token-1',
            user: {
              id: 'usr-123',
              email: 'architect@practice.com.au',
              user_metadata: { display_name: 'Atelier Melbourne' },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    // First exchange succeeds (200)
    const firstRes = await exchangePost(
      new Request('https://homelab.example.com/api/auth/exchange', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ handoffCode: rawCode }),
      }),
    );
    expect(firstRes.status).toBe(200);
    expect(firstRes.headers.get('cache-control')).toBe('no-store');
    expect(await firstRes.json()).toEqual({
      ok: true,
      access_token: 'jwt-access-token-1',
      refresh_token: 'jwt-refresh-token-1',
      user: {
        id: 'usr-123',
        email: 'architect@practice.com.au',
        display_name: 'Atelier Melbourne',
      },
    });

    // Replay of the exact same handoffCode is atomically rejected (401)
    const replayRes = await exchangePost(
      new Request('https://homelab.example.com/api/auth/exchange', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ handoffCode: rawCode }),
      }),
    );
    expect(replayRes.status).toBe(401);
    expect(replayRes.headers.get('cache-control')).toBe('no-store');
    expect(await replayRes.json()).toEqual({
      error: 'Handoff code expired or already used.',
    });

    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});

describe('aiAuthGuard & guarded AI API routes (/api/ai-copilot, /api/ai-render) — fail closed', () => {
  it('checks provider key first and returns ai_off without reading or writing da_ai_usage_daily on both routes', async () => {
    configureSupabaseEnv('25');
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const copilotRes = await aiCopilotPost(
      new Request('https://homelab.example.com/api/ai-copilot', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid-user-jwt',
        },
        body: JSON.stringify({ prompt: 'Explain estate restrictions' }),
      }),
    );
    expect(copilotRes.status).toBe(503);
    expect(copilotRes.headers.get('cache-control')).toBe('no-store');
    expect(await copilotRes.json()).toEqual({
      status: 'ai_off',
      aiOff: true,
      error: AI_OFF_ERROR,
    });

    // Even if OPENAI_API_KEY is set, /api/ai-render specifically requires GEMINI_API_KEY
    process.env.OPENAI_API_KEY = 'sk-openai-only-not-gemini';
    const renderRes = await aiRenderPost(
      new Request('https://homelab.example.com/api/ai-render', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid-user-jwt',
        },
        body: JSON.stringify({ imageDataUrl: 'data:image/png;base64,AAAA' }),
      }),
    );
    expect(renderRes.status).toBe(503);
    expect(renderRes.headers.get('cache-control')).toBe('no-store');
    expect(await renderRes.json()).toEqual({
      status: 'ai_off',
      aiOff: true,
      error: AI_OFF_ERROR,
    });

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('refuses when Supabase sign-in is not configured instead of running unchecked on both routes', async () => {
    process.env.OPENAI_API_KEY = 'sk-test-openai-key';
    process.env.GEMINI_API_KEY = 'gm-test-gemini-key';
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const guard = await enforceAiAuthAndQuota(
      new Request('https://homelab.example.com/api/ai-copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: 'Explain estate restrictions' }),
      }),
    );
    expect(guard.allowed).toBe(false);
    if (!guard.allowed) {
      expect(guard.response.status).toBe(503);
      expect(await guard.response.json()).toEqual({
        status: 'auth_unconfigured',
        authUnconfigured: true,
        error: AI_AUTH_UNCONFIGURED_ERROR,
      });
    }

    const copilotRes = await aiCopilotPost(
      new Request('https://homelab.example.com/api/ai-copilot', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer any-token',
        },
        body: JSON.stringify({ prompt: 'Explain estate restrictions' }),
      }),
    );
    expect(copilotRes.status).toBe(503);
    expect(await copilotRes.json()).toEqual({
      status: 'auth_unconfigured',
      authUnconfigured: true,
      error: AI_AUTH_UNCONFIGURED_ERROR,
    });

    const renderRes = await aiRenderPost(
      new Request('https://homelab.example.com/api/ai-render', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer any-token',
        },
        body: JSON.stringify({ imageDataUrl: 'data:image/png;base64,AAAA' }),
      }),
    );
    expect(renderRes.status).toBe(503);
    expect(await renderRes.json()).toEqual({
      status: 'auth_unconfigured',
      authUnconfigured: true,
      error: AI_AUTH_UNCONFIGURED_ERROR,
    });

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('treats AI_DAILY_LIMIT=0 as ai_off without reading or writing da_ai_usage_daily on both routes', async () => {
    process.env.OPENAI_API_KEY = 'sk-test-openai-key';
    process.env.GEMINI_API_KEY = 'gm-test-gemini-key';
    configureSupabaseEnv('0');
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const copilotRes = await aiCopilotPost(
      new Request('https://homelab.example.com/api/ai-copilot', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid-user-jwt',
        },
        body: JSON.stringify({ prompt: 'Explain setbacks' }),
      }),
    );
    expect(copilotRes.status).toBe(503);
    expect(await copilotRes.json()).toEqual({
      status: 'ai_off',
      aiOff: true,
      error: AI_OFF_ERROR,
    });

    const renderRes = await aiRenderPost(
      new Request('https://homelab.example.com/api/ai-render', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid-user-jwt',
        },
        body: JSON.stringify({ imageDataUrl: 'data:image/png;base64,AAAA' }),
      }),
    );
    expect(renderRes.status).toBe(503);
    expect(await renderRes.json()).toEqual({
      status: 'ai_off',
      aiOff: true,
      error: AI_OFF_ERROR,
    });

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('rejects missing or invalid Bearer tokens with 401 requiresAuth when AI and Supabase are configured', async () => {
    process.env.OPENAI_API_KEY = 'sk-test-openai-key';
    process.env.GEMINI_API_KEY = 'gm-test-gemini-key';
    configureSupabaseEnv();

    // Missing header -> 401
    const missingRes = await aiCopilotPost(
      new Request('https://homelab.example.com/api/ai-copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: 'Explain setbacks' }),
      }),
    );
    expect(missingRes.status).toBe(401);
    expect(missingRes.headers.get('cache-control')).toBe('no-store');
    expect(await missingRes.json()).toEqual({
      error: AI_AUTH_REQUIRED_ERROR,
      requiresAuth: true,
    });

    // Invalid JWT -> 401 on /api/ai-render too
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/auth/v1/user')) {
        return new Response(JSON.stringify({ msg: 'Invalid JWT' }), { status: 401 });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    const invalidRenderRes = await aiRenderPost(
      new Request('https://homelab.example.com/api/ai-render', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer expired-token',
        },
        body: JSON.stringify({ imageDataUrl: 'data:image/png;base64,AAAA' }),
      }),
    );
    expect(invalidRenderRes.status).toBe(401);
    expect(await invalidRenderRes.json()).toEqual({
      error: AI_AUTH_REQUIRED_ERROR,
      requiresAuth: true,
    });
  });

  it('normal path and over quota: allows authenticated requests under AI_DAILY_LIMIT, calls AI providers, and enforces 429 on both routes once limit is reached', async () => {
    process.env.OPENAI_API_KEY = 'sk-test-openai-key';
    process.env.GEMINI_API_KEY = 'gm-test-gemini-key';
    configureSupabaseEnv('2');

    let storedCount: number | null = null;
    const todayUtc = new Date().toISOString().slice(0, 10);

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();

      if (url.endsWith('/auth/v1/user')) {
        const headers = new Headers(init?.headers);
        expect(headers.get('apikey')).toBe('test-anon-key');
        expect(headers.get('authorization')).toBe('Bearer valid-user-jwt');
        return new Response(
          JSON.stringify({ id: 'usr-quota-1', email: 'planner@practice.com.au' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url.includes('/rest/v1/da_ai_usage_daily')) {
        if (init?.method === 'GET') {
          expect(url).toContain('user_id=eq.usr-quota-1');
          expect(url).toContain('app_id=eq.homelab-au');
          expect(url).toContain(`usage_date=eq.${todayUtc}`);
          return new Response(
            JSON.stringify(storedCount === null ? [] : [{ request_count: storedCount }]),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        if (init?.method === 'POST') {
          const body = JSON.parse(String(init.body)) as { request_count: number };
          storedCount = body.request_count;
          return new Response(JSON.stringify([{ request_count: storedCount }]), {
            status: 201,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (init?.method === 'PATCH') {
          const body = JSON.parse(String(init.body)) as { request_count: number };
          storedCount = body.request_count;
          return new Response(JSON.stringify([{ request_count: storedCount }]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
      }

      if (url === 'https://api.openai.com/v1/chat/completions') {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: 'Front setback is 4.5 m minimum under Estate DAP Cl. 2.1.',
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url.includes('generativelanguage.googleapis.com')) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      inlineData: {
                        mimeType: 'image/png',
                        data: 'BBBB',
                      },
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    // Request 1 -> inserts count=1 -> 200 cloud-ai on /api/ai-copilot
    const r1 = await aiCopilotPost(
      new Request('https://homelab.example.com/api/ai-copilot', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid-user-jwt',
        },
        body: JSON.stringify({ prompt: 'Check front setback' }),
      }),
    );
    expect(r1.status).toBe(200);
    expect(await r1.json()).toEqual({
      provider: 'cloud-ai',
      reply: 'Front setback is 4.5 m minimum under Estate DAP Cl. 2.1.',
    });
    expect(storedCount).toBe(1);

    // Request 2 -> increments count=2 -> 200 cloud-photoreal on /api/ai-render
    const r2 = await aiRenderPost(
      new Request('https://homelab.example.com/api/ai-render', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid-user-jwt',
        },
        body: JSON.stringify({ imageDataUrl: 'data:image/png;base64,AAAA' }),
      }),
    );
    expect(r2.status).toBe(200);
    expect(await r2.json()).toEqual({
      provider: 'cloud-photoreal',
      imageDataUrl: 'data:image/png;base64,BBBB',
    });
    expect(storedCount).toBe(2);

    // Request 3 -> count=2 >= limit=2 -> 429 quotaExceeded on /api/ai-copilot
    const r3 = await aiCopilotPost(
      new Request('https://homelab.example.com/api/ai-copilot', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid-user-jwt',
        },
        body: JSON.stringify({ prompt: 'One more prompt' }),
      }),
    );
    expect(r3.status).toBe(429);
    expect(r3.headers.get('cache-control')).toBe('no-store');
    expect(await r3.json()).toEqual({
      error: AI_QUOTA_EXCEEDED_ERROR,
      quotaExceeded: true,
    });

    // Request 4 -> count=2 >= limit=2 -> 429 quotaExceeded on /api/ai-render
    const r4 = await aiRenderPost(
      new Request('https://homelab.example.com/api/ai-render', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid-user-jwt',
        },
        body: JSON.stringify({ imageDataUrl: 'data:image/png;base64,AAAA' }),
      }),
    );
    expect(r4.status).toBe(429);
    expect(await r4.json()).toEqual({
      error: AI_QUOTA_EXCEEDED_ERROR,
      quotaExceeded: true,
    });
  });
});

describe('Bridge SSO (OS_AUTH_HANDOFF, REQUEST_AUTH), setSession, copilotClient & zero-PII activity', () => {
  it('activates Supabase Cloud Sync via setSession and handles OS_AUTH_HANDOFF + REQUEST_AUTH + APP_ACTIVITY over bridge', async () => {
    const React = await import('react');
    const { act } = await import('react');
    const { createRoot } = await import('react-dom/client');

    expect(
      isHostToChildMessage({ type: 'OS_AUTH_HANDOFF', handoffCode: 'b'.repeat(40) }),
    ).toBe(true);
    expect(isHostToChildMessage({ type: 'OS_AUTH_HANDOFF', handoffCode: 'short' })).toBe(false);

    // Direct setSession persists Supabase session
    const direct = await setSession({
      access_token: 'direct-token',
      refresh_token: 'direct-refresh',
      user: { id: 'usr-direct', email: 'studio@practice.com.au', display_name: 'Studio Direct' },
    });
    expect(direct?.provider).toBe('supabase');
    expect(direct?.isGuest).toBe(false);
    expect(loadActiveSession()?.refreshToken).toBe('direct-refresh');
    signOutUser();

    const posted: Array<{ msg: unknown; targetOrigin: string }> = [];
    const mockParent = {
      postMessage: (msg: unknown, targetOrigin: string) => {
        posted.push({ msg, targetOrigin });
      },
    } as unknown as Window;

    const originalParentDescriptor = Object.getOwnPropertyDescriptor(window, 'parent');
    const originalReferrerDescriptor = Object.getOwnPropertyDescriptor(document, 'referrer');
    Object.defineProperty(window, 'parent', {
      configurable: true,
      value: mockParent,
    });
    Object.defineProperty(document, 'referrer', {
      configurable: true,
      value: 'https://www.developmentawareness.com/computer',
    });

    const handoffCode = 'c'.repeat(48);
    const exchangeFetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          access_token: 'sso-access-token',
          refresh_token: 'sso-refresh-token',
          user: { id: 'usr-sso-99', email: 'sso@practice.com.au', display_name: 'SSO Member' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const receivedSessions: Array<{ userId: string; email: string }> = [];
    let triggerAuth: ((reason?: string) => void) | null = null;
    let triggerActivity: ((event: string, target?: string, meta?: Record<string, string>) => void) | null =
      null;

    const estate = ACTIVE_TRADING_ESTATES[0];
    const lot = makeSampleLot();
    const design = createInitialDesignForEstate(estate, lot);
    const report = evaluateDualGateCompliance(lot, estate, design);

    function Harness() {
      const { requestAuth, emitActivity: bridgeEmit } = useOSBridge({
        projectName: 'Private Secret Client House',
        lot,
        design,
        report,
        onInboundProject: () => {},
        onRenderStateChange: () => {},
        onBridgeModeChange: () => {},
        onAuthSession: (sess) => {
          receivedSessions.push({ userId: sess.userId, email: sess.email });
        },
      });
      triggerAuth = requestAuth;
      triggerActivity = bridgeEmit;
      return null;
    }

    const originalActEnv = (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean })
      .IS_REACT_ACT_ENVIRONMENT;
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      await act(async () => {
        root.render(React.createElement(Harness));
      });

      // Dispatch duplicate OS_AUTH_HANDOFF messages from exact desktop origin; verify single exchange only
      await act(async () => {
        window.dispatchEvent(
          new MessageEvent('message', {
            origin: 'https://www.developmentawareness.com',
            source: mockParent,
            data: { type: 'OS_AUTH_HANDOFF', handoffCode },
          }),
        );
        window.dispatchEvent(
          new MessageEvent('message', {
            origin: 'https://www.developmentawareness.com',
            source: mockParent,
            data: { type: 'OS_AUTH_HANDOFF', handoffCode },
          }),
        );
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(exchangeFetch).toHaveBeenCalledTimes(1);
      expect(receivedSessions).toEqual([{ userId: 'usr-sso-99', email: 'sso@practice.com.au' }]);
      expect(loadActiveSession()?.accessToken).toBe('sso-access-token');

      await act(async () => {
        triggerAuth?.('AI copilot sign-in required');
        triggerActivity?.('design_saved', 'cloud', {
          storage: 'cloud',
          state: 'VIC',
          email: 'should-be-stripped@example.com',
          projectName: 'Secret House',
        });
      });

      const reqAuthEntry = posted.find(
        (p) => p.msg && typeof p.msg === 'object' && (p.msg as Record<string, unknown>).type === 'REQUEST_AUTH',
      );
      const reqAuthMsg = reqAuthEntry?.msg as Record<string, unknown> | undefined;
      expect(reqAuthEntry?.targetOrigin).toBe('https://www.developmentawareness.com');
      expect(reqAuthMsg?.appId).toBe('homelab-au');
      expect(reqAuthMsg?.reason).toBe('AI copilot sign-in required');

      const activityEntry = posted.find(
        (p) => p.msg && typeof p.msg === 'object' && (p.msg as Record<string, unknown>).type === 'APP_ACTIVITY',
      );
      const activityMsg = activityEntry?.msg as Record<string, unknown> | undefined;
      expect(activityEntry?.targetOrigin).toBe('https://www.developmentawareness.com');
      expect(activityMsg?.source).toBe('home');
      expect(activityMsg?.event).toBe('design_saved');
      expect(activityMsg?.target).toBe('cloud');
      expect(activityMsg?.meta).toEqual({ storage: 'cloud', state: 'VIC' });
      expect(typeof activityMsg?.sessionId).toBe('string');
      expect(posted.every((p) => p.targetOrigin !== '*')).toBe(true);
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
      (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
        originalActEnv;
      if (originalParentDescriptor) {
        Object.defineProperty(window, 'parent', originalParentDescriptor);
      }
      if (originalReferrerDescriptor) {
        Object.defineProperty(document, 'referrer', originalReferrerDescriptor);
      }
    }
  });

  it('DA-11: sends nothing to untrusted parents, drops oversized/flooded messages with logging, and ignores extra origins in Vercel production', async () => {
    const React = await import('react');
    const { act } = React;
    const { createRoot } = await import('react-dom/client');
    const {
      resetOriginGuardForTests,
      setBridgeEnvOverrideForTests,
      buildFrameAncestorsCsp,
      isAllowedHostOrigin,
      parseExtraOrigins,
    } = await import('../src/bridge/originGuard');

    resetOriginGuardForTests();
    vi.useFakeTimers();
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const postMessage = vi.fn();
    const mockParent = { postMessage } as unknown as Window;

    const originalParentDescriptor = Object.getOwnPropertyDescriptor(window, 'parent');
    const originalReferrerDescriptor = Object.getOwnPropertyDescriptor(document, 'referrer');
    Object.defineProperty(window, 'parent', { configurable: true, value: mockParent });
    Object.defineProperty(document, 'referrer', { configurable: true, value: 'https://evil.example/embed' });

    const onInboundProject = vi.fn();
    const onThemeChange = vi.fn();
    const estate = ACTIVE_TRADING_ESTATES[0];
    const lot = makeSampleLot();
    const design = createInitialDesignForEstate(estate, lot);
    const report = evaluateDualGateCompliance(lot, estate, design);

    function Harness() {
      useOSBridge({
        projectName: 'Lockdown Test Residence',
        lot,
        design,
        report,
        onInboundProject,
        onRenderStateChange: () => {},
        onBridgeModeChange: () => {},
        onThemeChange,
      });
      return null;
    }

    const originalActEnv = (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      await act(async () => {
        root.render(React.createElement(Harness));
        vi.advanceTimersByTime(500);
        emitActivity('design_saved', 'cloud');
      });

      // Untrusted parent receives nothing
      expect(postMessage).not.toHaveBeenCalled();

      // Untrusted origins (evil & vercel.app) dropped and logged
      await act(async () => {
        window.dispatchEvent(
          new MessageEvent('message', {
            origin: 'https://evil.example',
            source: mockParent,
            data: { type: 'OS_THEME_SYNC', theme: 'light' },
          }),
        );
        window.dispatchEvent(
          new MessageEvent('message', {
            origin: 'https://development-awareness-website.vercel.app',
            source: mockParent,
            data: { type: 'OS_THEME_SYNC', theme: 'light' },
          }),
        );
      });
      expect(onThemeChange).not.toHaveBeenCalled();
      expect(postMessage).not.toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalled();

      // Referrer-stripped fallback: valid OS_INIT from exact desktop completes handshake
      warnSpy.mockClear();
      await act(async () => {
        window.dispatchEvent(
          new MessageEvent('message', {
            origin: 'https://www.developmentawareness.com',
            source: mockParent,
            data: { type: 'OS_INIT', theme: 'light', active: true },
          }),
        );
      });
      expect(onThemeChange).toHaveBeenCalledWith('light');
      expect(postMessage).toHaveBeenCalledWith(
        { type: 'APP_READY', appId: 'homelab-au', version: '1.0.0' },
        'https://www.developmentawareness.com',
      );

      // Oversized (> 64 KiB) dropped and logged
      onInboundProject.mockClear();
      warnSpy.mockClear();
      await act(async () => {
        window.dispatchEvent(
          new MessageEvent('message', {
            origin: 'https://www.developmentawareness.com',
            source: mockParent,
            data: {
              type: 'OS_PROJECT_SYNC',
              sourceAppId: 'feasolab-au',
              project: { id: 'p1', name: 'x'.repeat(70_000), location: { state: 'VIC' } },
            },
          }),
        );
      });
      expect(onInboundProject).not.toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalledWith(
        '[os-bridge] dropped message:',
        'payload_too_large',
        expect.objectContaining({ origin: 'https://www.developmentawareness.com' }),
      );

      // Flood (> 30 msg / 1000 ms) dropped and logged
      onThemeChange.mockClear();
      warnSpy.mockClear();
      vi.advanceTimersByTime(1_100);
      await act(async () => {
        for (let i = 0; i < 35; i += 1) {
          window.dispatchEvent(
            new MessageEvent('message', {
              origin: 'https://www.developmentawareness.com',
              source: mockParent,
              data: { type: 'OS_THEME_SYNC', theme: i % 2 === 0 ? 'light' : 'dark' },
            }),
          );
        }
      });
      expect(onThemeChange).toHaveBeenCalledTimes(30);
      expect(warnSpy).toHaveBeenCalledWith(
        '[os-bridge] dropped message:',
        'rate_limit_exceeded',
        expect.objectContaining({ origin: 'https://www.developmentawareness.com', limit: 30 }),
      );

      // Extra origins allowed in non-prod (rejecting wildcards) and ignored in VERCEL_ENV=production
      setBridgeEnvOverrideForTests({
        extraOriginsRaw: 'http://127.0.0.1:3000,https://*.vercel.app,*',
        vercelEnv: 'preview',
      });
      expect(parseExtraOrigins()).toEqual(['http://127.0.0.1:3000']);
      expect(isAllowedHostOrigin('http://127.0.0.1:3000')).toBe(true);
      expect(buildFrameAncestorsCsp()).toBe(
        "frame-ancestors 'self' https://www.developmentawareness.com https://developmentawareness.com http://127.0.0.1:3000",
      );

      setBridgeEnvOverrideForTests({
        extraOriginsRaw: 'http://127.0.0.1:3000',
        vercelEnv: 'production',
      });
      expect(parseExtraOrigins()).toEqual([]);
      expect(isAllowedHostOrigin('http://127.0.0.1:3000')).toBe(false);
      expect(buildFrameAncestorsCsp()).toBe(
        "frame-ancestors 'self' https://www.developmentawareness.com https://developmentawareness.com",
      );
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
      resetOriginGuardForTests();
      (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = originalActEnv;
      if (originalParentDescriptor) {
        Object.defineProperty(window, 'parent', originalParentDescriptor);
      }
      if (originalReferrerDescriptor) {
        Object.defineProperty(document, 'referrer', originalReferrerDescriptor);
      }
      vi.useRealTimers();
    }
  });

  it('sends standalone zero-PII beacons via navigator.sendBeacon and strips filenames/PII', () => {
    expect(extractSafeFileExtension('Client_Smith_Lot42.DXF')).toBe('dxf');
    expect(extractSafeFileExtension('confidential.ifc')).toBe('ifc');
    expect(extractSafeFileExtension('no-extension', 'PDF')).toBe('pdf');

    const beaconSpy = vi.fn().mockReturnValue(true);
    Object.defineProperty(navigator, 'sendBeacon', {
      configurable: true,
      value: beaconSpy,
    });

    const emitted = emitActivity('cad_imported', 'dxf', {
      ext: 'dxf',
      state: 'NSW',
      fileName: 'Client_Smith_Lot42.dxf',
      userEmail: 'owner@example.com',
    });

    expect(beaconSpy).toHaveBeenCalledTimes(1);
    const [url, rawBody] = beaconSpy.mock.calls[0] as [string, string];
    expect(url).toBe(ACTIVITY_ENDPOINT);
    const parsed = JSON.parse(rawBody) as Record<string, unknown>;
    expect(parsed.source).toBe('home');
    expect(parsed.event).toBe('cad_imported');
    expect(parsed.target).toBe('dxf');
    expect(parsed.meta).toEqual({ ext: 'dxf', state: 'NSW' });
    expect(parsed.sessionId).toBe(emitted?.sessionId);
    expect(rawBody).not.toContain('Client_Smith');
    expect(rawBody).not.toContain('owner@example.com');
  });

  it('attaches Bearer token and surfaces ai_off, 401 requiresAuth, and 429 quotaExceeded calmly across copilotClient, renderClient, and UI', async () => {
    const React = await import('react');
    const { act } = await import('react');
    const { createRoot } = await import('react-dom/client');

    const estate = ACTIVE_TRADING_ESTATES[0];
    const lot = makeSampleLot();
    const design = createInitialDesignForEstate(estate, lot);
    const report = evaluateDualGateCompliance(lot, estate, design);

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ status: 'ai_off', aiOff: true, error: AI_OFF_ERROR }),
          { status: 503, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ status: 'ai_off', aiOff: true, error: AI_OFF_ERROR }),
          { status: 503, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: AI_AUTH_REQUIRED_ERROR, requiresAuth: true }),
          { status: 401, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: AI_QUOTA_EXCEEDED_ERROR, quotaExceeded: true }),
          { status: 429, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    const resOffCopilot = await queryAiDesignCopilot(
      'Explain estate restrictions',
      lot,
      estate,
      design,
      report,
    );
    expect(resOffCopilot.aiOff).toBe(true);
    expect(resOffCopilot.notice).toContain('AI is off');
    expect(resOffCopilot.reply.length).toBeGreaterThan(0);

    const resOffRender = await requestAiRenderEnhancement({
      imageDataUrl: 'data:image/png;base64,AAAA',
      style: 'pbr-daylight',
      summary: 'Sample home',
    });
    expect(resOffRender.aiOff).toBe(true);
    expect(resOffRender.notice).toContain('AI is off');
    expect(resOffRender.provider).toBe('local-photoreal-studio');

    const res401 = await queryAiDesignCopilot('Explain estate restrictions', lot, estate, design, report);
    expect(res401.requiresAuth).toBe(true);
    expect(res401.notice).toBe(AI_AUTH_REQUIRED_ERROR);

    const res429 = await queryAiDesignCopilot('Explain estate restrictions', lot, estate, design, report, {
      accessToken: 'my-supabase-jwt',
    });
    expect(res429.quotaExceeded).toBe(true);
    expect(res429.notice).toBe(AI_QUOTA_EXCEEDED_ERROR);

    const fourthHeaders = new Headers((fetchSpy.mock.calls[3]?.[1] as RequestInit | undefined)?.headers);
    expect(fourthHeaders.get('authorization')).toBe('Bearer my-supabase-jwt');

    // Verify ComplianceAndCopilotRail renders the calm 'AI is off' status notice cleanly
    const originalActEnv = (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean })
      .IS_REACT_ACT_ENVIRONMENT;
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
      await act(async () => {
        root.render(
          React.createElement(ComplianceAndCopilotRail, {
            lot,
            estate,
            report,
            overlookingAlerts: 0,
            messages: [],
            aiBusy: false,
            aiError: null,
            aiNotice: AI_OFF_ERROR,
            onAutoFixAll: () => {},
            onSendPrompt: () => {},
            onApplyProposedPatch: () => {},
          }),
        );
      });
      const statusEl = container.querySelector('[role="status"]');
      expect(statusEl?.textContent).toContain('AI is off');
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
      (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
        originalActEnv;
    }
  });
});
