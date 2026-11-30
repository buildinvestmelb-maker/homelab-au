import type {
  ArchitecturalScene,
  FurnitureNode,
  OpeningNode,
  SpaceTagNode,
  TypologyPresetId,
  WallNode,
} from '../../types/architecture';
import type { EstateGuidelineProfile, LotGeometry } from '../../types/homeDesign';

export interface TypologyPresetMeta {
  id: TypologyPresetId;
  title: string;
  subtitle: string;
  audienceTag: string;
  recommendedLotW: number;
  recommendedLotD: number;
  dwellingCount: number;
}

export const TYPOLOGY_PRESETS: TypologyPresetMeta[] = [
  {
    id: 'pavilion-4bed',
    title: 'Australian Pavilion 4-Bed',
    subtitle: 'Single-storey with north living, butler’s pantry, aligned wet core & alfresco',
    audienceTag: 'Custom Home · Detached',
    recommendedLotW: 14.0,
    recommendedLotD: 32.0,
    dwellingCount: 1,
  },
  {
    id: 'narrow-courtyard-2st',
    title: 'Small-Lot 2-Storey Courtyard',
    subtitle: '10.5m frontage · central light-well, stair void, upper privacy sills (SLHC)',
    audienceTag: 'Small Lot · 2 Storey',
    recommendedLotW: 10.5,
    recommendedLotD: 28.0,
    dwellingCount: 1,
  },
  {
    id: 'townhome-row-3unit',
    title: '3-Unit Townhome Row (Cl.55)',
    subtitle: '2-storey attached townhomes with FRL 60/60/60 party walls & stepped facades',
    audienceTag: 'Townhomes · Multi-Res',
    recommendedLotW: 18.0,
    recommendedLotD: 32.0,
    dwellingCount: 3,
  },
  {
    id: 'duplex-side-by-side',
    title: 'Dual-Occ Side-by-Side Duplex',
    subtitle: 'Mirrored 2-dwelling pair with shared acoustic party wall & twin garages',
    audienceTag: 'Duplex · Dual Occupancy',
    recommendedLotW: 15.0,
    recommendedLotD: 32.0,
    dwellingCount: 2,
  },
  {
    id: 'blank-site',
    title: 'Blank Architectural Site',
    subtitle: 'Empty surveyed lot with setback cage ready for 100% freehand wall drafting',
    audienceTag: 'Free Design · Studio',
    recommendedLotW: 14.0,
    recommendedLotD: 30.0,
    dwellingCount: 1,
  },
];

function r2(n: number): number {
  return Number(n.toFixed(2));
}

function addRectWalls(
  walls: WallNode[],
  prefix: string,
  level: 1 | 2,
  x: number,
  y: number,
  w: number,
  d: number,
  wallType: WallNode['wallType'],
  thicknessMm: number,
  heightMm: number,
): { north: string; south: string; west: string; east: string } {
  const north = `${prefix}-n`;
  const south = `${prefix}-s`;
  const west = `${prefix}-w`;
  const east = `${prefix}-e`;
  walls.push(
    { id: north, level, x1: r2(x), y1: r2(y), x2: r2(x + w), y2: r2(y), thicknessMm, heightMm, wallType },
    { id: east, level, x1: r2(x + w), y1: r2(y), x2: r2(x + w), y2: r2(y + d), thicknessMm, heightMm, wallType },
    { id: south, level, x1: r2(x), y1: r2(y + d), x2: r2(x + w), y2: r2(y + d), thicknessMm, heightMm, wallType },
    { id: west, level, x1: r2(x), y1: r2(y), x2: r2(x), y2: r2(y + d), thicknessMm, heightMm, wallType },
  );
  return { north, south, west, east };
}

/**
 * Builds architect-considered parametric wall-opening-furniture scene graphs
 * grounded in real Australian residential & townhome design principles.
 */
