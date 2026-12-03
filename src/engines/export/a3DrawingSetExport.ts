import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { getMga2020FromLng } from '../../bridge/types';
import { openingWorldCoords } from '../cad/geometryQueries';
import { getResCodeB17ProfilePoints } from '../cad/spatialBimEngine';
import type { ArchitecturalScene, SceneMetricsSummary } from '../../types/architecture';
import type {
  ComplianceReport,
  EstateGuidelineProfile,
  LotGeometry,
} from '../../types/homeDesign';
import { PRE_CERTIFICATION_DISCLAIMER } from './exportEngine';

function safeSlug(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'homelab-a3-set'
  );
}

function drawA3FrameAndTitleBlock(
  doc: jsPDF,
  sheetNo: string,
  sheetTitle: string,
  projectName: string,
  lot: LotGeometry,
  estate: EstateGuidelineProfile,
  report: ComplianceReport,
): void {
  const W = 420;
  const H = 297;
  const mga = getMga2020FromLng(lot.lng) ?? { mgaZone: 55, mgaEpsg: 'EPSG:7855' };

  // Outer A3 Architectural Border
  doc.setDrawColor(9, 9, 11);
  doc.setLineWidth(0.6);
  doc.rect(8, 8, W - 16, H - 16, 'S');
  doc.setDrawColor(160, 160, 160);
  doc.setLineWidth(0.2);
  doc.rect(11, 11, W - 22, H - 46, 'S');

  // Bottom Australian Architectural Title Block Band
  const tbY = H - 32;
  const tbH = 24;
  doc.setFillColor(250, 250, 249);
  doc.setDrawColor(9, 9, 11);
  doc.setLineWidth(0.45);
  doc.rect(8, tbY, W - 16, tbH, 'FD');

  // Column dividers
  const c1 = 148;
  const c2 = 276;
  const c3 = 362;
  doc.line(c1, tbY, c1, tbY + tbH);
  doc.line(c2, tbY, c2, tbY + tbH);
  doc.line(c3, tbY, c3, tbY + tbH);

  // Col 1: Studio & Project
  doc.setFontSize(7.5);
  doc.setTextColor(180, 83, 9);
  doc.text('HOME.LAB · DEVELOPMENT AWARENESS. LAB', 13, tbY + 6);
  doc.setFontSize(10.5);
  doc.setTextColor(9, 9, 11);
  doc.text(projectName.slice(0, 44), 13, tbY + 13);
  doc.setFontSize(7.5);
  doc.setTextColor(72, 72, 73);
  doc.text(
    `${estate.estateName} · ${lot.lga}, ${lot.state} · ${lot.widthM.toFixed(1)} m × ${lot.depthM.toFixed(1)} m · MGA${mga.mgaZone}`,
    13,
    tbY + 19.5,
  );

  // Col 2: Sheet Title & Jurisdiction
  doc.setFontSize(7);
  doc.setTextColor(101, 101, 102);
  doc.text('DRAWING TITLE', c1 + 4, tbY + 6);
  doc.setFontSize(10);
  doc.setTextColor(9, 9, 11);
  doc.text(sheetTitle, c1 + 4, tbY + 13);
  doc.setFontSize(7.5);
  doc.setTextColor(72, 72, 73);
  doc.text(report.stateCodeName.slice(0, 56), c1 + 4, tbY + 19.5);

  // Col 3: Issue Status & Scale
  doc.setFontSize(7);
  doc.setTextColor(101, 101, 102);
  doc.text('ISSUE / DUAL-GATE COMPLIANCE', c2 + 4, tbY + 6);
  doc.setFontSize(9.5);
  if (report.readyForSubmission) {
    doc.setTextColor(21, 128, 61);
    doc.text('DUAL-GATE DAP PASS', c2 + 4, tbY + 13);
  } else {
    doc.setTextColor(180, 83, 9);
    doc.text(
      `PRE-DAP REVIEW (${report.gate1FailCount + report.gate2FailCount} ALERT)`,
      c2 + 4,
      tbY + 13,
    );
  }
  doc.setFontSize(7.5);
  doc.setTextColor(72, 72, 73);
  doc.text(`SCALE 1:100 @ A3 · REV C · ${new Date().toLocaleDateString('en-AU')}`, c2 + 4, tbY + 19.5);

  // Col 4: Sheet Number
  doc.setFontSize(7);
  doc.setTextColor(101, 101, 102);
  doc.text('SHEET NO.', c3 + 25, tbY + 6.5, { align: 'center' });
  doc.setFontSize(18);
  doc.setTextColor(9, 9, 11);
  doc.text(sheetNo, c3 + 25, tbY + 18, { align: 'center' });
}

