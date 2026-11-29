import { useState } from 'react';
import { Download } from 'lucide-react';
import { openingWorldCoords } from '../engines/cad/geometryQueries';
import { getResCodeB17ProfilePoints } from '../engines/cad/spatialBimEngine';
import type { ArchitecturalScene, StudioTheme } from '../types/architecture';
import type { ComplianceReport, EstateGuidelineProfile, LotGeometry } from '../types/homeDesign';

interface ElevationsAndSectionViewProps {
  lot: LotGeometry;
  scene: ArchitecturalScene;
  report: ComplianceReport;
  theme: StudioTheme;
  projectName?: string;
  estate?: EstateGuidelineProfile;
  onExportA3Set?: () => void;
}

type DrawingSheet = 'street-elevation' | 'rear-elevation' | 'side-b17' | 'section-aa';

interface ResolvedDatum {
  label: string;
  elev: number;
  rawY: number;
  labelY: number;
  highlight?: boolean;
}

/**
 * Resolves vertical collisions between closely spaced architectural RL datum labels
 * (e.g. NGL 0.000 & FFL +0.24m, or G.CL & U.FFL) with clean angled leader elbows.
 */
function layoutNonCollidingDatums(
  items: Array<{ label: string; elev: number; highlight?: boolean }>,
  toY: (e: number) => number,
  minGapPx = 13.5,
): ResolvedDatum[] {
  const sorted = items
    .map((d) => ({ ...d, rawY: toY(d.elev), labelY: toY(d.elev) }))
    .toSorted((a, b) => b.rawY - a.rawY); // Bottom (NGL) up to Top (MAX HT)

  for (let i = 1; i < sorted.length; i += 1) {
    const below = sorted[i - 1];
    const curr = sorted[i];
    if (below.labelY - curr.labelY < minGapPx) {
      curr.labelY = below.labelY - minGapPx;
    }
  }
  return sorted;
}

