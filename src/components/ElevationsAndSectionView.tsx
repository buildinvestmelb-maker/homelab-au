import { useState } from 'react';
import { openingWorldCoords } from '../engines/cad/geometryQueries';
import type { ArchitecturalScene, StudioTheme } from '../types/architecture';
import type { ComplianceReport, LotGeometry } from '../types/homeDesign';

interface ElevationsAndSectionViewProps {
  lot: LotGeometry;
  scene: ArchitecturalScene;
  report: ComplianceReport;
  theme: StudioTheme;
}

type DrawingSheet = 'street-elevation' | 'rear-elevation' | 'section-aa';

export function ElevationsAndSectionView({
  lot,
  scene,
  report,
  theme,
}: ElevationsAndSectionViewProps) {
  const [sheet, setSheet] = useState<DrawingSheet>('street-elevation');
  const isPaper = theme === 'paper';
  const ink = isPaper ? '#18181b' : '#f4f3ef';
  const muted = isPaper ? '#57534e' : '#a8a6a1';
  const accent = isPaper ? '#c2512d' : '#d96b43';
  const fillWall = isPaper ? '#f4f2ec' : '#24272c';
  const fillRoof = isPaper ? '#dcd9d0' : '#353941';
  const fillCut = isPaper ? '#27272a' : '#e4e2dc';

  const vbW = 760;
  const vbH = 380;
  const groundY = 310;
  const marginX = 95;
  const scaleX = (vbW - marginX * 2) / Math.max(8, lot.widthM);
  const scaleY = Math.min(scaleX, 24);
  const x0 = (vbW - lot.widthM * scaleX) / 2;

  const toX = (mx: number) => x0 + mx * scaleX;
  const toY = (mElev: number) => groundY - mElev * scaleY;

  const gWalls = scene.walls.filter((w) => w.level === 1);
  const uWalls = scene.walls.filter((w) => w.level === 2);

  const bboxFor = (list: typeof gWalls) => {
    if (list.length === 0) return null;
    let minX = lot.widthM;
    let maxX = 0;
    let minY = lot.depthM;
    let maxY = 0;
    let maxH = 2.7;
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
  const clGround = fflGround + (gBox?.maxH ?? 2.7);
  const fflUpper = clGround + 0.30;
  const clUpper = fflUpper + (uBox?.maxH ?? 2.55);
  const eaveTop = scene.storeys === 2 && uBox ? clUpper : clGround;
  const topSpanW = scene.storeys === 2 && uBox ? uBox.maxX - uBox.minX : (gBox ? gBox.maxX - gBox.minX : 10);
  const roofRise =
    scene.roofType === 'flat-parapet'
      ? 0.55
      : Math.max(0.75, Math.min(3.2, (topSpanW / 2) * Math.tan((scene.roofPitchDeg * Math.PI) / 180)));
  const ridgeElev = eaveTop + 0.22 + roofRise;

  // Gather openings visible on the selected facade
  const wallMap = new Map(scene.walls.map((w) => [w.id, w]));
  const facadeOpenings = scene.openings
    .map((op) => {
      const w = wallMap.get(op.wallId);
      if (!w) return null;
      const isHoriz = Math.abs(w.y2 - w.y1) < 0.25;
      if (!isHoriz) return null;
      const { cx, cy } = openingWorldCoords(op, w);
      const isStreetFace = gBox ? Math.abs(cy - gBox.maxY) < 2.2 : false;
      const isRearFace = gBox ? Math.abs(cy - gBox.minY) < 2.2 : false;
      if (sheet === 'street-elevation' && !isStreetFace) return null;
      if (sheet === 'rear-elevation' && !isRearFace) return null;
      return { op, cx };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  // Live Cross-Section A-A' wall intersections at scene.sectionCut.yM
  const cutY = scene.sectionCut.yM;
  const cutWalls = scene.walls.filter((w) => {
    const minY = Math.min(w.y1, w.y2) - 0.15;
    const maxY = Math.max(w.y1, w.y2) + 0.15;
    return cutY >= minY && cutY <= maxY && Math.abs(w.y2 - w.y1) > 0.2;
  });

  const datums: Array<{ label: string; elev: number; highlight?: boolean }> = [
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
  ];

  return (
    <div className="rounded-xl border border-[var(--studio-border)] bg-[var(--studio-surface)] overflow-hidden flex flex-col">
      {/* Drawing Sheet Selector */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-[var(--studio-border)] text-xs">
        <div className="flex items-center gap-1.5">
          {(
            [
              ['street-elevation', 'A-201 · Street Elevation'],
              ['rear-elevation', 'A-202 · North / Rear Elevation'],
              ['section-aa', `A-301 · Live Section A–A’ (Y=${cutY.toFixed(1)}m)`],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setSheet(k)}
              className={`px-3 py-1.5 rounded-lg font-mono text-[11px] font-medium cursor-pointer ${
                sheet === k
                  ? 'bg-[var(--studio-accent)] text-[var(--studio-accent-ink)]'
                  : 'text-[var(--studio-ink-muted)] hover:bg-[var(--studio-surface-2)] hover:text-[var(--studio-ink)]'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
        <span className="font-mono text-[11px] text-[var(--studio-ink-muted)]">
          Scale 1:100 · {scene.roofType.toUpperCase()} {scene.roofPitchDeg}° · Eaves {scene.eaveOverhangMm}mm
        </span>
      </div>

      {/* Orthographic Drawing Sheet */}
      <div className="p-4 drafting-paper-grid overflow-x-auto">
        <svg
          viewBox={`0 0 ${vbW} ${vbH}`}
          className="w-full min-w-[580px] max-h-[400px]"
          role="img"
          aria-label={`Architectural orthographic ${sheet}`}
        >
          {/* Lot Boundary Vertical Title Lines */}
          <line x1={toX(0)} y1={34} x2={toX(0)} y2={groundY + 18} stroke={muted} strokeWidth={0.9} strokeDasharray="6 3" />
          <line x1={toX(lot.widthM)} y1={34} x2={toX(lot.widthM)} y2={groundY + 18} stroke={muted} strokeWidth={0.9} strokeDasharray="6 3" />
          <text x={toX(0)} y={26} textAnchor="middle" fill={muted} fontSize={8.5} fontFamily="monospace">
            LEFT TITLE
          </text>
          <text x={toX(lot.widthM)} y={26} textAnchor="middle" fill={muted} fontSize={8.5} fontFamily="monospace">
            RIGHT TITLE
          </text>

          {/* Natural Ground Line (NGL) */}
          <line x1={28} y1={groundY} x2={vbW - 28} y2={groundY} stroke={ink} strokeWidth={2.0} />

          {/* Statutory Max Building Height Envelope Line */}
          <line
            x1={toX(0)}
            y1={toY(report.governingMaxHeightM)}
            x2={toX(lot.widthM)}
            y2={toY(report.governingMaxHeightM)}
            stroke={ridgeElev > report.governingMaxHeightM ? 'var(--studio-err)' : accent}
            strokeWidth={1.2}
            strokeDasharray="6 4"
          />

          {/* Ground Floor Mass */}
          {gBox && (
            <g>
              {/* Concrete Slab */}
              <rect
                x={toX(gBox.minX)}
                y={toY(fflGround)}
                width={(gBox.maxX - gBox.minX) * scaleX}
                height={fflGround * scaleY}
                fill={fillCut}
              />
              {/* Wall Elevation or Section Cavity */}
              <rect
                x={toX(gBox.minX)}
                y={toY(clGround)}
                width={(gBox.maxX - gBox.minX) * scaleX}
                height={(clGround - fflGround) * scaleY}
                fill={sheet === 'section-aa' ? 'transparent' : fillWall}
                stroke={ink}
                strokeWidth={1.6}
              />
            </g>
          )}

          {/* Upper Floor Mass */}
          {scene.storeys === 2 && uBox && (
            <g>
              <rect
                x={toX(uBox.minX)}
                y={toY(fflUpper)}
                width={(uBox.maxX - uBox.minX) * scaleX}
                height={(fflUpper - clGround) * scaleY}
                fill={fillCut}
              />
              <rect
                x={toX(uBox.minX)}
                y={toY(clUpper)}
                width={(uBox.maxX - uBox.minX) * scaleX}
                height={(clUpper - fflUpper) * scaleY}
                fill={sheet === 'section-aa' ? 'transparent' : fillWall}
                stroke={ink}
                strokeWidth={1.6}
              />
            </g>
          )}

          {/* Roof Form Profile (Hip / Gable / Skillion / Parapet) */}
          {(uBox || gBox) && (() => {
            const top = (scene.storeys === 2 && uBox) ? uBox : gBox!;
            const eaveM = scene.eaveOverhangMm / 1000;
            const lx = toX(top.minX - eaveM);
            const rx = toX(top.maxX + eaveM);
            const ey = toY(eaveTop);
            const ry = toY(ridgeElev);
            const midX = (lx + rx) / 2;

            if (scene.roofType === 'flat-parapet') {
              return (
                <rect
                  x={toX(top.minX)}
                  y={ry}
                  width={(top.maxX - top.minX) * scaleX}
                  height={ey - ry}
                  fill={fillRoof}
                  stroke={ink}
                  strokeWidth={1.6}
                />
              );
            }
            if (scene.roofType === 'skillion') {
              return (
                <polygon
                  points={`${lx},${ey} ${rx},${ey} ${rx},${ry} ${lx},${ey - 4}`}
                  fill={fillRoof}
                  stroke={ink}
                  strokeWidth={1.6}
                />
              );
            }
            return (
              <polygon
                points={`${lx},${ey} ${rx},${ey} ${midX},${ry}`}
                fill={fillRoof}
                stroke={ink}
                strokeWidth={1.6}
              />
            );
          })()}

          {/* Section A-A' Cut Walls & Interior Floor Framing */}
          {sheet === 'section-aa' &&
            cutWalls.map((w) => {
              const cx = (w.x1 + w.x2) / 2;
              const baseE = w.level === 1 ? fflGround : fflUpper;
              const hM = w.heightMm / 1000;
              const thickPx = Math.max(4, (w.thicknessMm / 1000) * scaleX);
              const isParty = w.wallType === 'party-fire-frl60';
              return (
                <g key={w.id}>
                  <rect
                    x={toX(cx) - thickPx / 2}
                    y={toY(baseE + hM)}
                    width={thickPx}
                    height={hM * scaleY}
                    fill={isParty ? '#b91c1c' : fillCut}
                  />
                  {isParty && (
                    <text
                      x={toX(cx)}
                      y={toY(baseE + hM / 2)}
                      textAnchor="middle"
                      fill="#b91c1c"
                      fontSize={7.5}
                      fontFamily="monospace"
                    >
                      FRL60
                    </text>
                  )}
                </g>
              );
            })}

          {/* Projected Facade Openings (Doors, Garage Doors, Windows) */}
          {sheet !== 'section-aa' &&
            facadeOpenings.map(({ op, cx }) => {
              const baseE = op.level === 1 ? fflGround : fflUpper;
              const sillE = baseE + op.sillMm / 1000;
              const topE = sillE + op.heightMm / 1000;
              const owPx = (op.widthMm / 1000) * scaleX;
              const isGarage = op.kind === 'garage-door';
              const isDoor = op.sillMm === 0 && !isGarage && op.kind !== 'alfresco-stacker';
              return (
                <g key={op.id}>
                  <rect
                    x={toX(cx) - owPx / 2}
                    y={toY(topE)}
                    width={owPx}
                    height={(topE - sillE) * scaleY}
                    fill={isGarage ? fillRoof : isDoor ? (isPaper ? '#9c6842' : '#7d4c2c') : isPaper ? '#dbeafe' : '#26384d'}
                    stroke={ink}
                    strokeWidth={1.2}
                  />
                  {!isGarage && !isDoor && (
                    <line
                      x1={toX(cx)}
                      y1={toY(topE)}
                      x2={toX(cx)}
                      y2={toY(sillE)}
                      stroke={ink}
                      strokeWidth={0.9}
                    />
                  )}
                  <text
                    x={toX(cx)}
                    y={toY(topE) - 4}
                    textAnchor="middle"
                    fill={muted}
                    fontSize={8}
                    fontFamily="monospace"
                  >
                    {op.tag}
                  </text>
                </g>
              );
            })}

          {/* Right-Hand Architectural Level Datum Markers */}
          {datums.map((d) => (
            <g key={d.label}>
              <line
                x1={toX(lot.widthM) + 6}
                y1={toY(d.elev)}
                x2={vbW - 14}
                y2={toY(d.elev)}
                stroke={d.highlight ? accent : muted}
                strokeWidth={0.75}
                strokeDasharray="2 2"
              />
              <text
                x={vbW - 14}
                y={toY(d.elev) - 3}
                textAnchor="end"
                fill={d.highlight ? accent : ink}
                fontSize={8.5}
                fontFamily="monospace"
                fontWeight={d.highlight ? 700 : 500}
              >
                {d.label}
              </text>
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}