function getLevelBbox(scene: ArchitecturalScene, level: 1 | 2, lot: LotGeometry) {
  const list = scene.walls.filter((w) => w.level === level);
  if (list.length === 0) return null;
  let minX = lot.widthM;
  let maxX = 0;
  let minY = lot.depthM;
  let maxY = 0;
  let maxH = level === 1 ? 2.74 : 2.55;
  for (const w of list) {
    minX = Math.min(minX, w.x1, w.x2);
    maxX = Math.max(maxX, w.x1, w.x2);
    minY = Math.min(minY, w.y1, w.y2);
    maxY = Math.max(maxY, w.y1, w.y2);
    maxH = Math.max(maxH, w.heightMm / 1000);
  }
  return { minX, maxX, minY, maxY, maxH };
}

function drawElevationBand(
  doc: jsPDF,
  mode: 'street' | 'rear',
  originY: number,
  bandH: number,
  lot: LotGeometry,
  scene: ArchitecturalScene,
  report: ComplianceReport,
): void {
  const gBox = getLevelBbox(scene, 1, lot);
  const uBox = getLevelBbox(scene, 2, lot);
  const fflGround = 0.24;
  const clGround = fflGround + (gBox?.maxH ?? 2.74);
  const fflUpper = clGround + 0.3;
  const clUpper = fflUpper + (uBox?.maxH ?? 2.55);
  const eaveTop = scene.storeys === 2 && uBox ? clUpper : clGround;
  const topBox = scene.storeys === 2 && uBox ? uBox : gBox;
  const topSpan = topBox ? topBox.maxX - topBox.minX : 11;
  const roofRise =
    scene.roofType === 'flat-parapet'
      ? 0.62
      : Math.max(0.85, Math.min(3.1, (topSpan / 2) * Math.tan((scene.roofPitchDeg * Math.PI) / 180)));
  const ridgeElev = eaveTop + 0.24 + roofRise;

  const drawLeft = 36;
  const drawW = 310;
  const scaleX = drawW / Math.max(10, lot.widthM);
  const scaleY = Math.min(9.2, (bandH - 22) / Math.max(9.5, report.governingMaxHeightM + 1.2));
  const groundY = originY + bandH - 12;

  const toX = (mx: number) => drawLeft + mx * scaleX;
  const toY = (el: number) => groundY - el * scaleY;

  doc.setFontSize(8.5);
  doc.setTextColor(9, 9, 11);
  doc.text(
    mode === 'street' ? '1. SOUTH / STREET ELEVATION (1:100 @ A3)' : '2. NORTH / REAR GARDEN ELEVATION (1:100 @ A3)',
    18,
    originY + 6,
  );

  // Title boundary vertical lines
  doc.setDrawColor(101, 101, 102);
  doc.setLineWidth(0.25);
  doc.line(toX(0), originY + 12, toX(0), groundY + 4);
  doc.line(toX(lot.widthM), originY + 12, toX(lot.widthM), groundY + 4);

  // ResCode B17 envelope polyline (Route F crisp zinc ink)
  const b17 = getResCodeB17ProfilePoints(report.governingSideSetbackM, report.governingMaxHeightM);
  const envPts: Array<[number, number]> = [
    ...b17.map((p): [number, number] => [toX(p.offsetM), toY(p.heightM)]),
    ...b17.toReversed().map((p): [number, number] => [toX(lot.widthM - p.offsetM), toY(p.heightM)]),
  ];
  doc.setDrawColor(63, 63, 70);
  doc.setLineWidth(0.35);
  for (let i = 0; i < envPts.length - 1; i += 1) {
    doc.line(envPts[i][0], envPts[i][1], envPts[i + 1][0], envPts[i + 1][1]);
  }

  // Statutory Max Height line (Route F Amber)
  doc.setDrawColor(180, 83, 9);
  doc.setLineWidth(0.3);
  doc.line(toX(0), toY(report.governingMaxHeightM), toX(lot.widthM), toY(report.governingMaxHeightM));

  // Natural Ground Line
  doc.setDrawColor(9, 9, 11);
  doc.setLineWidth(0.75);
  doc.line(24, groundY, drawLeft + drawW + 14, groundY);

  // Ground Mass
  if (gBox) {
    doc.setFillColor(39, 39, 42);
    doc.rect(toX(gBox.minX), toY(fflGround), (gBox.maxX - gBox.minX) * scaleX, fflGround * scaleY, 'F');
    doc.setFillColor(244, 244, 245);
    doc.setDrawColor(9, 9, 11);
    doc.setLineWidth(0.45);
    doc.rect(toX(gBox.minX), toY(clGround), (gBox.maxX - gBox.minX) * scaleX, (clGround - fflGround) * scaleY, 'FD');
  }

  // Upper Mass
  if (scene.storeys === 2 && uBox) {
    doc.setFillColor(39, 39, 42);
    doc.rect(toX(uBox.minX), toY(fflUpper), (uBox.maxX - uBox.minX) * scaleX, (fflUpper - clGround) * scaleY, 'F');
    doc.setFillColor(228, 228, 231);
    doc.setDrawColor(9, 9, 11);
    doc.rect(toX(uBox.minX), toY(clUpper), (uBox.maxX - uBox.minX) * scaleX, (clUpper - fflUpper) * scaleY, 'FD');
  }

  // Roof Profile
  if (topBox) {
    const eaveM = scene.roofType === 'flat-parapet' ? 0.1 : scene.eaveOverhangMm / 1000;
    const lx = toX(topBox.minX - eaveM);
    const rx = toX(topBox.maxX + eaveM);
    const ey = toY(eaveTop);
    const ry = toY(ridgeElev);
    doc.setFillColor(212, 212, 216);
    doc.setDrawColor(9, 9, 11);
    if (scene.roofType === 'flat-parapet') {
      doc.rect(toX(topBox.minX), ry, (topBox.maxX - topBox.minX) * scaleX, ey - ry, 'FD');
    } else if (scene.roofType === 'skillion') {
      doc.triangle(lx, ey, rx, ey, rx, ry, 'FD');
    } else {
      doc.triangle(lx, ey, rx, ey, (lx + rx) / 2, ry, 'FD');
    }
  }

  // Projected Openings
  const wallMap = new Map(scene.walls.map((w) => [w.id, w]));
  for (const op of scene.openings) {
    const w = wallMap.get(op.wallId);
    if (!w || !gBox || Math.abs(w.y2 - w.y1) > 0.25) continue;
    const { cx, cy } = openingWorldCoords(op, w);
    const match = mode === 'street' ? Math.abs(cy - gBox.maxY) < 2.2 : Math.abs(cy - gBox.minY) < 2.8;
    if (!match) continue;
    const baseE = op.level === 1 ? fflGround : fflUpper;
    const sillE = baseE + op.sillMm / 1000;
    const topE = sillE + op.heightMm / 1000;
    const ow = (op.widthMm / 1000) * scaleX;
    const oh = (topE - sillE) * scaleY;
    const ox = toX(cx) - ow / 2;
    const oy = toY(topE);
    if (op.kind === 'garage-door') doc.setFillColor(212, 212, 216);
    else if (op.sillMm === 0 && op.kind !== 'alfresco-stacker') doc.setFillColor(161, 161, 170);
    else doc.setFillColor(228, 228, 231);
    doc.setDrawColor(9, 9, 11);
    doc.setLineWidth(0.3);
    doc.rect(ox, oy, ow, oh, 'FD');
    doc.setFontSize(6.5);
    doc.setTextColor(72, 72, 73);
    const tagY = oh >= 5 ? oy + oh / 2 + 1.1 : oy - 1.3;
    doc.text(op.tag, toX(cx), tagY, { align: 'center' });
  }

  // Right-Hand RL Datum Labels (spaced cleanly)
  const datums = [
    { lbl: 'NGL 0.000', e: 0, hi: false },
    { lbl: `FFL +${fflGround.toFixed(2)}m`, e: fflGround, hi: false },
    { lbl: `G.CL +${clGround.toFixed(2)}m`, e: clGround, hi: false },
    ...(scene.storeys === 2 && uBox
      ? [
          { lbl: `U.FFL +${fflUpper.toFixed(2)}m`, e: fflUpper, hi: false },
          { lbl: `U.CL +${clUpper.toFixed(2)}m`, e: clUpper, hi: false },
        ]
      : []),
    { lbl: `RIDGE +${ridgeElev.toFixed(2)}m`, e: ridgeElev, hi: false },
    { lbl: `MAX HT ${report.governingMaxHeightM.toFixed(1)}m`, e: report.governingMaxHeightM, hi: true },
  ];

  let prevLabelY = groundY + 10;
  for (const d of datums) {
    const rawY = toY(d.e);
    const labelY = Math.min(rawY, prevLabelY - 4.4);
    prevLabelY = labelY;
    doc.setDrawColor(d.hi ? 180 : 125, d.hi ? 83 : 125, d.hi ? 9 : 125);
    doc.setLineWidth(0.2);
    doc.line(drawLeft + drawW + 4, rawY, 366, rawY);
    doc.line(366, rawY, 370, labelY);
    doc.line(370, labelY, 405, labelY);
    doc.setFontSize(6.8);
    doc.setTextColor(d.hi ? 180 : 9, d.hi ? 83 : 9, d.hi ? 9 : 11);
    doc.text(d.lbl, 405, labelY - 0.8, { align: 'right' });
  }
}

