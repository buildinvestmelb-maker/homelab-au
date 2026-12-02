export interface AiRenderEnhancementResult {
  provider: 'cloud-photoreal' | 'local-photoreal-studio';
  imageDataUrl?: string;
  aiOff?: boolean;
  requiresAuth?: boolean;
  quotaExceeded?: boolean;
  notice?: string;
}

export interface AiRenderEnhancementRequest {
  imageDataUrl: string;
  style: string;
  summary: string;
  accessToken?: string | null;
}

const DEFAULT_AI_OFF_NOTICE =
  'AI is off. CAD, Dual-Gate compliance checks, and exports remain available.';

/**
 * Calls `/api/ai-render` for optional cloud photoreal enhancement and surfaces
 * `ai_off`, `auth_unconfigured`, `401`, and `429` states calmly without empty results.
 */
export async function requestAiRenderEnhancement(
  params: AiRenderEnhancementRequest,
): Promise<AiRenderEnhancementResult> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const token = params.accessToken?.trim();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const res = await fetch('/api/ai-render', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        imageDataUrl: params.imageDataUrl,
        style: params.style,
        summary: params.summary,
      }),
    });

    if (res.status === 401) {
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        requiresAuth?: boolean;
      };
      if (data.requiresAuth) {
        return {
          provider: 'local-photoreal-studio',
          requiresAuth: true,
          notice:
            data.error ||
            'Sign in with your free Lab Account to use AI Studio Copilot and renders.',
        };
      }
    }

    if (res.status === 429) {
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        quotaExceeded?: boolean;
      };
      return {
        provider: 'local-photoreal-studio',
        quotaExceeded: Boolean(data.quotaExceeded ?? true),
        notice:
          data.error ||
          'You have reached today’s AI usage limit. CAD, Dual-Gate compliance checks and exports remain unlimited.',
      };
    }

    if (res.status === 503) {
      const data = (await res.json().catch(() => ({}))) as {
        status?: string;
        aiOff?: boolean;
        authUnconfigured?: boolean;
        error?: string;
      };
      if (
        data.status === 'ai_off' ||
        data.aiOff ||
        data.status === 'auth_unconfigured' ||
        data.authUnconfigured
      ) {
        return {
          provider: 'local-photoreal-studio',
          aiOff: true,
          notice: data.error || DEFAULT_AI_OFF_NOTICE,
        };
      }
      if (data.error) {
        return {
          provider: 'local-photoreal-studio',
          notice: data.error,
        };
      }
    }

    if (res.ok) {
      const data = (await res.json().catch(() => ({}))) as {
        status?: string;
        aiOff?: boolean;
        error?: string;
        provider?: string;
        imageDataUrl?: string;
      };
      if (data.status === 'ai_off' || data.aiOff) {
        return {
          provider: 'local-photoreal-studio',
          aiOff: true,
          notice: data.error || DEFAULT_AI_OFF_NOTICE,
        };
      }
      if (data.imageDataUrl) {
        return {
          provider: 'cloud-photoreal',
          imageDataUrl: data.imageDataUrl,
        };
      }
    }
  } catch {
    // Stay with high-resolution browser-graded plate cleanly
  }

  return { provider: 'local-photoreal-studio' };
}
