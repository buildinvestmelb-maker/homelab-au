import type {
  ArchitecturalScene,
  ElementalQsLine,
  OpeningNode,
  SceneMetricsSummary,
  WallNode,
} from '../../types/architecture';
import type { HomeDesignModel, ImportedVectorLine, LotGeometry } from '../../types/homeDesign';

export function wallLengthM(w: WallNode): number {
  return Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
}

export function openingWorldCoords(
  op: OpeningNode,
  wall: WallNode,
): { cx: number; cy: number; angleRad: number } {
  const cx = wall.x1 + (wall.x2 - wall.x1) * op.offsetRatio;
  const cy = wall.y1 + (wall.y2 - wall.y1) * op.offsetRatio;
  const angleRad = Math.atan2(wall.y2 - wall.y1, wall.x2 - wall.x1);
  return { cx, cy, angleRad };
}

/**
 * Computes live architectural, building-code, overlooking, and Elemental QS metrics
 * directly from the user's ACTUAL free-drawn wall, opening, space, and furniture graph.
 */
export function computeSceneMetrics(
  lot: LotGeometry,
  scene: ArchitecturalScene,
): SceneMetricsSummary {
  const gWalls = scene.walls.filter((w) => w.level === 1);
  const uWalls = scene.walls.filter((w) => w.level === 2);

  let minX = lot.widthM;
  let maxX = 0;
  let minY = lot.depthM;
  let maxY = 0;

  if (gWalls.length > 0) {
    for (const w of gWalls) {
      minX = Math.min(minX, w.x1, w.x2);
      maxX = Math.max(maxX, w.x1, w.x2);
      minY = Math.min(minY, w.y1, w.y2);
      maxY = Math.max(maxY, w.y1, w.y2);
    }
  } else {
    minX = 1.0;
    maxX = Math.max(2, lot.widthM - 1.0);
    minY = 5.0;
    maxY = Math.max(6, lot.depthM - 4.2);
  }

  const actualLeftSetbackM = Number(Math.max(0, minX).toFixed(2));
  const actualRightSetbackM = Number(Math.max(0, lot.widthM - maxX).toFixed(2));
  const actualRearSetbackM = Number(Math.max(0, minY).toFixed(2));
  const actualFrontSetbackM = Number(Math.max(0, lot.depthM - maxY).toFixed(2));

  const gSpaces = scene.spaces.filter((s) => s.level === 1);
  const uSpaces = scene.spaces.filter((s) => s.level === 2);

  const footprintFromBbox = gWalls.length > 0 ? Math.max(0, (maxX - minX) * (maxY - minY)) : 0;
  const footprintFromSpaces = gSpaces.reduce((acc, s) => acc + s.widthM * s.depthM, 0);
  const footprintSqm = Number(
    (footprintFromSpaces > 20 ? Math.min(footprintFromBbox || footprintFromSpaces, footprintFromSpaces * 1.12) : footprintFromBbox).toFixed(1),
  );

  let upperFloorSqm = 0;
  if (uWalls.length > 0) {
    let uMinX = lot.widthM;
    let uMaxX = 0;
    let uMinY = lot.depthM;
    let uMaxY = 0;
    for (const w of uWalls) {
      uMinX = Math.min(uMinX, w.x1, w.x2);
      uMaxX = Math.max(uMaxX, w.x1, w.x2);
      uMinY = Math.min(uMinY, w.y1, w.y2);
      uMaxY = Math.max(uMaxY, w.y1, w.y2);
    }
    const uBox = Math.max(0, (uMaxX - uMinX) * (uMaxY - uMinY));
    const uSp = uSpaces.reduce((acc, s) => acc + s.widthM * s.depthM, 0);
    upperFloorSqm = Number((uSp > 15 ? Math.min(uBox || uSp, uSp * 1.12) : uBox).toFixed(1));
  }

  const totalGfaSqm = Number((footprintSqm + upperFloorSqm).toFixed(1));
  const australianSquares = Number((totalGfaSqm / 9.2903).toFixed(1));

  let externalWallLengthM = 0;
  let internalWallLengthM = 0;
  let partyFireWallLengthM = 0;
  for (const w of scene.walls) {
    const len = wallLengthM(w);
    if (w.wallType === 'party-fire-frl60') partyFireWallLengthM += len;
    else if (w.wallType === 'internal-stud') internalWallLengthM += len;
    else externalWallLengthM += len;
  }

  // Openings analysis (NCC 2022 Light/Vent, Part H8 Door Clearances, Garage Width, Overlooking!)
  let totalGlazingSqm = 0;
  let openableVentSqm = 0;
  let garageDoorWidthM = 0;
  let minGroundEntryDoorClearMm = 920;
  let minGroundInternalDoorClearMm = 820;
  let hasEntryDoor = false;
  let hasInternalDoor = false;
  let upperOverlookingAlerts = 0;

  const wallMap = new Map(scene.walls.map((w) => [w.id, w]));

  for (const op of scene.openings) {
    const isWindowLike =
      op.kind === 'window' ||
      op.kind === 'high-sill-window' ||
      op.kind === 'full-height-window' ||
      op.kind === 'alfresco-stacker';
    if (isWindowLike) {
      const area = (op.widthMm / 1000) * (op.heightMm / 1000);
      totalGlazingSqm += area;
      openableVentSqm += area * (op.openablePct / 100);
    }
    if (op.kind === 'garage-door') {
      garageDoorWidthM += op.widthMm / 1000;
    }
    if (op.level === 1 && op.kind === 'entry-door') {
      minGroundEntryDoorClearMm = hasEntryDoor
        ? Math.min(minGroundEntryDoorClearMm, op.clearOpeningMm)
        : op.clearOpeningMm;
      hasEntryDoor = true;
    }
    if (op.level === 1 && (op.kind === 'internal-door' || op.kind === 'cavity-slider')) {
      minGroundInternalDoorClearMm = hasInternalDoor
        ? Math.min(minGroundInternalDoorClearMm, op.clearOpeningMm)
        : op.clearOpeningMm;
      hasInternalDoor = true;
    }

    // ResCode Clause 54/55 Overlooking Check: upper habitable window with sill < 1700mm facing side/rear within 9m of neighbour
    if (op.level === 2 && isWindowLike && op.sillMm < 1700) {
      const wall = wallMap.get(op.wallId);
      if (wall) {
        const { cx, cy } = openingWorldCoords(op, wall);
        const nearFrontStreet = lot.depthM - cy <= actualFrontSetbackM + 1.5;
        if (!nearFrontStreet) {
          const distSideOrRear = Math.min(cx, lot.widthM - cx, cy);
          if (distSideOrRear < 9.0) {
            upperOverlookingAlerts += 1;
          }
        }
      }
    }
  }

  // Average garage width per dwelling when multi-unit townhomes
  const effectiveGarageW =
    scene.dwellingCount > 1 && garageDoorWidthM > 0
      ? Number((garageDoorWidthM / scene.dwellingCount).toFixed(2))
      : Number((garageDoorWidthM || 4.8).toFixed(2));

  const habitableArea = Math.max(25, totalGfaSqm - effectiveGarageW * 6.0 * scene.dwellingCount);
  const habitableGlazingPct = Number(((totalGlazingSqm / habitableArea) * 100).toFixed(1));
  const ventilationOpenablePct = Number(((openableVentSqm / habitableArea) * 100).toFixed(1));

  const corridorSpaces = scene.spaces.filter((s) => s.level === 1 && s.category === 'corridor');
  const corridorMinWidthMm =
    corridorSpaces.length > 0
      ? Math.round(Math.min(...corridorSpaces.map((c) => Math.min(c.widthM, c.depthM))) * 1000)
      : 1050;

  const hasHoblessShower = scene.furniture.some((f) => f.kind === 'shower-hobless');
  const hasNccGroundWc = scene.furniture.some((f) => f.level === 1 && f.kind === 'wc-ncc');
  const hasStair = scene.furniture.some((f) => f.kind === 'stair');

  const allWallHeights = scene.walls.map((w) => w.heightMm);
  const minHabitableCeilingMm = allWallHeights.length > 0 ? Math.min(...allWallHeights) : 2700;

  // Elemental Quantity Surveyor (QS) Australian Construction Costing
  const balMultiplier =
    lot.balRating === 'BAL-LOW'
      ? 0
      : lot.balRating === 'BAL-12.5'
        ? 11000
        : lot.balRating === 'BAL-19'
          ? 18500
          : lot.balRating === 'BAL-29'
            ? 32000
            : lot.balRating === 'BAL-40'
              ? 54000
              : 82000;

  const slabCost = Math.round(footprintSqm * 285);
  const extWallCost = Math.round(externalWallLengthM * 2.7 * 440);
  const intWallCost = Math.round(internalWallLengthM * 2.7 * 175 + partyFireWallLengthM * 2.7 * 490);
  const roofCost = Math.round(Math.max(footprintSqm, upperFloorSqm) * 1.15 * 245);
  const glazingCost = Math.round(totalGlazingSqm * 980);
  const fitoutWetCost = Math.round(totalGfaSqm * 720 + scene.dwellingCount * 42000);
  const preliminariesCost = Math.round((slabCost + extWallCost + intWallCost + roofCost + glazingCost + fitoutWetCost) * 0.14);

  const qsBreakdown: ElementalQsLine[] = [
    { element: 'Waffle Raft Slab & Footings', quantity: `${footprintSqm.toFixed(0)} m²`, rateAud: '$285 / m²', subtotalAud: slabCost },
    { element: 'External Framed Walls & Cladding', quantity: `${externalWallLengthM.toFixed(1)} lm`, rateAud: '$440 / m²', subtotalAud: extWallCost },
    { element: 'Internal Partitions & FRL Party Walls', quantity: `${(internalWallLengthM + partyFireWallLengthM).toFixed(1)} lm`, rateAud: '$175–$490 / m²', subtotalAud: intWallCost },
    { element: 'Roof Trusses, Colorbond & Eaves', quantity: `${(Math.max(footprintSqm, upperFloorSqm) * 1.15).toFixed(0)} m²`, rateAud: '$245 / m²', subtotalAud: roofCost },
    { element: 'Double-Glazed Windows & Stackers', quantity: `${totalGlazingSqm.toFixed(1)} m²`, rateAud: '$980 / m²', subtotalAud: glazingCost },
    { element: 'Kitchen Joinery, Wet Areas & Services', quantity: `${scene.dwellingCount} dwelling(s)`, rateAud: 'Commercial Turnkey', subtotalAud: fitoutWetCost },
    ...(balMultiplier > 0
      ? [{ element: `AS 3959 Bushfire Upgrade (${lot.balRating})`, quantity: 'Allowance', rateAud: lot.balRating, subtotalAud: balMultiplier }]
      : []),
    { element: 'Builder Preliminaries, Margin & Insurance', quantity: '14%', rateAud: 'HIA / MBA Avg', subtotalAud: preliminariesCost },
  ];

  const totalQsCostAud = qsBreakdown.reduce((sum, l) => sum + l.subtotalAud, 0);

  return {
    actualFrontSetbackM,
    actualRearSetbackM,
    actualLeftSetbackM,
    actualRightSetbackM,
    footprintSqm,
    upperFloorSqm,
    totalGfaSqm,
    australianSquares,
    externalWallLengthM: Number(externalWallLengthM.toFixed(1)),
    internalWallLengthM: Number(internalWallLengthM.toFixed(1)),
    partyFireWallLengthM: Number(partyFireWallLengthM.toFixed(1)),
    totalGlazingSqm: Number(totalGlazingSqm.toFixed(1)),
    openableVentSqm: Number(openableVentSqm.toFixed(1)),
    habitableGlazingPct,
    ventilationOpenablePct,
    garageDoorWidthM: effectiveGarageW,
    minGroundEntryDoorClearMm,
    minGroundInternalDoorClearMm,
    corridorMinWidthMm,
    hasHoblessShower,
    hasNccGroundWc,
    hasStair,
    upperOverlookingAlerts,
    minHabitableCeilingMm,
    qsBreakdown,
    totalQsCostAud,
  };
}