/**
 * Generates a complete 4-sheet Landscape A3 (420mm × 297mm) Australian Town Planning
 * & Pre-Certification Architectural Drawing Set PDF:
 *  - A-101: Site Plan & 1:100 Floor Plan
 *  - A-201: Street & North Orthographic Elevations + ResCode B17 Daylight Envelope
 *  - A-301: Live Structural Cross-Section A–A' + Door & Window Schedules
 *  - A-401: Dual-Gate Building Code Audit + Elemental QS Cost Summary + Disclaimer
 */
export function buildCouncilA3DrawingSetPdf(
  projectName: string,
  lot: LotGeometry,
  estate: EstateGuidelineProfile,
  scene: ArchitecturalScene,
  metrics: SceneMetricsSummary,
  report: ComplianceReport,
): jsPDF {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a3' });

  // =========================================================================
  // SHEET A-101: SITE PLAN & 1:100 ARCHITECTURAL FLOOR PLAN
  // =========================================================================
  drawA3FrameAndTitleBlock(
    doc,
    'A-101',
    'SITE PLAN & GROUND FLOOR PLAN (1:100)',
    projectName,
    lot,
    estate,
    report,
  );

  const planBoxX = 18;
  const planBoxY = 18;
  const planBoxW = 246;
  const planBoxH = 236;
  const pScale = Math.min(
    (planBoxW - 36) / Math.max(8, lot.widthM),
    (planBoxH - 34) / Math.max(14, lot.depthM),
  );
  const lotW = lot.widthM * pScale;
  const lotH = lot.depthM * pScale;
  const ox = planBoxX + (planBoxW - lotW) / 2;
  const oy = planBoxY + (planBoxH - lotH) / 2;

  const px = (mx: number) => ox + mx * pScale;
  const py = (my: number) => oy + my * pScale;

  // Lot boundary
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(9, 9, 11);
  doc.setLineWidth(0.55);
  doc.rect(ox, oy, lotW, lotH, 'FD');

  // Rear Easement
  if (lot.rearEasementM > 0) {
    doc.setFillColor(254, 243, 199);
    doc.setDrawColor(180, 83, 9);
    doc.setLineWidth(0.25);
    doc.rect(ox, oy, lotW, lot.rearEasementM * pScale, 'FD');
    doc.setFontSize(6.5);
    doc.setTextColor(180, 83, 9);
    doc.text(`REAR EASEMENT (${lot.rearEasementM.toFixed(1)} m)`, ox + lotW / 2, oy + (lot.rearEasementM * pScale) / 2 + 1.5, {
      align: 'center',
    });
  }

  // Governing Setback Envelope (Route F Amber)
  doc.setDrawColor(180, 83, 9);
  doc.setLineWidth(0.3);
  doc.rect(
    px(report.governingSideSetbackM),
    py(report.governingRearSetbackM),
    Math.max(4, (lot.widthM - report.governingSideSetbackM * 2) * pScale),
    Math.max(4, (lot.depthM - report.governingFrontSetbackM - report.governingRearSetbackM) * pScale),
    'S',
  );

  // Ground Spaces Tint & Labels
  const gSpaces = scene.spaces.filter((s) => s.level === 1);
  for (const sp of gSpaces) {
    if (sp.floorFinish === 'deck') doc.setFillColor(244, 244, 245);
    else if (sp.floorFinish === 'tile') doc.setFillColor(238, 238, 240);
    else if (sp.floorFinish === 'concrete') doc.setFillColor(228, 228, 231);
    else doc.setFillColor(250, 250, 249);
    doc.rect(px(sp.x), py(sp.y), sp.widthM * pScale, sp.depthM * pScale, 'F');
  }

  // Ground Poché Walls
  const gWalls = scene.walls.filter((w) => w.level === 1);
  for (const w of gWalls) {
    const isParty = w.wallType === 'party-fire-frl60';
    const isInt = w.wallType === 'internal-stud';
    if (isParty) doc.setDrawColor(185, 28, 28);
    else if (isInt) doc.setDrawColor(82, 82, 91);
    else doc.setDrawColor(9, 9, 11);
    doc.setLineWidth(isParty ? 1.0 : isInt ? 0.4 : 0.95);
    doc.line(px(w.x1), py(w.y1), px(w.x2), py(w.y2));
  }

  // Ground Openings
  const gWallMap = new Map(gWalls.map((w) => [w.id, w]));
  for (const op of scene.openings.filter((o) => o.level === 1)) {
    const w = gWallMap.get(op.wallId);
    if (!w) continue;
    const { cx, cy } = openingWorldCoords(op, w);
    doc.setFontSize(5.5);
    doc.setTextColor(72, 72, 73);
    doc.text(op.tag, px(cx), py(cy) - 1.2, { align: 'center' });
  }

  // Room Typography Stamps
  for (const sp of gSpaces) {
    if (sp.widthM * pScale < 10) continue;
    const cx = px(sp.x + sp.widthM / 2);
    const cy = py(sp.y + sp.depthM / 2);
    doc.setFontSize(6.0);
    doc.setTextColor(9, 9, 11);
    doc.text(sp.name.slice(0, 20), cx, cy, { align: 'center' });
    doc.setFontSize(5.5);
    doc.setTextColor(72, 72, 73);
    doc.text(`${(sp.widthM * sp.depthM).toFixed(0)} m²`, cx, cy + 2.8, { align: 'center' });
  }

  // Section A-A' Cut Line (Route F Amber)
  const cutPy = py(scene.sectionCut.yM);
  doc.setDrawColor(180, 83, 9);
  doc.setLineWidth(0.45);
  doc.line(ox - 10, cutPy, ox + lotW + 10, cutPy);
  doc.setFillColor(180, 83, 9);
  doc.circle(ox - 12, cutPy, 3, 'F');
  doc.circle(ox + lotW + 12, cutPy, 3, 'F');
  doc.setFontSize(7);
  doc.setTextColor(255, 255, 255);
  doc.text('A', ox - 12, cutPy + 1.1, { align: 'center' });
  doc.text("A'", ox + lotW + 12, cutPy + 1.1, { align: 'center' });

  // Metric Dimension Chains & Street Label
  doc.setDrawColor(72, 72, 73);
  doc.setLineWidth(0.25);
  doc.line(ox, oy - 7, ox + lotW, oy - 7);
  doc.setFontSize(7.5);
  doc.setTextColor(9, 9, 11);
  doc.text(
    `${Math.round(lot.widthM * 1000).toLocaleString('en-AU')} mm WIDTH (${report.lotAreaSqm} m² LOT)`,
    ox + lotW / 2,
    oy - 9,
    { align: 'center' },
  );
  doc.text(
    `STREET FRONTAGE · MIN FRONT SETBACK ${report.governingFrontSetbackM.toFixed(1)} m · NORTH TOP`,
    ox + lotW / 2,
    oy + lotH + 7,
    { align: 'center' },
  );

  // Right-Hand Project Summary & Schedule Legend on Sheet A-101
  const legX = 272;
  doc.setFontSize(9.5);
  doc.setTextColor(9, 9, 11);
  doc.text('ARCHITECTURAL SCHEDULE & SITE METRICS', legX, 22);

  autoTable(doc, {
    startY: 26,
    margin: { left: legX, right: 16 },
    head: [['Parameter', 'Measured / Spec']],
    body: [
      ['Active Estate', `${estate.estateName} (${estate.state})`],
      ['Provenance', estate.provenance],
      ['Lot Size & Type', `${lot.widthM.toFixed(1)} m × ${lot.depthM.toFixed(1)} m (${report.lotAreaSqm} m²) · ${lot.frontageType}`],
      ['Typology', `${scene.typology} · ${scene.dwellingCount} dwelling(s) · ${scene.storeys}-storey`],
      ['Ground / Upper / GFA', `${metrics.footprintSqm} m² / ${metrics.upperFloorSqm} m² / ${metrics.totalGfaSqm} m² (${metrics.australianSquares} sq)`],
      ['Site Coverage', `${report.siteCoveragePct}% (Max ${report.governingMaxCoveragePct}%)`],
      ['Setbacks (F / L / R / Rear)', `${metrics.actualFrontSetbackM} m / ${metrics.actualLeftSetbackM} m / ${metrics.actualRightSetbackM} m / ${metrics.actualRearSetbackM} m`],
      ['Glazing / Ventilation', `${metrics.habitableGlazingPct}% Light · ${metrics.ventilationOpenablePct}% Vent (NCC >=10% / 5%)`],
      ['Roof & Cladding', `${scene.roofType.toUpperCase()} ${scene.roofPitchDeg}° · ${scene.roofColour} · ${scene.facadePalette}`],
      ['Bushfire Rating', `${lot.balRating} (AS 3959:2018)`],
      ['Elemental QS Estimate', `AUD $${report.estimatedBuildCostAud.toLocaleString('en-AU')}`],
    ],
    theme: 'grid',
    styles: { fontSize: 7.4, cellPadding: 1.8 },
    headStyles: { fillColor: [9, 9, 11], textColor: [250, 250, 250] },
  });

  // =========================================================================
  // SHEET A-201: STREET & NORTH ORTHOGRAPHIC ELEVATIONS + RESCODE B17
  // =========================================================================
  doc.addPage('a3', 'landscape');
  drawA3FrameAndTitleBlock(
    doc,
    'A-201',
    'SOUTH / STREET & NORTH / REAR ELEVATIONS + RESCODE B17',
    projectName,
    lot,
    estate,
    report,
  );
  drawElevationBand(doc, 'street', 16, 114, lot, scene, report);
  drawElevationBand(doc, 'rear', 136, 114, lot, scene, report);

  // =========================================================================
  // SHEET A-301: STRUCTURAL SECTION A–A' + DOOR & WINDOW SCHEDULES
  // =========================================================================
  doc.addPage('a3', 'landscape');
  drawA3FrameAndTitleBlock(
    doc,
    'A-301',
    `STRUCTURAL SECTION A–A’ (Y=${scene.sectionCut.yM.toFixed(1)}m) & OPENING SCHEDULES`,
    projectName,
    lot,
    estate,
    report,
  );

  // Left Half: Vector Structural Section A-A'
  const secX0 = 20;
  const secW = 182;
  const secScaleX = (secW - 24) / Math.max(9, lot.widthM);
  const secScaleY = 13.5;
  const secGroundY = 218;
  const sx = (mx: number) => secX0 + 12 + mx * secScaleX;
  const sy = (el: number) => secGroundY - el * secScaleY;

  doc.setFontSize(9);
  doc.setTextColor(9, 9, 11);
  doc.text(`STRUCTURAL CROSS-SECTION A–A’ (CUT Y = ${scene.sectionCut.yM.toFixed(1)} m)`, secX0, 22);

  const gBox = getLevelBbox(scene, 1, lot);
  const uBox = getLevelBbox(scene, 2, lot);
  const fflG = 0.24;
  const clG = fflG + (gBox?.maxH ?? 2.74);
  const fflU = clG + 0.3;
  const clU = fflU + (uBox?.maxH ?? 2.55);

  // NGL + B17 Envelope
  doc.setDrawColor(9, 9, 11);
  doc.setLineWidth(0.75);
  doc.line(secX0, secGroundY, secX0 + secW, secGroundY);
  const b17Sec = getResCodeB17ProfilePoints(report.governingSideSetbackM, report.governingMaxHeightM);
  const b17PtsSec: Array<[number, number]> = [
    ...b17Sec.map((p): [number, number] => [sx(p.offsetM), sy(p.heightM)]),
    ...b17Sec.toReversed().map((p): [number, number] => [sx(lot.widthM - p.offsetM), sy(p.heightM)]),
  ];
  doc.setDrawColor(63, 63, 70);
  doc.setLineWidth(0.35);
  for (let i = 0; i < b17PtsSec.length - 1; i += 1) {
    doc.line(b17PtsSec[i][0], b17PtsSec[i][1], b17PtsSec[i + 1][0], b17PtsSec[i + 1][1]);
  }

  // Waffle Raft Slab + Upper Floor Joist Zone
  if (gBox) {
    doc.setFillColor(9, 9, 11);
    doc.rect(sx(gBox.minX), sy(fflG), (gBox.maxX - gBox.minX) * secScaleX, fflG * secScaleY + 2, 'F');
    doc.setDrawColor(9, 9, 11);
    doc.setLineWidth(0.45);
    doc.rect(sx(gBox.minX), sy(clG), (gBox.maxX - gBox.minX) * secScaleX, (clG - fflG) * secScaleY, 'S');
  }
  if (scene.storeys === 2 && uBox) {
    doc.setFillColor(9, 9, 11);
    doc.rect(sx(uBox.minX), sy(fflU), (uBox.maxX - uBox.minX) * secScaleX, (fflU - clG) * secScaleY, 'F');
    doc.setDrawColor(9, 9, 11);
    doc.rect(sx(uBox.minX), sy(clU), (uBox.maxX - uBox.minX) * secScaleX, (clU - fflU) * secScaleY, 'S');
  }

  // Cut Walls at Section Line (highlighting FRL 60/60/60 party walls)
  const cutY = scene.sectionCut.yM;
  for (const w of scene.walls) {
    const wyMin = Math.min(w.y1, w.y2) - 0.15;
    const wyMax = Math.max(w.y1, w.y2) + 0.15;
    if (cutY < wyMin || cutY > wyMax || Math.abs(w.y2 - w.y1) <= 0.2) continue;
    const cx = (w.x1 + w.x2) / 2;
    const baseE = w.level === 1 ? fflG : fflU;
    const hM = w.heightMm / 1000;
    const isParty = w.wallType === 'party-fire-frl60';
    if (isParty) doc.setFillColor(185, 28, 28);
    else doc.setFillColor(39, 39, 42);
    const thickMm = Math.max(1.8, (w.thicknessMm / 1000) * secScaleX);
    doc.rect(sx(cx) - thickMm / 2, sy(baseE + hM + (isParty ? 0.4 : 0)), thickMm, (hM + (isParty ? 0.4 : 0)) * secScaleY, 'F');
    if (isParty) {
      doc.setFontSize(6.2);
      doc.setTextColor(185, 28, 28);
      doc.text('FRL 60/60/60', sx(cx) + 2.5, sy(baseE + hM / 2));
    }
  }

  // Right Half: Door Schedule & Window Overlooking Schedule Tables
  const schedX = 212;
  doc.setFontSize(9);
  doc.setTextColor(9, 9, 11);
  doc.text('DOOR SCHEDULE (NCC PART H8 LIVABLE CLEARANCES >= 820 mm)', schedX, 22);

  const doors = scene.openings.filter((o) => o.sillMm === 0 && o.kind !== 'alfresco-stacker');
  const windows = scene.openings.filter((o) => o.sillMm > 0 || o.kind === 'alfresco-stacker');

  autoTable(doc, {
    startY: 25,
    margin: { left: schedX, right: 16 },
    head: [['Tag', 'Lvl', 'Type', 'Size (mm)', 'Clear Opening']],
    body: doors.slice(0, 12).map((d) => [
      d.tag,
      `L${d.level}`,
      d.kind,
      `${d.widthMm} × ${d.heightMm}`,
      `${d.clearOpeningMm} mm`,
    ]),
    theme: 'grid',
    styles: { fontSize: 7.2, cellPadding: 1.6 },
    headStyles: { fillColor: [9, 9, 11] },
  });

  const afterDoorsY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 115;
  doc.setFontSize(9);
  doc.setTextColor(9, 9, 11);
  doc.text('WINDOW & OVERLOOKING SCHEDULE (1,700 mm PRIVACY SILL CHECK)', schedX, afterDoorsY + 9);

  autoTable(doc, {
    startY: afterDoorsY + 12,
    margin: { left: schedX, right: 16 },
    head: [['Tag', 'Lvl', 'Size (mm)', 'Sill Height', 'Glazing (m²)']],
    body: windows.slice(0, 12).map((w) => [
      w.tag,
      `L${w.level}`,
      `${w.widthMm} × ${w.heightMm}`,
      w.sillMm >= 1700 ? `${w.sillMm} mm (Privacy)` : `${w.sillMm} mm`,
      `${((w.widthMm * w.heightMm) / 1_000_000).toFixed(2)} m²`,
    ]),
    theme: 'grid',
    styles: { fontSize: 7.2, cellPadding: 1.6 },
    headStyles: { fillColor: [9, 9, 11] },
  });

  // =========================================================================
  // SHEET A-401: DUAL-GATE CODE AUDIT & ELEMENTAL QS COST SUMMARY
  // =========================================================================
  doc.addPage('a3', 'landscape');
  drawA3FrameAndTitleBlock(
    doc,
    'A-401',
    'DUAL-GATE BUILDING CODE AUDIT & ELEMENTAL QS COSTING',
    projectName,
    lot,
    estate,
    report,
  );

  // Top-Left: Gate 1 Estate DAP
  doc.setFontSize(9);
  doc.setTextColor(9, 9, 11);
  doc.text(
    `GATE 1 — ${estate.estateName.toUpperCase()} DAP GUIDELINES (${report.gate1PassCount}/${report.gate1Checks.length} PASS)`,
    16,
    21,
  );
  autoTable(doc, {
    startY: 24,
    margin: { left: 16, right: 215 },
    head: [['Requirement', 'Measured', 'Required', 'Status']],
    body: report.gate1Checks.map((c) => [c.title, c.measured, c.required, c.status.toUpperCase()]),
    theme: 'striped',
    styles: { fontSize: 7, cellPadding: 1.6 },
    headStyles: { fillColor: [9, 9, 11] },
  });

  // Top-Right: Gate 2 Statutory NCC 2022 + State Code
  doc.setFontSize(9);
  doc.setTextColor(9, 9, 11);
  doc.text(
    `GATE 2 — NCC 2022 + ${lot.state} STATUTORY SITING (${report.gate2PassCount}/${report.gate2Checks.length} PASS)`,
    214,
    21,
  );
  autoTable(doc, {
    startY: 24,
    margin: { left: 214, right: 16 },
    head: [['Requirement', 'Measured', 'Required', 'Status']],
    body: report.gate2Checks.map((c) => [c.title, c.measured, c.required, c.status.toUpperCase()]),
    theme: 'striped',
    styles: { fontSize: 7, cellPadding: 1.6 },
    headStyles: { fillColor: [9, 9, 11] },
  });

  // Bottom-Left: Elemental Quantity Surveyor (QS) Costing
  const qsStartY = 148;
  doc.setFontSize(9);
  doc.setTextColor(9, 9, 11);
  doc.text(
    `ELEMENTAL QUANTITY SURVEYOR (QS) ESTIMATE — AUD $${report.estimatedBuildCostAud.toLocaleString('en-AU')}`,
    16,
    qsStartY,
  );
  autoTable(doc, {
    startY: qsStartY + 3,
    margin: { left: 16, right: 215 },
    head: [['Building Element', 'Measured Qty', 'Rate', 'Subtotal (AUD)']],
    body: metrics.qsBreakdown.map((l) => [
      l.element,
      l.quantity,
      l.rateAud,
      `$${l.subtotalAud.toLocaleString('en-AU')}`,
    ]),
    theme: 'grid',
    styles: { fontSize: 7.2, cellPadding: 1.6 },
    headStyles: { fillColor: [9, 9, 11] },
  });

  // Bottom-Right: Guideline Provenance & Legal Pre-Certification Box (square Route F frame)
  doc.setFillColor(250, 250, 249);
  doc.setDrawColor(180, 83, 9);
  doc.setLineWidth(0.35);
  doc.rect(214, qsStartY + 3, 190, 92, 'FD');
  doc.setFontSize(8.5);
  doc.setTextColor(180, 83, 9);
  doc.text('PROVENANCE & PRE-CERTIFICATION NOTICE', 220, qsStartY + 11);
  doc.setFontSize(7.6);
  doc.setTextColor(9, 9, 11);
  doc.text(
    `Estate Source: ${estate.estateName} (${estate.developer}) · ${estate.provenance}`,
    220,
    qsStartY + 19,
  );
  doc.text(`Document: ${estate.sourceDocTitle} (Verified ${estate.lastVerified})`, 220, qsStartY + 25);
  doc.text(`Statutory Code: ${report.stateCodeName}`, 220, qsStartY + 31);
  doc.setTextColor(72, 72, 73);
  const disclaimerLines = doc.splitTextToSize(PRE_CERTIFICATION_DISCLAIMER, 178);
  doc.text(disclaimerLines, 220, qsStartY + 41);

  return doc;
}

export function downloadCouncilA3DrawingSetPdf(
  projectName: string,
  lot: LotGeometry,
  estate: EstateGuidelineProfile,
  scene: ArchitecturalScene,
  metrics: SceneMetricsSummary,
  report: ComplianceReport,
): void {
  const doc = buildCouncilA3DrawingSetPdf(projectName, lot, estate, scene, metrics, report);
  doc.save(`${safeSlug(projectName)}-A3-drawing-set.pdf`);
}
