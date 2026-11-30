import { NextResponse } from 'next/server';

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

export async function GET(request: Request): Promise<NextResponse> {
  const { searchParams } = new URL(request.url);
  const state = (searchParams.get('state') || 'VIC').toUpperCase();
  if (!VALID_STATES.has(state)) {
    return NextResponse.json(
      { error: 'Unsupported Australian state or territory code.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  return NextResponse.json(
    {
      state,
      ...STATE_PORTALS[state],
      nccEdition: 'NCC 2022 Volume Two (Amendment 1)',
      disclaimer:
        'Commercial pre-certification guidance only — confirm live title covenants and council overlays prior to construction.',
    },
    { status: 200, headers: { 'Cache-Control': 'public, max-age=3600' } },
  );
}