export function buildArchitecturalPreset(
  presetId: TypologyPresetId,
  lot: LotGeometry,
  estate: EstateGuidelineProfile,
): ArchitecturalScene {
  const roofColour = estate.rules.prohibitDarkRoof ? 'Surfmist (Light)' : 'Shale Grey (Medium-Light)';
  const minFront = Math.max(estate.rules.minFrontSetbackM + 0.2, 4.0);
  const minSide = Math.max(
    estate.rules.minSideSetbackM,
    lot.frontageType === 'corner' ? estate.rules.minSecondaryStreetSetbackM : 1.0,
    1.0,
  );
  const minRear = Math.max(estate.rules.minRearSetbackM + 2.2, lot.rearEasementM + 2.5, 5.5);

  if (presetId === 'blank-site') {
    return {
      typology: 'blank-site',
      dwellingCount: 1,
      storeys: 1,
      walls: [],
      openings: [],
      spaces: [],
      furniture: [
        { id: 'tree-rear-1', level: 1, kind: 'tree', x: r2(lot.widthM * 0.22), y: 2.2, widthM: 2.8, depthM: 2.8, rotationDeg: 0 },
        { id: 'tree-rear-2', level: 1, kind: 'tree', x: r2(lot.widthM * 0.78), y: 2.4, widthM: 2.4, depthM: 2.4, rotationDeg: 0 },
      ],
      sectionCut: { yM: r2(lot.depthM * 0.52), facing: 'rear', label: 'A' },
      roofType: 'hip',
      roofPitchDeg: Math.max(22, estate.rules.minRoofPitchDeg),
      roofColour,
      facadePalette: 'melbourne-brick',
      eaveOverhangMm: 450,
      drivewayWidthM: 4.5,
      cornerArticulationEnabled: true,
    };
  }

  // =========================================================================
  // PRESET 3: 3-UNIT ATTACHED TOWNHOME ROW (CLAUSE 55 / LOW-RISE CODE)
  // =========================================================================
  if (presetId === 'townhome-row-3unit') {
    const walls: WallNode[] = [];
    const openings: OpeningNode[] = [];
    const spaces: SpaceTagNode[] = [];
    const furniture: FurnitureNode[] = [];

    const side = Math.max(1.2, minSide);
    const front = Math.max(4.2, minFront);
    const rear = Math.max(5.5, minRear);
    const totalW = r2(Math.max(9.6, lot.widthM - side * 2));
    const unitW = totalW / 3;
    const bodyD = Math.max(13.0, Math.min(18.5, lot.depthM - front - rear));
    const yRear = r2(lot.depthM - front - bodyD);
    const yFront = r2(lot.depthM - front);

    for (let u = 0; u < 3; u += 1) {
      const ux = r2(side + u * unitW);
      const stepY = u === 1 ? 0.6 : 0; // Architectural facade articulation (recessed centre townhome!)
      const uFront = r2(yFront - stepY);
      const uRear = r2(yRear - stepY * 0.5);
      const uD = r2(uFront - uRear);
      const uPrefix = `th${u + 1}`;

      // Ground outer walls (party walls between units = 190mm FRL 60/60/60 spanning full stepped envelope!)
      const leftType = u === 0 ? 'external-brick' : 'party-fire-frl60';
      const rightType = u === 2 ? 'external-brick' : 'party-fire-frl60';
      const partyRearY = u < 2 ? r2(yRear - 0.3) : uRear;
      const partyFrontY = u < 2 ? yFront : uFront;
      walls.push(
        { id: `${uPrefix}-g-n`, level: 1, x1: ux, y1: uRear, x2: r2(ux + unitW), y2: uRear, thicknessMm: 240, heightMm: 2700, wallType: 'external-render' },
        { id: `${uPrefix}-g-s`, level: 1, x1: ux, y1: uFront, x2: r2(ux + unitW), y2: uFront, thicknessMm: 240, heightMm: 2700, wallType: u === 1 ? 'external-timber' : 'external-brick' },
      );
      if (u === 0) {
        walls.push({ id: `${uPrefix}-g-w`, level: 1, x1: ux, y1: uRear, x2: ux, y2: uFront, thicknessMm: 240, heightMm: 2700, wallType: leftType });
      }
      walls.push({
        id: `${uPrefix}-g-e`,
        level: 1,
        x1: r2(ux + unitW),
        y1: partyRearY,
        x2: r2(ux + unitW),
        y2: partyFrontY,
        thicknessMm: u === 2 ? 240 : 190,
        heightMm: 2700,
        wallType: rightType,
      });

      // Internal ground partitions: Rear Living/Kitchen -> Mid Stair & Powder -> Front Garage + Entry Gallery
      const yGar = r2(uFront - 6.0);
      const xHall = r2(ux + 1.25);
      walls.push(
        { id: `${uPrefix}-g-int1`, level: 1, x1: ux, y1: yGar, x2: r2(ux + unitW), y2: yGar, thicknessMm: 110, heightMm: 2700, wallType: 'internal-stud' },
        { id: `${uPrefix}-g-int2`, level: 1, x1: xHall, y1: yGar, x2: xHall, y2: uFront, thicknessMm: 110, heightMm: 2700, wallType: 'internal-stud' },
      );

      // Ground openings: 870mm Entry Door (820mm clear!), Single Garage, 3200mm Rear Alfresco Stacker
      openings.push(
        { id: `${uPrefix}-op-entry`, wallId: `${uPrefix}-g-s`, level: 1, kind: 'entry-door', offsetRatio: 0.14, widthMm: 920, heightMm: 2100, sillMm: 0, clearOpeningMm: 870, openablePct: 100, swingDir: 1, tag: `D${u + 1}.1` },
        { id: `${uPrefix}-op-gar`, wallId: `${uPrefix}-g-s`, level: 1, kind: 'garage-door', offsetRatio: 0.64, widthMm: 2800, heightMm: 2150, sillMm: 0, clearOpeningMm: 2700, openablePct: 100, swingDir: 1, tag: `G${u + 1}` },
        { id: `${uPrefix}-op-rear`, wallId: `${uPrefix}-g-n`, level: 1, kind: 'alfresco-stacker', offsetRatio: 0.5, widthMm: 4200, heightMm: 2400, sillMm: 0, clearOpeningMm: 2100, openablePct: 60, swingDir: 1, tag: `W${u + 1}.1` },
        { id: `${uPrefix}-op-int`, wallId: `${uPrefix}-g-int1`, level: 1, kind: 'internal-door', offsetRatio: 0.16, widthMm: 870, heightMm: 2040, sillMm: 0, clearOpeningMm: 820, openablePct: 100, swingDir: 1, tag: `D${u + 1}.2` },
      );

      // Ground spaces & furniture
      spaces.push(
        { id: `${uPrefix}-sp-liv`, level: 1, name: `U${u + 1} Living / Kitchen`, category: 'living', x: r2(ux + 0.25), y: r2(uRear + 0.25), widthM: r2(unitW - 0.5), depthM: r2(yGar - uRear - 0.35), ceilingMm: 2700, floorFinish: 'oak', unitIndex: u + 1 },
        { id: `${uPrefix}-sp-gar`, level: 1, name: `U${u + 1} Garage`, category: 'garage', x: r2(xHall + 0.1), y: r2(yGar + 0.1), widthM: r2(ux + unitW - xHall - 0.25), depthM: 5.7, ceilingMm: 2700, floorFinish: 'concrete', unitIndex: u + 1 },
        { id: `${uPrefix}-sp-hall`, level: 1, name: `Hall`, category: 'corridor', x: r2(ux + 0.2), y: r2(yGar + 0.1), widthM: 1.05, depthM: 5.7, ceilingMm: 2700, floorFinish: 'oak', unitIndex: u + 1 },
      );
      furniture.push(
        { id: `${uPrefix}-f-isl`, level: 1, kind: 'kitchen-island', x: r2(ux + unitW * 0.52), y: r2(uRear + 4.4), widthM: 2.3, depthM: 0.9, rotationDeg: 0 },
        { id: `${uPrefix}-f-sofa`, level: 1, kind: 'sofa', x: r2(ux + unitW * 0.5), y: r2(uRear + 1.8), widthM: 2.4, depthM: 0.95, rotationDeg: 0 },
        { id: `${uPrefix}-f-stair`, level: 1, kind: 'stair', x: r2(ux + 0.8), y: r2(yGar - 1.9), widthM: 1.05, depthM: 3.4, rotationDeg: 0 },
        { id: `${uPrefix}-f-wc`, level: 1, kind: 'wc-ncc', x: r2(ux + unitW - 1.15), y: r2(yGar - 1.2), widthM: 1.2, depthM: 1.6, rotationDeg: 0 },
        { id: `${uPrefix}-f-car`, level: 1, kind: 'car', x: r2(xHall + (ux + unitW - xHall) / 2), y: r2(yGar + 3.0), widthM: 2.0, depthM: 4.7, rotationDeg: 0 },
      );

      // Level 2 (Upper Floor: Master Suite + 2 Beds + Ensuites + Privacy High-Sill Windows + ResCode B17 Outer Step-In!)
      const u2Rear = r2(uRear + 1.2);
      const u2Front = r2(uFront - 0.6);
      const u2PartyRear = u < 2 ? r2(yRear - 0.3 + 1.2) : u2Rear;
      const u2PartyFront = u < 2 ? r2(yFront - 0.6) : u2Front;
      const u2Left = u === 0 ? r2(ux + 0.75) : ux;
      const u2Right = u === 2 ? r2(ux + unitW - 0.75) : r2(ux + unitW);
      const u2W = r2(u2Right - u2Left);
      walls.push(
        { id: `${uPrefix}-u-n`, level: 2, x1: u2Left, y1: u2Rear, x2: u2Right, y2: u2Rear, thicknessMm: 220, heightMm: 2550, wallType: 'external-render' },
        { id: `${uPrefix}-u-s`, level: 2, x1: u2Left, y1: u2Front, x2: u2Right, y2: u2Front, thicknessMm: 220, heightMm: 2550, wallType: u === 1 ? 'external-timber' : 'external-render' },
      );
      if (u === 0) {
        walls.push({ id: `${uPrefix}-u-w`, level: 2, x1: u2Left, y1: u2Rear, x2: u2Left, y2: u2Front, thicknessMm: 220, heightMm: 2550, wallType: 'external-render' });
      }
      walls.push({
        id: `${uPrefix}-u-e`,
        level: 2,
        x1: u2Right,
        y1: u2PartyRear,
        x2: u2Right,
        y2: u2PartyFront,
        thicknessMm: u === 2 ? 220 : 190,
        heightMm: 2550,
        wallType: u === 2 ? 'external-render' : 'party-fire-frl60',
      });
      const yMid2 = r2((u2Rear + u2Front) / 2);
      walls.push({ id: `${uPrefix}-u-int`, level: 2, x1: u2Left, y1: yMid2, x2: u2Right, y2: yMid2, thicknessMm: 110, heightMm: 2550, wallType: 'internal-stud' });

      openings.push(
        { id: `${uPrefix}-u-wf`, wallId: `${uPrefix}-u-s`, level: 2, kind: 'full-height-window', offsetRatio: 0.5, widthMm: Math.min(3400, Math.round(u2W * 740)), heightMm: 1900, sillMm: 500, clearOpeningMm: 1600, openablePct: 55, swingDir: 1, tag: `W${u + 1}.2` },
        { id: `${uPrefix}-u-wr`, wallId: `${uPrefix}-u-n`, level: 2, kind: 'high-sill-window', offsetRatio: 0.5, widthMm: Math.min(3200, Math.round(u2W * 700)), heightMm: 750, sillMm: 1700, clearOpeningMm: 1500, openablePct: 55, swingDir: 1, tag: `W${u + 1}.3` },
      );
      spaces.push(
        { id: `${uPrefix}-sp-m`, level: 2, name: `U${u + 1} Master`, category: 'master', x: r2(u2Left + 0.2), y: r2(yMid2 + 0.2), widthM: r2(u2W - 0.4), depthM: r2(u2Front - yMid2 - 0.4), ceilingMm: 2550, floorFinish: 'carpet', unitIndex: u + 1 },
        { id: `${uPrefix}-sp-b2`, level: 2, name: `U${u + 1} Bed 2 & Bath`, category: 'bedroom', x: r2(u2Left + 0.2), y: r2(u2Rear + 0.2), widthM: r2(u2W - 0.4), depthM: r2(yMid2 - u2Rear - 0.4), ceilingMm: 2550, floorFinish: 'carpet', unitIndex: u + 1 },
      );
      furniture.push(
        { id: `${uPrefix}-f-bed1`, level: 2, kind: 'bed-king', x: r2(ux + unitW * 0.5), y: r2(u2Front - 2.1), widthM: 1.9, depthM: 2.1, rotationDeg: 0 },
        { id: `${uPrefix}-f-bed2`, level: 2, kind: 'bed-queen', x: r2(ux + unitW * 0.5), y: r2(u2Rear + 1.8), widthM: 1.6, depthM: 2.0, rotationDeg: 180 },
        { id: `${uPrefix}-f-shw`, level: 1, kind: 'shower-hobless', x: r2(ux + unitW - 1.15), y: r2(yGar - 2.4), widthM: 1.0, depthM: 1.2, rotationDeg: 0 },
      );
      void uD;
    }

    furniture.push(
      { id: 'th-tree-1', level: 1, kind: 'tree', x: r2(side + 1.5), y: 2.2, widthM: 2.6, depthM: 2.6, rotationDeg: 0 },
      { id: 'th-tree-2', level: 1, kind: 'tree', x: r2(lot.widthM - side - 1.5), y: 2.4, widthM: 2.6, depthM: 2.6, rotationDeg: 0 },
    );

    return {
      typology: 'townhome-row-3unit',
      dwellingCount: 3,
      storeys: 2,
      walls,
      openings,
      spaces,
      furniture,
      sectionCut: { yM: r2(yRear + bodyD * 0.48), facing: 'rear', label: 'A' },
      roofType: 'flat-parapet',
      roofPitchDeg: 5,
      roofColour,
      facadePalette: 'sandstone-cedar',
      eaveOverhangMm: 450,
      drivewayWidthM: 3.2,
      cornerArticulationEnabled: true,
    };
  }

  // =========================================================================
  // PRESET 4: SIDE-BY-SIDE DUAL-OCC DUPLEX
  // =========================================================================
  if (presetId === 'duplex-side-by-side') {
    const walls: WallNode[] = [];
    const openings: OpeningNode[] = [];
    const spaces: SpaceTagNode[] = [];
    const furniture: FurnitureNode[] = [];

    const side = Math.max(1.0, minSide);
    const front = Math.max(4.5, minFront);
    const rear = Math.max(5.8, minRear);
    const totalW = r2(Math.max(8.8, lot.widthM - side * 2));
    const halfW = totalW / 2;
    const bodyD = Math.max(14.0, Math.min(19.5, lot.depthM - front - rear));
    const yRear = r2(lot.depthM - front - bodyD);
    const yFront = r2(lot.depthM - front);

    for (let u = 0; u < 2; u += 1) {
      const ux = r2(side + u * halfW);
      const p = `dx${u + 1}`;
      walls.push(
        { id: `${p}-g-n`, level: 1, x1: ux, y1: yRear, x2: r2(ux + halfW), y2: yRear, thicknessMm: 240, heightMm: 2700, wallType: 'external-render' },
        { id: `${p}-g-s`, level: 1, x1: ux, y1: yFront, x2: r2(ux + halfW), y2: yFront, thicknessMm: 240, heightMm: 2700, wallType: 'external-brick' },
      );
      if (u === 0) {
        walls.push({ id: `${p}-g-w`, level: 1, x1: ux, y1: yRear, x2: ux, y2: yFront, thicknessMm: 240, heightMm: 2700, wallType: 'external-brick' });
      }
      walls.push({
        id: `${p}-g-e`,
        level: 1,
        x1: r2(ux + halfW),
        y1: yRear,
        x2: r2(ux + halfW),
        y2: yFront,
        thicknessMm: u === 0 ? 190 : 240,
        heightMm: 2700,
        wallType: u === 0 ? 'party-fire-frl60' : 'external-brick',
      });

      const yGar = r2(yFront - 6.0);
      const xSplit = u === 0 ? r2(ux + 3.4) : r2(ux + halfW - 3.4);
      walls.push(
        { id: `${p}-g-int1`, level: 1, x1: ux, y1: yGar, x2: r2(ux + halfW), y2: yGar, thicknessMm: 110, heightMm: 2700, wallType: 'internal-stud' },
        { id: `${p}-g-int2`, level: 1, x1: xSplit, y1: yGar, x2: xSplit, y2: yFront, thicknessMm: 110, heightMm: 2700, wallType: 'internal-stud' },
      );

      openings.push(
        { id: `${p}-op-gar`, wallId: `${p}-g-s`, level: 1, kind: 'garage-door', offsetRatio: u === 0 ? 0.28 : 0.72, widthMm: 3000, heightMm: 2150, sillMm: 0, clearOpeningMm: 2900, openablePct: 100, swingDir: 1, tag: `G${u + 1}` },
        { id: `${p}-op-ent`, wallId: `${p}-g-s`, level: 1, kind: 'entry-door', offsetRatio: u === 0 ? 0.78 : 0.22, widthMm: 920, heightMm: 2100, sillMm: 0, clearOpeningMm: 870, openablePct: 100, swingDir: 1, tag: `D${u + 1}.1` },
        { id: `${p}-op-stk`, wallId: `${p}-g-n`, level: 1, kind: 'alfresco-stacker', offsetRatio: 0.5, widthMm: 3600, heightMm: 2400, sillMm: 0, clearOpeningMm: 1800, openablePct: 50, swingDir: 1, tag: `W${u + 1}.1` },
      );

      spaces.push(
        { id: `${p}-sp-liv`, level: 1, name: `Duplex ${u + 1} Living`, category: 'living', x: r2(ux + 0.25), y: r2(yRear + 0.3), widthM: r2(halfW - 0.5), depthM: r2(yGar - yRear - 0.4), ceilingMm: 2700, floorFinish: 'oak', unitIndex: u + 1 },
        { id: `${p}-sp-gar`, level: 1, name: `Garage ${u + 1}`, category: 'garage', x: u === 0 ? r2(ux + 0.2) : r2(xSplit + 0.1), y: r2(yGar + 0.1), widthM: 3.1, depthM: 5.7, ceilingMm: 2700, floorFinish: 'concrete', unitIndex: u + 1 },
      );
      furniture.push(
        { id: `${p}-f-isl`, level: 1, kind: 'kitchen-island', x: r2(ux + halfW * 0.5), y: r2(yRear + 5.2), widthM: 2.6, depthM: 0.95, rotationDeg: 0 },
        { id: `${p}-f-sofa`, level: 1, kind: 'sofa', x: r2(ux + halfW * 0.5), y: r2(yRear + 2.2), widthM: 2.5, depthM: 1.0, rotationDeg: 0 },
        { id: `${p}-f-wc`, level: 1, kind: 'wc-ncc', x: u === 0 ? r2(ux + halfW - 1.1) : r2(ux + 1.1), y: r2(yGar - 1.1), widthM: 1.2, depthM: 1.6, rotationDeg: 0 },
        { id: `${p}-f-shw`, level: 1, kind: 'shower-hobless', x: u === 0 ? r2(ux + halfW - 1.1) : r2(ux + 1.1), y: r2(yGar - 2.6), widthM: 1.0, depthM: 1.2, rotationDeg: 0 },
        { id: `${p}-f-stair`, level: 1, kind: 'stair', x: u === 0 ? r2(ux + 1.1) : r2(ux + halfW - 1.1), y: r2(yGar - 2.0), widthM: 1.1, depthM: 3.6, rotationDeg: 0 },
        { id: `${p}-f-car`, level: 1, kind: 'car', x: u === 0 ? r2(ux + 1.8) : r2(ux + halfW - 1.8), y: r2(yGar + 3.0), widthM: 2.0, depthM: 4.8, rotationDeg: 0 },
      );

      // Upper floor
      const yU2R = r2(yRear + 1.8);
      const yU2F = r2(yFront - 0.8);
      walls.push(
        { id: `${p}-u-n`, level: 2, x1: ux, y1: yU2R, x2: r2(ux + halfW), y2: yU2R, thicknessMm: 220, heightMm: 2550, wallType: 'external-render' },
        { id: `${p}-u-s`, level: 2, x1: ux, y1: yU2F, x2: r2(ux + halfW), y2: yU2F, thicknessMm: 220, heightMm: 2550, wallType: 'external-timber' },
      );
      if (u === 0) walls.push({ id: `${p}-u-w`, level: 2, x1: ux, y1: yU2R, x2: ux, y2: yU2F, thicknessMm: 220, heightMm: 2550, wallType: 'external-render' });
      walls.push({ id: `${p}-u-e`, level: 2, x1: r2(ux + halfW), y1: yU2R, x2: r2(ux + halfW), y2: yU2F, thicknessMm: u === 0 ? 190 : 220, heightMm: 2550, wallType: u === 0 ? 'party-fire-frl60' : 'external-render' });
      openings.push(
        { id: `${p}-u-wf`, wallId: `${p}-u-s`, level: 2, kind: 'window', offsetRatio: 0.5, widthMm: 2600, heightMm: 1500, sillMm: 900, clearOpeningMm: 1300, openablePct: 50, swingDir: 1, tag: `W${u + 1}.2` },
        { id: `${p}-u-wr`, wallId: `${p}-u-n`, level: 2, kind: 'high-sill-window', offsetRatio: 0.5, widthMm: 2000, heightMm: 700, sillMm: 1700, clearOpeningMm: 1000, openablePct: 50, swingDir: 1, tag: `W${u + 1}.3` },
      );
      spaces.push(
        { id: `${p}-sp-m`, level: 2, name: `D${u + 1} Master & Beds`, category: 'master', x: r2(ux + 0.3), y: r2(yU2R + 0.3), widthM: r2(halfW - 0.6), depthM: r2(yU2F - yU2R - 0.6), ceilingMm: 2550, floorFinish: 'carpet', unitIndex: u + 1 },
      );
      furniture.push(
        { id: `${p}-f-bk`, level: 2, kind: 'bed-king', x: r2(ux + halfW * 0.5), y: r2(yU2F - 2.2), widthM: 1.9, depthM: 2.1, rotationDeg: 0 },
      );
    }

    return {
      typology: 'duplex-side-by-side',
      dwellingCount: 2,
      storeys: 2,
      walls,
      openings,
      spaces,
      furniture,
      sectionCut: { yM: r2(yRear + bodyD * 0.5), facing: 'rear', label: 'A' },
      roofType: 'skillion',
      roofPitchDeg: 15,
      roofColour,
      facadePalette: 'coastal-render',
      eaveOverhangMm: 450,
      drivewayWidthM: 3.4,
      cornerArticulationEnabled: true,
    };
  }

  // =========================================================================
  // PRESET 2: NARROW-LOT 2-STOREY COURTYARD HOME (10.5m+ / EXECUTIVE 2-STOREY)
  // =========================================================================
  if (presetId === 'narrow-courtyard-2st') {
    const walls: WallNode[] = [];
    const openings: OpeningNode[] = [];
    const spaces: SpaceTagNode[] = [];
    const furniture: FurnitureNode[] = [];

    const left = lot.frontageType === 'zero-lot' ? 0.15 : Math.max(1.0, minSide);
    const right =
      lot.frontageType === 'corner'
        ? Math.max(minSide, estate.rules.minSecondaryStreetSetbackM)
        : Math.max(1.0, minSide);
    const front = Math.max(4.2, minFront);
    const rear = Math.max(5.2, minRear);
    // Keep 2-storey volume architecturally proportioned (creates lush side courtyard on wide lots & keeps roof under 8.5m!)
    const maxSpanW = Math.max(7.2, lot.widthM - left - right);
    const fpW = r2(Math.min(11.4, maxSpanW));
    const fpD = r2(Math.max(13.5, Math.min(17.2, lot.depthM - front - rear)));
    const yRear = r2(lot.depthM - front - fpD);
    const yFront = r2(lot.depthM - front);

    const gOuter = addRectWalls(walls, 'nc-g', 1, left, yRear, fpW, fpD, 'external-render', 220, 2740);
    const yGar = r2(yFront - 6.0);
    const maxGar = Math.min(
      estate.rules.maxGarageWidthM,
      (lot.widthM * estate.rules.maxGarageFrontagePct) / 100 - 0.15,
    );
    const garW = r2(Math.max(3.4, Math.min(4.8, fpW * 0.48, maxGar)));
    const xGar = r2(left + fpW - garW);
    const yLiv = r2(yRear + fpD * 0.46);

    // Internal ground walls
    walls.push(
      { id: 'nc-g-int-gar', level: 1, x1: xGar, y1: yGar, x2: r2(left + fpW), y2: yGar, thicknessMm: 110, heightMm: 2740, wallType: 'internal-stud' },
      { id: 'nc-g-int-hall', level: 1, x1: xGar, y1: yGar, x2: xGar, y2: yFront, thicknessMm: 110, heightMm: 2740, wallType: 'internal-stud' },
      { id: 'nc-g-int-wet', level: 1, x1: left, y1: yLiv, x2: r2(left + fpW * 0.44), y2: yLiv, thicknessMm: 110, heightMm: 2740, wallType: 'internal-stud' },
      { id: 'nc-g-int-wc', level: 1, x1: r2(left + fpW * 0.44), y1: yLiv, x2: r2(left + fpW * 0.44), y2: yGar, thicknessMm: 110, heightMm: 2740, wallType: 'internal-stud' },
    );

    openings.push(
      { id: 'nc-op-ent', wallId: gOuter.south, level: 1, kind: 'entry-door', offsetRatio: 0.22, widthMm: 960, heightMm: 2340, sillMm: 0, clearOpeningMm: 880, openablePct: 100, swingDir: 1, tag: 'D1' },
      { id: 'nc-op-gar', wallId: gOuter.south, level: 1, kind: 'garage-door', offsetRatio: 0.74, widthMm: Math.round((garW - 0.5) * 1000), heightMm: 2150, sillMm: 0, clearOpeningMm: Math.round((garW - 0.6) * 1000), openablePct: 100, swingDir: 1, tag: 'G1' },
      { id: 'nc-op-stk', wallId: gOuter.north, level: 1, kind: 'alfresco-stacker', offsetRatio: 0.5, widthMm: Math.min(5400, Math.round(fpW * 560)), heightMm: 2400, sillMm: 0, clearOpeningMm: 2400, openablePct: 55, swingDir: 1, tag: 'W1' },
      { id: 'nc-op-side-e', wallId: gOuter.east, level: 1, kind: 'full-height-window', offsetRatio: 0.34, widthMm: 3200, heightMm: 2150, sillMm: 250, clearOpeningMm: 1600, openablePct: 55, swingDir: 1, tag: 'W2' },
      { id: 'nc-op-side-w', wallId: gOuter.west, level: 1, kind: 'window', offsetRatio: 0.26, widthMm: 2400, heightMm: 1700, sillMm: 600, clearOpeningMm: 1200, openablePct: 55, swingDir: 1, tag: 'W6' },
      { id: 'nc-op-wc-d', wallId: 'nc-g-int-wc', level: 1, kind: 'internal-door', offsetRatio: 0.5, widthMm: 870, heightMm: 2040, sillMm: 0, clearOpeningMm: 820, openablePct: 100, swingDir: 1, tag: 'D2' },
    );

    // Upper floor stepped back inside ResCode B17 envelope from front, rear & side
    const uRear = r2(yRear + 2.4);
    const uFront = r2(yFront - 1.1);
    const uD = r2(uFront - uRear);
    const uLeft = r2(left + (lot.widthM >= 13 ? 0.6 : 0));
    const uW = r2(fpW - (lot.widthM >= 13 ? 1.2 : 0));
    const uOuter = addRectWalls(walls, 'nc-u', 2, uLeft, uRear, uW, uD, 'external-timber', 180, 2550);
    const yMidU = r2(uRear + uD * 0.5);
    walls.push(
      { id: 'nc-u-int1', level: 2, x1: uLeft, y1: yMidU, x2: r2(uLeft + uW), y2: yMidU, thicknessMm: 110, heightMm: 2550, wallType: 'internal-stud' },
    );
    openings.push(
      { id: 'nc-u-wf', wallId: uOuter.south, level: 2, kind: 'full-height-window', offsetRatio: 0.5, widthMm: Math.min(4600, Math.round(uW * 520)), heightMm: 2050, sillMm: 450, clearOpeningMm: 2100, openablePct: 55, swingDir: 1, tag: 'W3' },
      { id: 'nc-u-wr', wallId: uOuter.north, level: 2, kind: 'high-sill-window', offsetRatio: 0.5, widthMm: Math.min(4200, Math.round(uW * 480)), heightMm: 750, sillMm: 1700, clearOpeningMm: 1800, openablePct: 55, swingDir: 1, tag: 'W4' },
      { id: 'nc-u-ws', wallId: uOuter.east, level: 2, kind: 'high-sill-window', offsetRatio: 0.5, widthMm: 2800, heightMm: 750, sillMm: 1700, clearOpeningMm: 1400, openablePct: 55, swingDir: 1, tag: 'W5' },
      { id: 'nc-u-ww', wallId: uOuter.west, level: 2, kind: 'high-sill-window', offsetRatio: 0.5, widthMm: 2400, heightMm: 750, sillMm: 1700, clearOpeningMm: 1200, openablePct: 55, swingDir: 1, tag: 'W7' },
    );

    spaces.push(
      { id: 'nc-sp-liv', level: 1, name: 'Living / Dining / Kitchen', category: 'living', x: r2(left + 0.3), y: r2(yRear + 0.3), widthM: r2(fpW - 0.6), depthM: r2(yLiv - yRear - 0.4), ceilingMm: 2740, floorFinish: 'oak' },
      { id: 'nc-sp-wet', level: 1, name: 'Guest Bath & Laundry', category: 'bathroom', x: r2(left + 0.3), y: r2(yLiv + 0.2), widthM: r2(fpW * 0.42 - 0.3), depthM: r2(yGar - yLiv - 0.4), ceilingMm: 2400, floorFinish: 'tile' },
      { id: 'nc-sp-gar', level: 1, name: 'Garage', category: 'garage', x: r2(xGar + 0.15), y: r2(yGar + 0.15), widthM: r2(garW - 0.35), depthM: 5.7, ceilingMm: 2740, floorFinish: 'concrete' },
      { id: 'nc-sp-m', level: 2, name: 'Master Suite', category: 'master', x: r2(uLeft + 0.3), y: r2(yMidU + 0.2), widthM: r2(uW - 0.6), depthM: r2(uFront - yMidU - 0.4), ceilingMm: 2550, floorFinish: 'carpet' },
      { id: 'nc-sp-b2', level: 2, name: 'Beds 2 & 3 + Retreat', category: 'bedroom', x: r2(uLeft + 0.3), y: r2(uRear + 0.2), widthM: r2(uW - 0.6), depthM: r2(yMidU - uRear - 0.4), ceilingMm: 2550, floorFinish: 'carpet' },
    );

    furniture.push(
      { id: 'nc-f-isl', level: 1, kind: 'kitchen-island', x: r2(left + fpW * 0.56), y: r2(yLiv - 1.4), widthM: 2.8, depthM: 0.95, rotationDeg: 0 },
      { id: 'nc-f-din', level: 1, kind: 'dining', x: r2(left + fpW * 0.28), y: r2(yRear + 2.5), widthM: 1.8, depthM: 1.0, rotationDeg: 0 },
      { id: 'nc-f-sof', level: 1, kind: 'sofa', x: r2(left + fpW * 0.7), y: r2(yRear + 2.3), widthM: 2.6, depthM: 1.0, rotationDeg: 0 },
      { id: 'nc-f-str', level: 1, kind: 'stair', x: r2(left + fpW * 0.68), y: r2(yGar - 1.8), widthM: 1.1, depthM: 3.4, rotationDeg: 0 },
      { id: 'nc-f-wc', level: 1, kind: 'wc-ncc', x: r2(left + 1.3), y: r2(yLiv + 1.2), widthM: 1.2, depthM: 1.6, rotationDeg: 0 },
      { id: 'nc-f-shw', level: 1, kind: 'shower-hobless', x: r2(left + 1.3), y: r2(yLiv + 2.8), widthM: 1.0, depthM: 1.2, rotationDeg: 0 },
      { id: 'nc-f-car', level: 1, kind: 'car', x: r2(xGar + garW / 2), y: r2(yGar + 3.0), widthM: 2.0, depthM: 4.8, rotationDeg: 0 },
      { id: 'nc-f-bk', level: 2, kind: 'bed-king', x: r2(uLeft + uW * 0.5), y: r2(uFront - 2.3), widthM: 1.9, depthM: 2.1, rotationDeg: 0 },
      { id: 'nc-f-bq', level: 2, kind: 'bed-queen', x: r2(uLeft + uW * 0.35), y: r2(uRear + 1.8), widthM: 1.6, depthM: 2.0, rotationDeg: 180 },
      { id: 'nc-tree-1', level: 1, kind: 'tree', x: r2(left + 1.8), y: 2.1, widthM: 2.5, depthM: 2.5, rotationDeg: 0 },
    );

    return {
      typology: 'narrow-courtyard-2st',
      dwellingCount: 1,
      storeys: 2,
      walls,
      openings,
      spaces,
      furniture,
      sectionCut: { yM: r2(yRear + fpD * 0.45), facing: 'rear', label: 'A' },
      roofType: 'skillion',
      roofPitchDeg: 15,
      roofColour,
      facadePalette: 'coastal-render',
      eaveOverhangMm: 450,
      drivewayWidthM: Math.min(3.6, estate.rules.maxDrivewayWidthM),
      cornerArticulationEnabled: true,
    };
  }

  // =========================================================================
  // PRESET 1 (DEFAULT): ARCHITECT-CONSIDERED 4-BED AUSTRALIAN PAVILION HOME
  // =========================================================================
  const walls: WallNode[] = [];
  const openings: OpeningNode[] = [];
  const spaces: SpaceTagNode[] = [];
  const furniture: FurnitureNode[] = [];

  const left = Math.max(1.0, minSide);
  const right = Math.max(1.0, minSide);
  const front = Math.max(4.2, minFront);
  const fpW = Math.max(8.5, lot.widthM - left - right);

  // Target ~53% site coverage cleanly inside estate + state limits
  const maxCov = Math.min(estate.rules.maxSiteCoveragePct, 58) - 2.5;
  const maxFpArea = (lot.widthM * lot.depthM * maxCov) / 100;
  const maxDepthForCov = maxFpArea / fpW;
  const fpD = r2(Math.max(14.5, Math.min(maxDepthForCov, lot.depthM - front - minRear)));
  const yFront = r2(lot.depthM - front);
  const yRear = r2(yFront - fpD);

  // Articulated front & rear silhouette:
  // 1) Garage steps back >= 0.90m behind Master/Portico facade
  // 2) Covered UMR Alfresco recessed into NE corner for northern winter sun
  const garStep = Math.max(0.9, estate.rules.garageSetbackBehindFacadeM);
  const maxGar = Math.min(
    estate.rules.maxGarageWidthM,
    (lot.widthM * estate.rules.maxGarageFrontagePct) / 100 - 0.15,
  );
  const garW = r2(Math.max(3.5, Math.min(5.3, maxGar)));
  const xGarLeft = r2(left + fpW - garW);
  const yGarFront = r2(yFront - garStep);
  const yGarRear = r2(yGarFront - 6.0);
  const xGallery = r2(xGarLeft - 1.25); // 1,250mm straight-sightline NCC H8 entry gallery
  const xSpine = r2(Math.min(xGallery - 0.3, left + fpW * 0.42));

  // Rear UMR Alfresco pocket (East living opens onto Merbau deck under main roof)
  const yAlfrescoWall = r2(yRear + Math.max(2.6, fpD * 0.18));
  const yLivingSplit = r2(yAlfrescoWall + (yGarRear - yAlfrescoWall) * 0.52);
  const yWetSplit = r2(yLivingSplit + (yGarRear - yLivingSplit) * 0.5);
  const yBed2Split = r2(yRear + (yLivingSplit - yRear) * 0.5);
  const yMasterSplit = r2(yGarRear + (yFront - yGarRear) * 0.42);
  const xEnsSplit = r2(left + (xGallery - left) * 0.52);

  // Outer perimeter walls (stepped architectural footprint with recessed garage & NE alfresco pocket!)
  walls.push(
    { id: 'ext-rear-w', level: 1, x1: left, y1: yRear, x2: xSpine, y2: yRear, thicknessMm: 240, heightMm: 2740, wallType: 'external-render' },
    { id: 'ext-alfresco-w', level: 1, x1: xSpine, y1: yRear, x2: xSpine, y2: yAlfrescoWall, thicknessMm: 240, heightMm: 2740, wallType: 'external-timber' },
    { id: 'ext-rear', level: 1, x1: xSpine, y1: yAlfrescoWall, x2: r2(left + fpW), y2: yAlfrescoWall, thicknessMm: 240, heightMm: 2740, wallType: 'external-render' },
    { id: 'ext-west', level: 1, x1: left, y1: yRear, x2: left, y2: yFront, thicknessMm: 240, heightMm: 2740, wallType: 'external-brick' },
    { id: 'ext-front-main', level: 1, x1: left, y1: yFront, x2: xGarLeft, y2: yFront, thicknessMm: 240, heightMm: 2740, wallType: 'external-brick' },
    { id: 'ext-gar-step', level: 1, x1: xGarLeft, y1: yGarFront, x2: xGarLeft, y2: yFront, thicknessMm: 240, heightMm: 2740, wallType: 'external-timber' },
    { id: 'ext-front-gar', level: 1, x1: xGarLeft, y1: yGarFront, x2: r2(left + fpW), y2: yGarFront, thicknessMm: 240, heightMm: 2740, wallType: 'external-brick' },
    { id: 'ext-east', level: 1, x1: r2(left + fpW), y1: yAlfrescoWall, x2: r2(left + fpW), y2: yGarFront, thicknessMm: 240, heightMm: 2740, wallType: 'external-brick' },
  );

  // Considered internal architectural walls:
  // - Continuous West-wing wet plumbing core: Ensuite -> Main Bath/WC -> Laundry stacked along West boundary!
  // - Master Suite buffered from living by WIR + Ensuite acoustic zone
  // - Dedicated Butler's Pantry behind Kitchen + straight sightline from Entry Gallery to North Alfresco
  walls.push(
    { id: 'int-spine-n', level: 1, x1: xSpine, y1: yAlfrescoWall, x2: xSpine, y2: yGarRear, thicknessMm: 110, heightMm: 2740, wallType: 'internal-stud' },
    { id: 'int-bed2-div', level: 1, x1: left, y1: yBed2Split, x2: xSpine, y2: yBed2Split, thicknessMm: 110, heightMm: 2740, wallType: 'internal-stud' },
    { id: 'int-laundry-n', level: 1, x1: left, y1: yLivingSplit, x2: xSpine, y2: yLivingSplit, thicknessMm: 110, heightMm: 2740, wallType: 'internal-stud' },
    { id: 'int-bath-n', level: 1, x1: left, y1: yWetSplit, x2: xSpine, y2: yWetSplit, thicknessMm: 110, heightMm: 2740, wallType: 'internal-stud' },
    { id: 'int-master-div', level: 1, x1: left, y1: yGarRear, x2: xGallery, y2: yGarRear, thicknessMm: 110, heightMm: 2740, wallType: 'internal-stud' },
    { id: 'int-ens-s', level: 1, x1: left, y1: yMasterSplit, x2: xGallery, y2: yMasterSplit, thicknessMm: 110, heightMm: 2740, wallType: 'internal-stud' },
    { id: 'int-ens-e', level: 1, x1: xEnsSplit, y1: yGarRear, x2: xEnsSplit, y2: yMasterSplit, thicknessMm: 110, heightMm: 2740, wallType: 'internal-stud' },
    { id: 'int-gallery-w', level: 1, x1: xGallery, y1: yGarRear, x2: xGallery, y2: yFront, thicknessMm: 110, heightMm: 2740, wallType: 'internal-stud' },
    { id: 'int-gar-w', level: 1, x1: xGarLeft, y1: yGarRear, x2: xGarLeft, y2: yGarFront, thicknessMm: 110, heightMm: 2740, wallType: 'internal-stud' },
    { id: 'int-gar-n', level: 1, x1: xGarLeft, y1: yGarRear, x2: r2(left + fpW), y2: yGarRear, thicknessMm: 110, heightMm: 2740, wallType: 'internal-stud' },
    { id: 'int-pantry', level: 1, x1: r2(left + fpW - 2.3), y1: r2(yGarRear - 2.1), x2: r2(left + fpW), y2: r2(yGarRear - 2.1), thicknessMm: 110, heightMm: 2740, wallType: 'internal-stud' },
  );

  // Real cut architectural doors & windows (with tags for live Door & Window Schedules!)
  openings.push(
    { id: 'op-entry', wallId: 'ext-front-main', level: 1, kind: 'entry-door', offsetRatio: 0.87, widthMm: 1020, heightMm: 2340, sillMm: 0, clearOpeningMm: 920, openablePct: 100, swingDir: 1, tag: 'D01' },
    { id: 'op-master-w', wallId: 'ext-front-main', level: 1, kind: 'window', offsetRatio: 0.36, widthMm: 2400, heightMm: 1750, sillMm: 550, clearOpeningMm: 1200, openablePct: 50, swingDir: 1, tag: 'W01' },
    { id: 'op-garage', wallId: 'ext-front-gar', level: 1, kind: 'garage-door', offsetRatio: 0.5, widthMm: Math.round((garW - 0.6) * 1000), heightMm: 2150, sillMm: 0, clearOpeningMm: Math.round((garW - 0.7) * 1000), openablePct: 100, swingDir: 1, tag: 'G01' },
    { id: 'op-alfresco', wallId: 'ext-rear', level: 1, kind: 'alfresco-stacker', offsetRatio: 0.5, widthMm: 4200, heightMm: 2400, sillMm: 0, clearOpeningMm: 2100, openablePct: 55, swingDir: 1, tag: 'W02' },
    { id: 'op-bed3-w', wallId: 'ext-rear-w', level: 1, kind: 'window', offsetRatio: 0.5, widthMm: 1800, heightMm: 1500, sillMm: 750, clearOpeningMm: 900, openablePct: 50, swingDir: 1, tag: 'W03' },
    { id: 'op-liv-east', wallId: 'ext-east', level: 1, kind: 'full-height-window', offsetRatio: 0.28, widthMm: 2600, heightMm: 2100, sillMm: 300, clearOpeningMm: 1300, openablePct: 50, swingDir: 1, tag: 'W04' },
    { id: 'op-bed2-west', wallId: 'ext-west', level: 1, kind: 'window', offsetRatio: 0.3, widthMm: 1800, heightMm: 1450, sillMm: 850, clearOpeningMm: 900, openablePct: 50, swingDir: 1, tag: 'W05' },
    { id: 'op-wet-west', wallId: 'ext-west', level: 1, kind: 'window', offsetRatio: 0.56, widthMm: 1400, heightMm: 1100, sillMm: 1150, clearOpeningMm: 700, openablePct: 50, swingDir: 1, tag: 'W06' },
    { id: 'op-d-master', wallId: 'int-gallery-w', level: 1, kind: 'internal-door', offsetRatio: 0.68, widthMm: 870, heightMm: 2040, sillMm: 0, clearOpeningMm: 820, openablePct: 100, swingDir: -1, tag: 'D02' },
    { id: 'op-d-gar', wallId: 'int-gar-w', level: 1, kind: 'internal-door', offsetRatio: 0.36, widthMm: 870, heightMm: 2040, sillMm: 0, clearOpeningMm: 820, openablePct: 100, swingDir: 1, tag: 'D03' },
    { id: 'op-d-bath', wallId: 'int-spine-n', level: 1, kind: 'cavity-slider', offsetRatio: 0.82, widthMm: 870, heightMm: 2040, sillMm: 0, clearOpeningMm: 820, openablePct: 100, swingDir: 1, tag: 'D04' },
    { id: 'op-d-laundry', wallId: 'int-spine-n', level: 1, kind: 'cavity-slider', offsetRatio: 0.56, widthMm: 870, heightMm: 2040, sillMm: 0, clearOpeningMm: 820, openablePct: 100, swingDir: 1, tag: 'D05' },
    { id: 'op-d-bed2', wallId: 'int-spine-n', level: 1, kind: 'internal-door', offsetRatio: 0.24, widthMm: 870, heightMm: 2040, sillMm: 0, clearOpeningMm: 820, openablePct: 100, swingDir: -1, tag: 'D06' },
  );

  // Real Australian architectural proportions (NO oversized 26m² bathrooms!)
  spaces.push(
    { id: 'sp-master', level: 1, name: 'Master Suite', category: 'master', x: r2(left + 0.22), y: r2(yMasterSplit + 0.12), widthM: r2(xGallery - left - 0.34), depthM: r2(yFront - yMasterSplit - 0.34), ceilingMm: 2740, floorFinish: 'carpet' },
    { id: 'sp-ensuite', level: 1, name: 'Ensuite', category: 'bathroom', x: r2(left + 0.22), y: r2(yGarRear + 0.12), widthM: r2(xEnsSplit - left - 0.3), depthM: r2(yMasterSplit - yGarRear - 0.22), ceilingMm: 2440, floorFinish: 'tile' },
    { id: 'sp-wir', level: 1, name: 'WIR', category: 'study', x: r2(xEnsSplit + 0.08), y: r2(yGarRear + 0.12), widthM: r2(xGallery - xEnsSplit - 0.18), depthM: r2(yMasterSplit - yGarRear - 0.22), ceilingMm: 2440, floorFinish: 'carpet' },
    { id: 'sp-gallery', level: 1, name: 'Entry Gallery', category: 'corridor', x: r2(xGallery + 0.08), y: r2(yGarRear + 0.1), widthM: r2(xGarLeft - xGallery - 0.16), depthM: r2(yFront - yGarRear - 0.22), ceilingMm: 2740, floorFinish: 'oak' },
    { id: 'sp-garage', level: 1, name: 'Double Garage', category: 'garage', x: r2(xGarLeft + 0.14), y: r2(yGarRear + 0.14), widthM: r2(garW - 0.34), depthM: 5.7, ceilingMm: 2740, floorFinish: 'concrete' },
    { id: 'sp-wet', level: 1, name: 'Bath & WC', category: 'bathroom', x: r2(left + 0.22), y: r2(yWetSplit + 0.1), widthM: r2(xSpine - left - 0.32), depthM: r2(yGarRear - yWetSplit - 0.2), ceilingMm: 2440, floorFinish: 'tile' },
    { id: 'sp-laundry', level: 1, name: 'Laundry', category: 'laundry', x: r2(left + 0.22), y: r2(yLivingSplit + 0.1), widthM: r2(xSpine - left - 0.32), depthM: r2(yWetSplit - yLivingSplit - 0.2), ceilingMm: 2440, floorFinish: 'tile' },
    { id: 'sp-bed2', level: 1, name: 'Bedroom 2', category: 'bedroom', x: r2(left + 0.22), y: r2(yBed2Split + 0.12), widthM: r2(xSpine - left - 0.32), depthM: r2(yLivingSplit - yBed2Split - 0.22), ceilingMm: 2740, floorFinish: 'carpet' },
    { id: 'sp-bed3', level: 1, name: 'Bedroom 3', category: 'bedroom', x: r2(left + 0.22), y: r2(yRear + 0.22), widthM: r2(xSpine - left - 0.32), depthM: r2(yBed2Split - yRear - 0.32), ceilingMm: 2740, floorFinish: 'carpet' },
    { id: 'sp-alfresco', level: 1, name: 'UMR Alfresco', category: 'alfresco', x: r2(xSpine + 0.14), y: r2(yRear + 0.1), widthM: r2(left + fpW - xSpine - 0.28), depthM: r2(yAlfrescoWall - yRear - 0.18), ceilingMm: 2740, floorFinish: 'deck' },
    { id: 'sp-living', level: 1, name: 'North Living & Dining', category: 'living', x: r2(xSpine + 0.14), y: r2(yAlfrescoWall + 0.18), widthM: r2(left + fpW - xSpine - 0.36), depthM: r2(yLivingSplit - yAlfrescoWall - 0.2), ceilingMm: 2740, floorFinish: 'oak' },
    { id: 'sp-kitchen', level: 1, name: 'Kitchen & Butler’s', category: 'kitchen', x: r2(xSpine + 0.14), y: r2(yLivingSplit + 0.14), widthM: r2(left + fpW - xSpine - 0.36), depthM: r2(yGarRear - yLivingSplit - 0.28), ceilingMm: 2740, floorFinish: 'oak' },
  );

  // Considered architectural furniture, BIR/WIR joinery, kitchen bench, UMR alfresco & NCC wet-area clearances
  const eastW = left + fpW - xSpine;
  furniture.push(
    { id: 'f-m-bed', level: 1, kind: 'bed-king', x: r2(left + (xGallery - left) * 0.48), y: r2(yFront - 1.85), widthM: 1.9, depthM: 2.1, rotationDeg: 180 },
    { id: 'f-wir-join', level: 1, kind: 'wardrobe', x: r2(xEnsSplit + (xGallery - xEnsSplit) * 0.5), y: r2(yGarRear + 0.5), widthM: r2(Math.max(1.2, xGallery - xEnsSplit - 0.5)), depthM: 0.6, rotationDeg: 0 },
    { id: 'f-ens-shw', level: 1, kind: 'shower-hobless', x: r2(left + 0.9), y: r2(yGarRear + 0.85), widthM: 0.95, depthM: 1.15, rotationDeg: 0 },
    { id: 'f-ens-van', level: 1, kind: 'vanity', x: r2(left + 2.0), y: r2(yMasterSplit - 0.45), widthM: 1.35, depthM: 0.5, rotationDeg: 0 },
    { id: 'f-b2-bed', level: 1, kind: 'bed-queen', x: r2(left + 1.55), y: r2(yBed2Split + (yLivingSplit - yBed2Split) * 0.52), widthM: 1.6, depthM: 2.0, rotationDeg: 90 },
    { id: 'f-b2-bir', level: 1, kind: 'wardrobe', x: r2(left + (xSpine - left) * 0.58), y: r2(yLivingSplit - 0.45), widthM: 1.9, depthM: 0.6, rotationDeg: 0 },
    { id: 'f-b3-bed', level: 1, kind: 'bed-queen', x: r2(left + 1.55), y: r2(yRear + (yBed2Split - yRear) * 0.52), widthM: 1.6, depthM: 2.0, rotationDeg: 90 },
    { id: 'f-b3-bir', level: 1, kind: 'wardrobe', x: r2(left + (xSpine - left) * 0.58), y: r2(yBed2Split - 0.45), widthM: 1.9, depthM: 0.6, rotationDeg: 0 },
    { id: 'f-laundry', level: 1, kind: 'laundry-tub', x: r2(left + 1.6), y: r2(yLivingSplit + 0.52), widthM: 2.2, depthM: 0.62, rotationDeg: 0 },
    { id: 'f-bath', level: 1, kind: 'bath', x: r2(left + 1.15), y: r2(yWetSplit + 0.65), widthM: 1.65, depthM: 0.78, rotationDeg: 0 },
    { id: 'f-wc', level: 1, kind: 'wc-ncc', x: r2(xSpine - 0.9), y: r2(yGarRear - 0.95), widthM: 1.2, depthM: 1.55, rotationDeg: 0 },
    { id: 'f-vanity', level: 1, kind: 'vanity', x: r2(left + 1.25), y: r2(yGarRear - 0.45), widthM: 1.4, depthM: 0.52, rotationDeg: 0 },
    { id: 'f-island', level: 1, kind: 'kitchen-island', x: r2(xSpine + eastW * 0.44), y: r2(yGarRear - 2.0), widthM: Math.min(3.1, r2(eastW * 0.52)), depthM: 1.0, rotationDeg: 0 },
    { id: 'f-dining', level: 1, kind: 'dining', x: r2(xSpine + eastW * 0.34), y: r2(yLivingSplit - 1.15), widthM: 2.2, depthM: 1.05, rotationDeg: 0 },
    { id: 'f-sofa', level: 1, kind: 'sofa', x: r2(xSpine + eastW * 0.62), y: r2(yAlfrescoWall + 1.55), widthM: 2.8, depthM: 1.0, rotationDeg: 0 },
    { id: 'f-alfresco', level: 1, kind: 'alfresco-table', x: r2(xSpine + eastW * 0.52), y: r2(yRear + (yAlfrescoWall - yRear) * 0.5), widthM: 2.4, depthM: 1.1, rotationDeg: 0 },
    { id: 'f-car1', level: 1, kind: 'car', x: r2(xGarLeft + garW * 0.28), y: r2(yGarRear + 3.0), widthM: 1.95, depthM: 4.7, rotationDeg: 0 },
    ...(garW >= 4.8
      ? [{ id: 'f-car2', level: 1 as const, kind: 'car' as const, x: r2(xGarLeft + garW * 0.72), y: r2(yGarRear + 3.0), widthM: 1.95, depthM: 4.7, rotationDeg: 0 }]
      : []),
    { id: 'f-tree1', level: 1, kind: 'tree', x: r2(left + 1.7), y: 2.2, widthM: 2.9, depthM: 2.9, rotationDeg: 0 },
    { id: 'f-tree2', level: 1, kind: 'tree', x: r2(lot.widthM - right - 1.9), y: 2.5, widthM: 2.5, depthM: 2.5, rotationDeg: 0 },
  );

  return {
    typology: 'pavilion-4bed',
    dwellingCount: 1,
    storeys: 1,
    walls,
    openings,
    spaces,
    furniture,
    sectionCut: { yM: r2(yLivingSplit - 1.0), facing: 'rear', label: 'A' },
    roofType: 'hip',
    roofPitchDeg: Math.max(22, estate.rules.minRoofPitchDeg),
    roofColour,
    facadePalette: 'melbourne-brick',
    eaveOverhangMm: 450,
    drivewayWidthM: Math.min(4.6, estate.rules.maxDrivewayWidthM),
    cornerArticulationEnabled: true,
  };
}
