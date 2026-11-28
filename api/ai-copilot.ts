interface ApiReq {
  method?: string;
  body?: unknown;
}

interface ApiRes {
  status: (code: number) => ApiRes;
  json: (payload: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

interface CopilotContextPayload {
  prompt?: string;
  context?: {
    state?: string;
    lotWidthM?: number;
    lotDepthM?: number;
    frontageType?: string;
    balRating?: string;
    estateName?: string;
    stateCodeName?: string;
    estateRules?: Record<string, unknown>;
    failingChecks?: Array<{
      title: string;
      measured: string;
      required: string;
      clauseRef: string;
    }>;
  };
}

/**
 * Vercel Serverless AI Design Co-Pilot endpoint.
 * Secrets (OPENAI_API_KEY / ANTHROPIC_API_KEY / GEMINI_API_KEY) remain strictly server-side.
 * Never returns stack traces or secret values to the client.
 */
export default async function handler(req: ApiReq, res: ApiRes): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }

  const body = (typeof req.body === 'string' ? safeJsonParse(req.body) : req.body) as
    | CopilotContextPayload
    | undefined;
  const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
  if (!prompt || prompt.length > 1000) {
    res.status(400).json({ error: 'Please provide a valid design prompt under 1,000 characters.' });
    return;
  }

  const ctx = body?.context ?? {};
  const systemPrompt = [
    'You are HomeLab. DA, an Australian commercial Class 1a residential architectural & building code co-pilot.',
    'Always use Australian English, metric units (mm, m, m2, Squares), and plain professional wording.',
    'Strictly enforce BOTH Gate 1 (Active Trading Estate DAP Design Guidelines) and Gate 2 (NCC 2022 Volume Two + ABCB Livable Housing Part H8 + State Siting Code).',
    'Never advise violating a setback, garage frontage cap, dark roof ban, or NCC Part H8 clearance.',
    'Keep responses concise (3-5 bullet points max) and cite exact clauses from the active context.',
  ].join(' ');

  const userContent = `Active Lot & Estate Context:\n${JSON.stringify(ctx)}\n\nDesigner Prompt:\n${prompt}`;

  const openAiKey = process.env.OPENAI_API_KEY?.trim();
  const anthropicKey = process.env.ANTHROPIC_API_KEY?.trim();
  const geminiKey = process.env.GEMINI_API_KEY?.trim();

  try {
    if (openAiKey) {
      const r = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${openAiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: process.env.AI_MODEL || 'gpt-4o-mini',
          temperature: 0.2,
          max_tokens: 380,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userContent },
          ],
        }),
      });
      if (r.ok) {
        const data = (await r.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const reply = data.choices?.[0]?.message?.content?.trim();
        if (reply) {
          res.status(200).json({ provider: 'cloud-ai', reply });
          return;
        }
      }
    }

    if (anthropicKey) {
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'x-api-key': anthropicKey,
          'anthropic-version': '2023-06-01',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: process.env.AI_MODEL || 'claude-3-5-sonnet-latest',
          max_tokens: 380,
          system: systemPrompt,
          messages: [{ role: 'user', content: userContent }],
        }),
      });
      if (r.ok) {
        const data = (await r.json()) as { content?: Array<{ text?: string }> };
        const reply = data.content?.[0]?.text?.trim();
        if (reply) {
          res.status(200).json({ provider: 'cloud-ai', reply });
          return;
        }
      }
    }

    if (geminiKey) {
      const model = process.env.AI_MODEL || 'gemini-2.0-flash';
      const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: 'user', parts: [{ text: userContent }] }],
          }),
        },
      );
      if (r.ok) {
        const data = (await r.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const reply = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (reply) {
          res.status(200).json({ provider: 'cloud-ai', reply });
          return;
        }
      }
    }
  } catch {
    // Fall through cleanly without exposing stack trace or keys
  }

  res.status(200).json({
    provider: 'deterministic-solver',
    reply: '',
  });
}

function safeJsonParse(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}
