import { NextResponse } from 'next/server';
import { consumeAiDailyQuota, verifyAiAuth } from '../../../lib/aiAuthGuard';

interface RenderRequestBody {
  imageDataUrl?: string;
  style?: string;
  summary?: string;
}

/**
 * Next.js Route Handler for optional Gemini ArchViz photoreal presentation plate enhancement.
 * Never exposes API keys or raw errors; falls back cleanly to browser high-resolution studio grading.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const auth = await verifyAiAuth(request);
  if (!auth.allowed) {
    return auth.response;
  }

  let body: RenderRequestBody | undefined;
  try {
    body = (await request.json()) as RenderRequestBody;
  } catch {
    return NextResponse.json(
      { error: 'Invalid render payload.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const imageDataUrl = typeof body?.imageDataUrl === 'string' ? body.imageDataUrl : '';
  const summary = typeof body?.summary === 'string' ? body.summary.slice(0, 500) : '';
  const style = typeof body?.style === 'string' ? body.style.slice(0, 60) : 'pbr-daylight';

  if (!imageDataUrl.startsWith('data:image/png;base64,') || imageDataUrl.length > 8_000_000) {
    return NextResponse.json(
      { error: 'Invalid viewport snapshot provided.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  if (auth.mode === 'authenticated') {
    const quota = await consumeAiDailyQuota(auth.userId, 'homelab-au');
    if (!quota.allowed) {
      return quota.response;
    }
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
          return NextResponse.json(
            {
              provider: 'cloud-photoreal',
              imageDataUrl: `data:${mime};base64,${imgPart.inlineData.data}`,
            },
            { status: 200, headers: { 'Cache-Control': 'no-store' } },
          );
        }
      }
    } catch {
      // Fall back cleanly without exposing server details
    }
  }

  return NextResponse.json(
    { provider: 'local-photoreal-studio', imageDataUrl: '' },
    { status: 200, headers: { 'Cache-Control': 'no-store' } },
  );
}