/**
 * Syncs live free-design BIM scene metrics into the Dual-Gate compliance model so
 * every drawn wall, cut door, cut window, and townhome party wall drives compliance live!
 */
export function syncSceneToComplianceModel(
  baseDesign: HomeDesignModel,
  lot: LotGeometry,
  scene: ArchitecturalScene,
): HomeDesignModel {
  const m = computeSceneMetrics(lot, scene);
  const bedCount = scene.spaces.filter((s) => s.category === 'master' || s.category === 'bedroom').length;
  const bathCount = scene.spaces.filter((s) => s.category === 'bathroom').length;

  return {
    ...baseDesign,
    storeys: scene.storeys,
    bedrooms: Math.max(1, bedCount || baseDesign.bedrooms),
    bathrooms: Math.max(1, bathCount || baseDesign.bathrooms),
    ceilingHeightGroundMm: m.minHabitableCeilingMm,
    roofType: scene.roofType,
    roofPitchDeg: scene.roofPitchDeg,
    roofColour: scene.roofColour,
    facadePalette: scene.facadePalette,
    frontSetbackM: m.actualFrontSetbackM,
    sideLeftSetbackM: m.actualLeftSetbackM,
    sideRightSetbackM: m.actualRightSetbackM,
    rearSetbackM: m.actualRearSetbackM,
    garageWidthM: Math.max(2.8, m.garageDoorWidthM + 0.5),
    drivewayWidthM: scene.drivewayWidthM,
    cornerArticulationEnabled: scene.cornerArticulationEnabled,
    entryCorridorWidthMm: m.corridorMinWidthMm,
    entryDoorClearWidthMm: m.minGroundEntryDoorClearMm,
    internalDoorClearWidthMm: m.minGroundInternalDoorClearMm,
    hoblessShower: m.hasHoblessShower,
    stepFreeEntry: true,
    reinforcedBathWalls: true,
    groundWcClearanceMm: m.hasNccGroundWc ? 1250 : 950,
    habitableGlazingPct: Math.max(0, m.habitableGlazingPct),
    ventilationOpenablePct: Math.max(0, m.ventilationOpenablePct),
    rooms: scene.spaces.map((s) => ({
      id: s.id,
      name: s.name,
      category: s.category === 'courtyard' ? 'alfresco' : s.category,
      level: s.level,
      xM: Number(Math.max(0, s.x - m.actualLeftSetbackM).toFixed(2)),
      yM: Number(Math.max(0, s.y - m.actualRearSetbackM).toFixed(2)),
      widthM: s.widthM,
      depthM: s.depthM,
      ceilingMm: s.ceilingMm,
    })),
  };
}

/**
 * Converts imported AutoCAD DXF vector line segments directly into editable parametric WallNodes!
 */
export function convertDxfVectorsToWalls(
  vectors: ImportedVectorLine[],
  level: 1 | 2 = 1,
): WallNode[] {
  return vectors
    .filter((v) => Math.hypot(v.x2 - v.x1, v.y2 - v.y1) >= 0.35)
    .slice(0, 120)
    .map((v, idx) => {
      const upper = v.layer.toUpperCase();
      const isInternal = upper.includes('INT') || upper.includes('PART');
      const isParty = upper.includes('PARTY') || upper.includes('FIRE');
      return {
        id: `dxf-w-${Date.now()}-${idx}`,
        level,
        x1: Number(v.x1.toFixed(2)),
        y1: Number(v.y1.toFixed(2)),
        x2: Number(v.x2.toFixed(2)),
        y2: Number(v.y2.toFixed(2)),
        thicknessMm: isParty ? 190 : isInternal ? 110 : 240,
        heightMm: 2700,
        wallType: isParty
          ? 'party-fire-frl60'
          : isInternal
            ? 'internal-stud'
            : 'external-brick',
      };
    });
}
