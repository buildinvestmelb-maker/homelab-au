interface ApiReq {
  method?: string;
  body?: unknown;
}

interface ApiRes {
  status: (code: number) => ApiRes;
  json: (payload: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

interface RenderRequestBody {
  imageDataUrl?: string;
  style?: string;
  summary?: string;
}

/**
 * Vercel Serverless Architectural Photoreal Render Endpoint.
 * Optionally calls GEMINI_API_KEY image enhancement when configured on Vercel.
 * Never exposes API keys or raw errors to the browser; falls back cleanly to
 * the browser's high-resolution 2x PBR + atmospheric grading studio pass.
 */
export default async function handler(req: ApiReq, res: ApiRes): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }

  const body = (typeof req.body === 'string' ? safeParse(req.body) : req.body) as
    | RenderRequestBody
    | undefined;
  const imageDataUrl = typeof body?.imageDataUrl === 'string' ? body.imageDataUrl : '';
  const summary = typeof body?.summary === 'string' ? body.summary.slice(0, 500) : '';
  const style = typeof body?.style === 'string' ? body.style.slice(0, 60) : 'pbr-daylight';

  if (!imageDataUrl.startsWith('data:image/png;base64,') || imageDataUrl.length > 8_000_000) {
    res.status(400).json({ error: 'Invalid viewport snapshot provided.' });
    return;
  }

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    try {
      const base64Data = imageDataUrl.replace(/^data:image\/png;base64,/, '');
      const prompt = [
        'Transform this exact 3D architectural CAD viewport into ultra-realistic Australian residential architectural photography.',
        'Preserve the exact building silhouette, wall positions, window placements, roof form, driveway, and camera perspective without altering geometry.',
        `Style: ${style === 'golden-dusk' ? 'Melbourne architectural twilight photography with warm 2700K interior glow and golden dusk sky' : 'Crisp Australian architectural daylight photography, natural soft shadows, fine kiln brick, spotted gum timber, Colorbond standing-seam metal, native landscaping'}.`,
        summary ? `Architectural specification: ${summary}` : '',
      ]
        .filter(Boolean)
        .join(' ');

      const model = process.env.AI_RENDER_MODEL || 'gemini-2.0-flash-exp-image-generation';
      const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { text: prompt },
                  { inlineData: { mimeType: 'image/png', data: base64Data } },
                ],
              },
            ],
            generationConfig: { responseModalities: ['IMAGE', 'TEXT'] },
          }),
        },
      );

      if (r.ok) {
        const data = (await r.json()) as {
          candidates?: Array<{
            content?: { parts?: Array<{ inlineData?: { mimeType?: string; data?: string } }> };
          }>;
        };
        const imgPart = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
        if (imgPart?.inlineData?.data) {
          const mime = imgPart.inlineData.mimeType || 'image/png';
          res.status(200).json({
            provider: 'cloud-photoreal',
            imageDataUrl: `data:${mime};base64,${imgPart.inlineData.data}`,
          });
          return;
        }
      }
    } catch {
      // Fall back cleanly without exposing server details
    }
  }

  res.status(200).json({
    provider: 'local-photoreal-studio',
    imageDataUrl: '',
  });
}

function safeParse(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}