export function ElevationsAndSectionView({
  lot,
  scene,
  report,
  theme,
  projectName = 'HomeLab. DA Residence',
  estate,
  onExportA3Set,
}: ElevationsAndSectionViewProps) {
  const [sheet, setSheet] = useState<DrawingSheet>('street-elevation');
  const isPaper = theme === 'paper';
  const ink = isPaper ? '#18181b' : '#f4f3ef';
  const muted = isPaper ? '#57534e' : '#a8a6a1';
  const accent = isPaper ? '#c2512d' : '#d96b43';
  const fillWall = isPaper ? '#f4f1ea' : '#24272c';
  const fillTimber = isPaper ? '#e9dccb' : '#3d3024';
  const fillRoof = isPaper ? '#d8d4ca' : '#353941';
  const fillCut = isPaper ? '#22211f' : '#e4e2dc';
  const shadowFill = isPaper ? 'rgba(24,24,27,0.13)' : 'rgba(0,0,0,0.38)';

  const vbW = 860;
  const vbH = 470;
  const groundY = 342;
  const marginX = 96;
  const rightDatumW = 112;
  const drawW = vbW - marginX - rightDatumW;

  const spanAxisM = sheet === 'side-b17' ? Math.max(14, lot.depthM) : Math.max(9, lot.widthM);
  const scaleX = drawW / spanAxisM;
  const scaleY = Math.min(25, Math.max(19, scaleX * 0.88));
  const x0 = marginX;

  const toX = (mPos: number) => x0 + mPos * scaleX;
  const toY = (mElev: number) => groundY - mElev * scaleY;

  const gWalls = scene.walls.filter((w) => w.level === 1);
  const uWalls = scene.walls.filter((w) => w.level === 2);

  const bboxFor = (list: typeof gWalls) => {
    if (list.length === 0) return null;
    let minX = lot.widthM;
    let maxX = 0;
    let minY = lot.depthM;
    let maxY = 0;
    let maxH = 2.74;
    for (const w of list) {
      minX = Math.min(minX, w.x1, w.x2);
      maxX = Math.max(maxX, w.x1, w.x2);
      minY = Math.min(minY, w.y1, w.y2);
      maxY = Math.max(maxY, w.y1, w.y2);
      maxH = Math.max(maxH, w.heightMm / 1000);
    }
    return { minX, maxX, minY, maxY, maxH };
  };

  const gBox = bboxFor(gWalls);
  const uBox = bboxFor(uWalls);

  const fflGround = 0.24;
  const clGround = fflGround + (gBox?.maxH ?? 2.74);
  const fflUpper = clGround + 0.3;
  const clUpper = fflUpper + (uBox?.maxH ?? 2.55);
  const eaveTop = scene.storeys === 2 && uBox ? clUpper : clGround;
  const topSpanM =
    sheet === 'side-b17'
      ? scene.storeys === 2 && uBox
        ? uBox.maxY - uBox.minY
        : gBox
          ? gBox.maxY - gBox.minY
          : 15
      : scene.storeys === 2 && uBox
        ? uBox.maxX - uBox.minX
        : gBox
          ? gBox.maxX - gBox.minX
          : 11;

  const roofRise =
    scene.roofType === 'flat-parapet'
      ? 0.62
      : Math.max(0.85, Math.min(3.1, (topSpanM / 2) * Math.tan((scene.roofPitchDeg * Math.PI) / 180)));
  const ridgeElev = eaveTop + 0.24 + roofRise;

  // Openings visible on front/rear/side elevation
  const wallMap = new Map(scene.walls.map((w) => [w.id, w]));
  const facadeOpenings = scene.openings
    .map((op) => {
      const w = wallMap.get(op.wallId);
      if (!w) return null;
      const isHoriz = Math.abs(w.y2 - w.y1) < 0.25;
      const isVert = Math.abs(w.x2 - w.x1) < 0.25;
      const { cx, cy } = openingWorldCoords(op, w);

      if (sheet === 'side-b17') {
        if (!isVert || !gBox) return null;
        const isWest = Math.abs(cx - gBox.minX) < 1.2;
        if (!isWest) return null;
        return { op, posM: cy, wallType: w.wallType };
      }

      if (!isHoriz || !gBox) return null;
      const isStreetFace = Math.abs(cy - gBox.maxY) < 2.2;
      const isRearFace = Math.abs(cy - gBox.minY) < 2.8;
      if (sheet === 'street-elevation' && !isStreetFace) return null;
      if (sheet === 'rear-elevation' && !isRearFace) return null;
      return { op, posM: cx, wallType: w.wallType };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  // Live Cross-Section A-A' wall intersections
  const cutY = scene.sectionCut.yM;
  const cutWalls = scene.walls.filter((w) => {
    const minY = Math.min(w.y1, w.y2) - 0.15;
    const maxY = Math.max(w.y1, w.y2) + 0.15;
    return cutY >= minY && cutY <= maxY && Math.abs(w.y2 - w.y1) > 0.2;
  });

  const resolvedDatums = layoutNonCollidingDatums(
    [
      { label: 'NGL 0.000', elev: 0 },
      { label: `FFL +${fflGround.toFixed(2)}m`, elev: fflGround },
      { label: `G.CL +${clGround.toFixed(2)}m`, elev: clGround },
      ...(scene.storeys === 2 && uBox
        ? [
            { label: `U.FFL +${fflUpper.toFixed(2)}m`, elev: fflUpper },
            { label: `U.CL +${clUpper.toFixed(2)}m`, elev: clUpper },
          ]
        : []),
      { label: `RIDGE +${ridgeElev.toFixed(2)}m`, elev: ridgeElev },
      { label: `MAX HT ${report.governingMaxHeightM.toFixed(1)}m`, elev: report.governingMaxHeightM, highlight: true },
    ],
    toY,
    13.5,
  );

  // ResCode B17 envelope cross-section path (shown on street/rear elevations and side view!)
  const b17Profile = getResCodeB17ProfilePoints(
    report.governingSideSetbackM,
    report.governingMaxHeightM,
  );
  const b17Polyline =
    sheet !== 'side-b17'
      ? [
          ...b17Profile.map((p) => `${toX(p.offsetM)},${toY(p.heightM)}`),
          ...b17Profile
            .toReversed()
            .map((p) => `${toX(lot.widthM - p.offsetM)},${toY(p.heightM)}`),
        ].join(' ')
      : '';

  const sheetMeta: Record<DrawingSheet, { code: string; title: string }> = {
    'street-elevation': { code: 'A-201', title: 'SOUTH / STREET ELEVATION' },
    'rear-elevation': { code: 'A-202', title: 'NORTH / REAR ELEVATION' },
    'side-b17': { code: 'A-203', title: 'WEST ELEVATION & B17 ENVELOPE' },
    'section-aa': { code: 'A-301', title: `SECTION A–A’ (CUT Y=${cutY.toFixed(1)}m)` },
  };

  const gMin = sheet === 'side-b17' ? gBox?.minY ?? 0 : gBox?.minX ?? 0;
  const gMax = sheet === 'side-b17' ? gBox?.maxY ?? 0 : gBox?.maxX ?? 0;
  const uMin = sheet === 'side-b17' ? uBox?.minY ?? 0 : uBox?.minX ?? 0;
  const uMax = sheet === 'side-b17' ? uBox?.maxY ?? 0 : uBox?.maxX ?? 0;

  return (
    <div className="rounded-xl border border-[var(--studio-border)] bg-[var(--studio-surface)] overflow-hidden flex flex-col">
      {/* Drawing Sheet Selector */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-[var(--studio-border)] text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['street-elevation', 'A-201 · Street Elevation'],
              ['rear-elevation', 'A-202 · North Elevation'],
              ['side-b17', 'A-203 · Side & B17 Envelope'],
              ['section-aa', `A-301 · Structural Section A–A’`],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setSheet(k)}
              className={`px-3 py-1.5 rounded-lg font-mono text-[11px] font-medium cursor-pointer transition ${
                sheet === k
                  ? 'bg-[var(--studio-accent)] text-[var(--studio-accent-ink)]'
                  : 'text-[var(--studio-ink-muted)] hover:bg-[var(--studio-surface-2)] hover:text-[var(--studio-ink)]'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="font-mono text-[11px] text-[var(--studio-ink-muted)]">
            Scale 1:100 @ A3 · {scene.roofType.toUpperCase()} {scene.roofPitchDeg}° · Eaves{' '}
            {scene.eaveOverhangMm}mm
          </span>
          {onExportA3Set && (
            <button
              type="button"
              onClick={onExportA3Set}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--studio-ink)] text-[var(--studio-surface)] text-[11px] font-semibold hover:opacity-90 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export 4-Sheet A3 .PDF
            </button>
          )}
        </div>
      </div>

      {/* Publication-Grade Council / DAP A3 Drawing Sheet */}
      <div className="p-4 drafting-paper-grid overflow-x-auto">
        <svg
          viewBox={`0 0 ${vbW} ${vbH}`}
          className="w-full min-w-[660px] max-h-[540px] bg-[var(--studio-surface)] rounded-lg border border-[var(--studio-border-strong)] shadow-xs"
          role="img"
          aria-label={`Architectural orthographic ${sheet}`}
        >
          <defs>
            {/* Running-Bond Australian Brick Course Hatch */}
            <pattern id="el-brick" width="16" height="8" patternUnits="userSpaceOnUse">
              <rect width="16" height="8" fill={fillWall} />
              <path
                d="M0 4 H16 M0 8 H16 M8 0 V4 M0 4 V8 M16 4 V8"
                stroke={muted}
                strokeWidth="0.35"
                opacity="0.48"
              />
            </pattern>
            {/* Vertical Standing-Seam Timber / Colorbond Cladding Hatch */}
            <pattern id="el-timber" width="6" height="20" patternUnits="userSpaceOnUse">
              <rect width="6" height="20" fill={fillTimber} />
              <line x1="0" y1="0" x2="0" y2="20" stroke={muted} strokeWidth="0.45" opacity="0.55" />
            </pattern>
            {/* Standing-Seam Colorbond Roof Hatch */}
            <pattern id="el-roof" width="8" height="20" patternUnits="userSpaceOnUse">
              <rect width="8" height="20" fill={fillRoof} />
              <line x1="0" y1="0" x2="0" y2="20" stroke={ink} strokeWidth="0.35" opacity="0.35" />
            </pattern>
            {/* Cut Earth 45-degree Architectural Hatch */}
            <pattern id="el-earth" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="10" stroke={muted} strokeWidth="0.6" opacity="0.35" />
            </pattern>
            {/* Glazing Reflection Slash Pattern */}
            <pattern id="el-glass" width="18" height="18" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
              <rect width="18" height="18" fill={isPaper ? '#ddebf7' : '#243547'} />
              <line x1="4" y1="0" x2="4" y2="18" stroke="#ffffff" strokeWidth="1.2" opacity={isPaper ? '0.65' : '0.18'} />
              <line x1="8" y1="0" x2="8" y2="18" stroke="#ffffff" strokeWidth="0.5" opacity={isPaper ? '0.45' : '0.12'} />
            </pattern>
            {/* Insulation R4.0 Batt Squiggle Pattern for Section Cut */}
            <pattern id="el-batt" width="10" height="8" patternUnits="userSpaceOnUse">
              <path d="M0 4 Q2.5 0 5 4 T10 4" fill="none" stroke={accent} strokeWidth="0.7" opacity="0.7" />
            </pattern>
          </defs>

          {/* Outer A3 Drawing Sheet Border */}
          <rect x={10} y={10} width={vbW - 20} height={vbH - 20} fill="none" stroke={ink} strokeWidth={1.2} />
          <rect x={14} y={14} width={vbW - 28} height={vbH - 94} fill="none" stroke={muted} strokeWidth={0.5} />

          {/* Subtle Architectural Tree Silhouettes Framing Lot Edges (Elevation Context) */}
          {sheet !== 'section-aa' && (
            <g opacity={0.22}>
              <line x1={toX(0.35)} y1={groundY} x2={toX(0.35)} y2={groundY - 72} stroke={ink} strokeWidth={1.5} />
              <circle cx={toX(0.35)} cy={groundY - 94} r={24} fill="none" stroke={ink} strokeWidth={1} />
              <circle cx={toX(0.1)} cy={groundY - 82} r={16} fill="none" stroke={ink} strokeWidth={0.8} />
              <line x1={toX(spanAxisM - 0.35)} y1={groundY} x2={toX(spanAxisM - 0.35)} y2={groundY - 64} stroke={ink} strokeWidth={1.5} />
              <circle cx={toX(spanAxisM - 0.35)} cy={groundY - 82} r={20} fill="none" stroke={ink} strokeWidth={1} />
            </g>
          )}

          {/* Lot Boundary Vertical Title Lines */}
          <line x1={toX(0)} y1={38} x2={toX(0)} y2={groundY + 14} stroke={muted} strokeWidth={0.95} strokeDasharray="7 3 2 3" />
          <line x1={toX(spanAxisM)} y1={38} x2={toX(spanAxisM)} y2={groundY + 14} stroke={muted} strokeWidth={0.95} strokeDasharray="7 3 2 3" />
          <text x={toX(0)} y={30} textAnchor="middle" fill={muted} fontSize={8.5} fontFamily="monospace" fontWeight={600}>
            {sheet === 'side-b17' ? 'REAR TITLE' : 'WEST TITLE'}
          </text>
          <text x={toX(spanAxisM)} y={30} textAnchor="middle" fill={muted} fontSize={8.5} fontFamily="monospace" fontWeight={600}>
            {sheet === 'side-b17' ? 'STREET FRONTAGE' : 'EAST TITLE'}
          </text>

          {/* ResCode B17 / State Daylight Setback Envelope Overlay */}
          {b17Polyline && (
            <g>
              <polyline
                points={b17Polyline}
                fill="none"
                stroke={ridgeElev > report.governingMaxHeightM ? '#dc2626' : '#0284c7'}
                strokeWidth={1.15}
                strokeDasharray="6 3"
              />
              <text
                x={toX(report.governingSideSetbackM) + 6}
                y={toY(report.governingMaxHeightM) + 11}
                fill="#0284c7"
                fontSize={7.5}
                fontFamily="monospace"
                fontWeight={600}
              >
                RESCODE B17 / {lot.state} DAYLIGHT ENVELOPE
              </text>
            </g>
          )}

          {/* Statutory Max Height Dashed Line */}
          <line
            x1={toX(0)}
            y1={toY(report.governingMaxHeightM)}
            x2={toX(spanAxisM)}
            y2={toY(report.governingMaxHeightM)}
            stroke={ridgeElev > report.governingMaxHeightM ? '#dc2626' : accent}
            strokeWidth={1.1}
            strokeDasharray="6 4"
          />

          {/* Natural Ground Line + Hatched Cut Earth Sub-base */}
          <rect x={24} y={groundY} width={vbW - 134} height={14} fill="url(#el-earth)" />
          <line x1={24} y1={groundY} x2={vbW - 110} y2={groundY} stroke={ink} strokeWidth={2.2} />

          {/* Ground Floor Massing / Structural Waffle Slab Cut */}
          {gBox && (
            <g>
              {sheet === 'section-aa' ? (
                <>
                  {/* Waffle Raft Slab with Edge Beams & Footings! */}
                  <path
                    d={`M ${toX(gMin)} ${toY(fflGround)} H ${toX(gMax)} V ${groundY + 8} H ${toX(gMax) - 10} V ${groundY} H ${toX(gMin) + 10} V ${groundY + 8} H ${toX(gMin)} Z`}
                    fill={fillCut}
                    stroke={ink}
                    strokeWidth={1.2}
                  />
                  {/* Ground Ceiling Joist + R4.0 Thermal Insulation Layer */}
                  <rect
                    x={toX(gMin)}
                    y={toY(clGround + 0.16)}
                    width={(gMax - gMin) * scaleX}
                    height={0.16 * scaleY}
                    fill="url(#el-batt)"
                    stroke={ink}
                    strokeWidth={0.8}
                  />
                </>
              ) : (
                <>
                  {/* Concrete Slab Edge Plinth */}
                  <rect
                    x={toX(gMin)}
                    y={toY(fflGround)}
                    width={(gMax - gMin) * scaleX}
                    height={fflGround * scaleY}
                    fill={fillCut}
                  />
                  {/* Hatched Brickwork Ground Facade */}
                  <rect
                    x={toX(gMin)}
                    y={toY(clGround)}
                    width={(gMax - gMin) * scaleX}
                    height={(clGround - fflGround) * scaleY}
                    fill="url(#el-brick)"
                    stroke={ink}
                    strokeWidth={1.6}
                  />
                  {/* 45-Degree Cast Architectural Eave Shadow across Upper Facade! */}
                  <rect
                    x={toX(gMin)}
                    y={toY(clGround)}
                    width={(gMax - gMin) * scaleX}
                    height={Math.min(18, (scene.eaveOverhangMm / 1000) * scaleY * 1.1)}
                    fill={shadowFill}
                  />
                  {/* Townhome / Duplex Bay Articulation & Recessed Shadow Lines */}
                  {scene.dwellingCount >= 2 && sheet !== 'side-b17' && (
                    <>
                      {Array.from({ length: scene.dwellingCount - 1 }).map((_, idx) => {
                        const divX = toX(gMin + ((gMax - gMin) * (idx + 1)) / scene.dwellingCount);
                        return (
                          <g key={idx}>
                            <line x1={divX} y1={toY(clGround)} x2={divX} y2={toY(fflGround)} stroke={ink} strokeWidth={1.4} />
                            <rect x={divX} y={toY(clGround)} width={5} height={(clGround - fflGround) * scaleY} fill={shadowFill} />
                          </g>
                        );
                      })}
                    </>
                  )}
                </>
              )}
            </g>
          )}

          {/* Upper Floor Massing + Frameless Glass Balcony Balustrade */}
          {scene.storeys === 2 && uBox && (
            <g>
              <rect
                x={toX(uMin)}
                y={toY(fflUpper)}
                width={(uMax - uMin) * scaleX}
                height={(fflUpper - clGround) * scaleY}
                fill={fillCut}
              />
              <rect
                x={toX(uMin)}
                y={toY(clUpper)}
                width={(uMax - uMin) * scaleX}
                height={(clUpper - fflUpper) * scaleY}
                fill={sheet === 'section-aa' ? 'transparent' : 'url(#el-timber)'}
                stroke={ink}
                strokeWidth={1.6}
              />
              {sheet !== 'section-aa' && (
                <>
                  {/* Upper Eave Cast Shadow */}
                  <rect
                    x={toX(uMin)}
                    y={toY(clUpper)}
                    width={(uMax - uMin) * scaleX}
                    height={11}
                    fill={shadowFill}
                  />
                  {/* Street Elevation Frameless Glass Balcony Rail */}
                  {sheet === 'street-elevation' && (
                    <g>
                      <rect
                        x={toX(uMin) + 4}
                        y={toY(fflUpper + 1.05)}
                        width={(uMax - uMin) * scaleX - 8}
                        height={1.05 * scaleY}
                        fill="url(#el-glass)"
                        opacity={0.72}
                        stroke={ink}
                        strokeWidth={0.9}
                      />
                      <line
                        x1={toX(uMin) + 3}
                        y1={toY(fflUpper + 1.05)}
                        x2={toX(uMax) - 3}
                        y2={toY(fflUpper + 1.05)}
                        stroke={ink}
                        strokeWidth={1.6}
                      />
                    </g>
                  )}
                </>
              )}
            </g>
          )}

          {/* Roof Profile with Fascia, Quad Gutter, Rainwater Downpipes & Structural Timber Trusses in Section! */}
          {(uBox || gBox) &&
            (() => {
              const rMin = scene.storeys === 2 && uBox ? uMin : gMin;
              const rMax = scene.storeys === 2 && uBox ? uMax : gMax;
              const eaveM = scene.roofType === 'flat-parapet' ? 0.1 : scene.eaveOverhangMm / 1000;
              const lx = toX(rMin - eaveM);
              const rx = toX(rMax + eaveM);
              const ey = toY(eaveTop);
              const ry = toY(ridgeElev);
              const midX = (lx + rx) / 2;

              if (scene.roofType === 'flat-parapet') {
                return (
                  <g>
                    <rect
                      x={toX(rMin)}
                      y={ry}
                      width={(rMax - rMin) * scaleX}
                      height={ey - ry}
                      fill={sheet === 'section-aa' ? 'url(#el-batt)' : 'url(#el-roof)'}
                      stroke={ink}
                      strokeWidth={1.6}
                    />
                    {/* Parapet Aluminium Coping Cap */}
                    <rect x={toX(rMin) - 2} y={ry - 3} width={(rMax - rMin) * scaleX + 4} height={4} fill={ink} />
                    {/* Articulated Centre Bay Step on Townhomes */}
                    {scene.dwellingCount >= 3 && sheet !== 'side-b17' && (
                      <rect
                        x={toX(rMin + (rMax - rMin) / 3)}
                        y={ry - 7}
                        width={((rMax - rMin) * scaleX) / 3}
                        height={7}
                        fill={fillTimber}
                        stroke={ink}
                        strokeWidth={1.3}
                      />
                    )}
                  </g>
                );
              }

              if (scene.roofType === 'skillion') {
                return (
                  <g>
                    <polygon
                      points={`${lx},${ey} ${rx},${ey} ${rx},${ry} ${lx},${ey - 5}`}
                      fill="url(#el-roof)"
                      stroke={ink}
                      strokeWidth={1.6}
                    />
                    <rect x={lx} y={ey - 4} width={rx - lx} height={4.5} fill={ink} />
                  </g>
                );
              }

              // Pitched Hip / Gable Roof with Trusses (in Section) or Colorbond Hatch + Fascia + Downpipes (in Elevation)
              const ridgeHalf = (rx - lx) * 0.24;
              return (
                <g>
                  <polygon
                    points={`${lx},${ey} ${rx},${ey} ${midX + ridgeHalf},${ry} ${midX - ridgeHalf},${ry}`}
                    fill={sheet === 'section-aa' ? 'transparent' : 'url(#el-roof)'}
                    stroke={ink}
                    strokeWidth={1.6}
                  />
                  {/* Roof Ridge Capping */}
                  <line x1={midX - ridgeHalf} y1={ry} x2={midX + ridgeHalf} y2={ry} stroke={ink} strokeWidth={2.2} />
                  {/* Fascia & Quad Gutter */}
                  <rect x={lx - 1} y={ey - 4.5} width={rx - lx + 2} height={4.5} fill={ink} />
                  {/* Rainwater Downpipes on Elevation */}
                  {sheet !== 'section-aa' && (
                    <>
                      <line x1={toX(rMin) + 3} y1={ey} x2={toX(rMin) + 3} y2={groundY} stroke={ink} strokeWidth={1.3} />
                      <line x1={toX(rMax) - 3} y1={ey} x2={toX(rMax) - 3} y2={groundY} stroke={ink} strokeWidth={1.3} />
                    </>
                  )}
                  {/* Structural Timber Roof Truss Webbing inside Cross-Section A-A'! */}
                  {sheet === 'section-aa' && (
                    <g stroke={muted} strokeWidth={0.9}>
                      <line x1={lx + 10} y1={ey - 4} x2={rx - 10} y2={ey - 4} />
                      <line x1={midX} y1={ry} x2={midX} y2={ey - 4} />
                      <line x1={midX} y1={ey - 4} x2={midX - (rx - lx) * 0.22} y2={(ry + ey) / 2} />
                      <line x1={midX} y1={ey - 4} x2={midX + (rx - lx) * 0.22} y2={(ry + ey) / 2} />
                      <line x1={midX - (rx - lx) * 0.22} y1={(ry + ey) / 2} x2={midX - (rx - lx) * 0.34} y2={ey - 4} />
                      <line x1={midX + (rx - lx) * 0.22} y1={(ry + ey) / 2} x2={midX + (rx - lx) * 0.34} y2={ey - 4} />
                    </g>
                  )}
                </g>
              );
            })()}

          {/* Section A-A' Structural Cut Walls (Brick Cavity, Studs & Crimson FRL 60/60/60 Party Walls) */}
          {sheet === 'section-aa' &&
            cutWalls.map((w) => {
              const cx = (w.x1 + w.x2) / 2;
              const baseE = w.level === 1 ? fflGround : fflUpper;
              const hM = w.heightMm / 1000;
              const thickPx = Math.max(4.5, (w.thicknessMm / 1000) * scaleX);
              const isParty = w.wallType === 'party-fire-frl60';
              return (
                <g key={w.id}>
                  <rect
                    x={toX(cx) - thickPx / 2}
                    y={toY(baseE + hM + (isParty ? 0.5 : 0))}
                    width={thickPx}
                    height={(hM + (isParty ? 0.5 : 0)) * scaleY}
                    fill={isParty ? '#b91c1c' : fillCut}
                  />
                  {isParty && (
                    <text
                      x={toX(cx) + thickPx / 2 + 5}
                      y={toY(baseE + hM / 2) + 2}
                      textAnchor="start"
                      fill="#b91c1c"
                      fontSize={7.5}
                      fontFamily="monospace"
                      fontWeight={700}
                    >
                      FRL 60/60/60
                    </text>
                  )}
                </g>
              );
            })}

          {/* Projected Architectural Openings with Cast Reveal Shadows, Mullions, Door Handles & Canopy */}
          {sheet !== 'section-aa' &&
            facadeOpenings.map(({ op, posM }) => {
              const baseE = op.level === 1 ? fflGround : fflUpper;
              const sillE = baseE + op.sillMm / 1000;
              const topE = sillE + op.heightMm / 1000;
              const owPx = (op.widthMm / 1000) * scaleX;
              const ohPx = (topE - sillE) * scaleY;
              const ox = toX(posM) - owPx / 2;
              const oy = toY(topE);
              const isGarage = op.kind === 'garage-door';
              const isDoor = op.sillMm === 0 && !isGarage && op.kind !== 'alfresco-stacker';

              return (
                <g key={op.id}>
                  {/* Cast Reveal Shadow */}
                  <rect x={ox + 2} y={oy + 2} width={owPx} height={ohPx} fill={shadowFill} />
                  {/* Main Opening Frame */}
                  <rect
                    x={ox}
                    y={oy}
                    width={owPx}
                    height={ohPx}
                    fill={
                      isGarage
                        ? fillRoof
                        : isDoor
                          ? isPaper
                            ? '#9a643d'
                            : '#7a4a2a'
                          : 'url(#el-glass)'
                    }
                    stroke={ink}
                    strokeWidth={1.3}
                  />
                  {/* Sectional Garage Panel Ribs */}
                  {isGarage &&
                    [0.25, 0.5, 0.75].map((r) => (
                      <line
                        key={r}
                        x1={ox}
                        y1={oy + ohPx * r}
                        x2={ox + owPx}
                        y2={oy + ohPx * r}
                        stroke={muted}
                        strokeWidth={0.7}
                      />
                    ))}
                  {/* Entry Door Canopy & Vertical Pull Handle */}
                  {isDoor && (
                    <>
                      <line x1={ox + owPx * 0.78} y1={oy + ohPx * 0.42} x2={ox + owPx * 0.78} y2={oy + ohPx * 0.62} stroke={ink} strokeWidth={1.4} />
                      {op.kind === 'entry-door' && (
                        <>
                          <rect x={ox - 10} y={oy - 7} width={owPx + 20} height={4.5} fill={ink} />
                          <rect x={ox - 10} y={oy - 2.5} width={owPx + 20} height={5} fill={shadowFill} />
                        </>
                      )}
                    </>
                  )}
                  {/* Architectural Window Mullions & Opening Swing Dashed V */}
                  {!isGarage && !isDoor && (
                    <>
                      <line x1={ox + owPx / 2} y1={oy} x2={ox + owPx / 2} y2={oy + ohPx} stroke={ink} strokeWidth={1.0} />
                      <polyline
                        points={`${ox},${oy} ${ox + owPx / 2},${oy + ohPx / 2} ${ox},${oy + ohPx}`}
                        fill="none"
                        stroke={muted}
                        strokeWidth={0.55}
                        strokeDasharray="2 2"
                      />
                    </>
                  )}
                  <text
                    x={toX(posM)}
                    y={oy - (op.kind === 'entry-door' ? 10 : 4)}
                    textAnchor="middle"
                    fill={muted}
                    fontSize={7.8}
                    fontFamily="monospace"
                    fontWeight={600}
                  >
                    {op.tag}
                  </text>
                </g>
              );
            })}

          {/* Anti-Collision Right-Hand Architectural RL Datum Chain with Leader Elbows */}
          {resolvedDatums.map((d) => {
            const xEdge = toX(spanAxisM) + 6;
            const xElbow = vbW - 104;
            const xRight = vbW - 20;
            return (
              <g key={d.label}>
                <polyline
                  points={`${xEdge},${d.rawY} ${xElbow},${d.rawY} ${xElbow + 8},${d.labelY} ${xRight},${d.labelY}`}
                  fill="none"
                  stroke={d.highlight ? accent : muted}
                  strokeWidth={0.75}
                  strokeDasharray={d.highlight ? '4 2' : '2 2'}
                />
                {/* Crisp Architectural RL Triangle Target */}
                <polygon
                  points={`${xElbow - 3},${d.rawY - 3} ${xElbow + 3},${d.rawY - 3} ${xElbow},${d.rawY}`}
                  fill={d.highlight ? accent : ink}
                />
                <text
                  x={xRight}
                  y={d.labelY - 2.5}
                  textAnchor="end"
                  fill={d.highlight ? accent : ink}
                  fontSize={8.2}
                  fontFamily="monospace"
                  fontWeight={d.highlight ? 700 : 500}
                >
                  {d.label}
                </text>
              </g>
            );
          })}

          {/* Authentic Australian A3 Architectural Title Block */}
          <g transform={`translate(14, ${vbH - 74})`}>
            <rect x={0} y={0} width={vbW - 28} height={60} fill={isPaper ? '#faf9f5' : '#1b1d21'} stroke={ink} strokeWidth={1.1} />
            <line x1={275} y1={0} x2={275} y2={60} stroke={ink} strokeWidth={0.8} />
            <line x1={520} y1={0} x2={520} y2={60} stroke={ink} strokeWidth={0.8} />
            <line x1={700} y1={0} x2={700} y2={60} stroke={ink} strokeWidth={0.8} />

            {/* Column 1: Studio & Project */}
            <text x={10} y={16} fill={accent} fontSize={8.5} fontFamily="monospace" fontWeight={700}>
              HOMELAB. DA · ARCHITECTURAL DOCUMENTATION
            </text>
            <text x={10} y={33} fill={ink} fontSize={11} fontWeight={700}>
              {projectName.slice(0, 34)}
            </text>
            <text x={10} y={49} fill={muted} fontSize={8.5} fontFamily="monospace">
              {estate ? `${estate.estateName} · ${lot.lga}, ${lot.state}` : `${lot.lga}, ${lot.state}`} · {lot.widthM}m × {lot.depthM}m
            </text>

            {/* Column 2: Drawing Title */}
            <text x={285} y={16} fill={muted} fontSize={7.5} fontFamily="monospace">
              DRAWING TITLE
            </text>
            <text x={285} y={33} fill={ink} fontSize={10} fontWeight={700}>
              {sheetMeta[sheet].title}
            </text>
            <text x={285} y={49} fill={muted} fontSize={8} fontFamily="monospace">
              {report.stateCodeName.slice(0, 42)}
            </text>

            {/* Column 3: Status & Spec */}
            <text x={530} y={16} fill={muted} fontSize={7.5} fontFamily="monospace">
              ISSUE / COMPLIANCE
            </text>
            <text
              x={530}
              y={33}
              fill={report.readyForSubmission ? '#15803d' : accent}
              fontSize={9.5}
              fontFamily="monospace"
              fontWeight={700}
            >
              {report.readyForSubmission ? 'DUAL-GATE DAP PASS' : 'PRE-DAP REVIEW'}
            </text>
            <text x={530} y={49} fill={muted} fontSize={8} fontFamily="monospace">
              SCALE 1:100 @ A3 · REV B
            </text>

            {/* Column 4: Sheet Number */}
            <text x={766} y={17} textAnchor="middle" fill={muted} fontSize={7.5} fontFamily="monospace">
              SHEET NO.
            </text>
            <text x={766} y={44} textAnchor="middle" fill={ink} fontSize={20} fontFamily="monospace" fontWeight={800}>
              {sheetMeta[sheet].code}
            </text>
          </g>
        </svg>
      </div>
    </div>
  );
}
