interface ApiReq {
  method?: string;
  query?: Record<string, string | string[] | undefined>;
}

interface ApiRes {
  status: (code: number) => ApiRes;
  json: (payload: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

const VALID_STATES = new Set(['NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT']);

const STATE_PORTALS: Record<string, { planningPortal: string; cadastreSource: string }> = {
  VIC: { planningPortal: 'VicPlan (Planning Victoria)', cadastreSource: 'DataVic / Vicmap Property' },
  NSW: { planningPortal: 'NSW Planning Portal (Codes SEPP)', cadastreSource: 'NSW Spatial Services' },
  QLD: { planningPortal: 'Queensland Development Code (QDC)', cadastreSource: 'Queensland Spatial (QSpatial)' },
  WA: { planningPortal: 'PlanWA / R-Codes Vol 1', cadastreSource: 'Landgate SLIP' },
  SA: { planningPortal: 'PlanSA — Planning & Design Code', cadastreSource: 'Location SA' },
  TAS: { planningPortal: 'PlanBuild Tasmania', cadastreSource: 'theLIST Tasmania' },
  ACT: { planningPortal: 'ACTmapi / Territory Plan', cadastreSource: 'ACTmapi Cadastre' },
  NT: { planningPortal: 'NT Planning Scheme / ILIS', cadastreSource: 'NR Maps NT' },
};

/**
 * Lightweight Vercel serverless metadata endpoint returning official 8-state
 * planning & cadastre guidance portals with zero CORS friction.
 */
export default function handler(req: ApiReq, res: ApiRes): void {
  res.setHeader('Cache-Control', 'public, max-age=3600');
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }
  const rawState = Array.isArray(req.query?.state) ? req.query?.state[0] : req.query?.state;
  const state = (rawState || 'VIC').toUpperCase();
  if (!VALID_STATES.has(state)) {
    res.status(400).json({ error: 'Unsupported Australian state or territory code.' });
    return;
  }
  res.status(200).json({
    state,
    ...STATE_PORTALS[state],
    nccEdition: 'NCC 2022 Volume Two (Amendment 1)',
    disclaimer:
      'Commercial pre-certification guidance only — confirm live title covenants and council overlays prior to construction.',
  });
}
