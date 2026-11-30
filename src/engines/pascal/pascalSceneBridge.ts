import {
  type AnyNode,
  type AnyNodeId,
  BuildingNode,
  DoorNode,
  LevelNode,
  RoofNode,
  RoofSegmentNode,
  SiteNode,
  SlabNode,
  WallNode as PascalWallSchema,
  WindowNode,
  ZoneNode,
} from '@pascal-app/core';
import type { SceneGraph } from '@pascal-app/editor';
import type {
  ArchitecturalScene,
  OpeningNode as HomeLabOpening,
  SpaceTagNode,
  WallNode as HomeLabWall,
} from '../../types/architecture';
import type {
  EstateGuidelineProfile,
  FacadePaletteId,
  LotGeometry,
  RoofType,
} from '../../types/homeDesign';

function r3(n: number): number {
  return Number(n.toFixed(3));
}

function makePascalId(prefix: string, raw: string, index: number): string {
  const clean = raw.replace(/[^a-zA-Z0-9]/g, '').toLowerCase().slice(0, 12) || `n${index}`;
  return `${prefix}_${clean}${index.toString(36).padStart(2, '0')}`;
}

interface PaletteMaterialRefs {
  brick: string;
  render: string;
  timber: string;
  interior: string;
  party: string;
  roofTop: string;
}

const PALETTE_MATERIALS: Record<FacadePaletteId, PaletteMaterialRefs> = {
  'melbourne-brick': {
    brick: 'library:flooring-rusticbrick',
    render: 'library:concrete-stucco',
    timber: 'library:siding-lap-cedar',
    interior: 'library:preset-softwhite',
    party: 'library:concrete-plate',
    roofTop: 'library:roof-greyshingles',
  },
  'coastal-render': {
    brick: 'library:concrete-stucco',
    render: 'library:concrete-plaster',
    timber: 'library:siding-lap-cedar',
    interior: 'library:preset-white',
    party: 'library:concrete-plate',
    roofTop: 'library:roof-greyshingles',
  },
  'sandstone-cedar': {
    brick: 'library:flooring-wallstone1',
    render: 'library:preset-cream',
    timber: 'library:siding-lap-cedar',
    interior: 'library:preset-softwhite',
    party: 'library:concrete-plate',
    roofTop: 'library:roof-terracottatiles',
  },
  'contemporary-charcoal': {
    brick: 'library:flooring-agedbrick',
    render: 'library:siding-lap-gray',
    timber: 'library:siding-lap-cedar',
    interior: 'library:preset-softwhite',
    party: 'library:concrete-plate',
    roofTop: 'library:metal-steel',
  },
};

function mapFloorFinishRef(finish: SpaceTagNode['floorFinish']): string {
  switch (finish) {
    case 'oak':
      return 'library:wood-floorplank1';
    case 'tile':
      return 'library:flooring-tiles3';
    case 'carpet':
      return 'library:fabric-wool';
    case 'deck':
      return 'library:wood-finewood27';
    case 'concrete':
      return 'library:concrete-raw';
    default:
      return 'library:wood-floorplank1';
  }
}

function mapZoneColor(category: SpaceTagNode['category']): string {
  switch (category) {
    case 'living':
    case 'kitchen':
      return '#d9cbb3';
    case 'master':
    case 'bedroom':
      return '#cbd5e1';
    case 'bathroom':
    case 'laundry':
      return '#bae6fd';
    case 'garage':
      return '#d6d3d1';
    case 'alfresco':
      return '#bbf7d0';
    default:
      return '#e7e5e4';
  }
}

function mapRoofTypeToPascal(
  roofType: RoofType,
): 'hip' | 'gable' | 'shed' | 'flat' {
  switch (roofType) {
    case 'hip':
      return 'hip';
    case 'gable':
      return 'gable';
    case 'skillion':
      return 'shed';
    case 'flat-parapet':
      return 'flat';
  }
}

/**
 * Compiles any HomeLab. DA architectural preset or edited scene into a 100%
 * schema-validated `@pascal-app/core` 1.1.6 `SceneGraph` (Site -> Building ->
 * Level(s) -> Walls/Doors/Windows/Slabs/Zones/Roof) ready for `@pascal-app/editor`.
 */
export function compileArchitecturalSceneToPascal(
  scene: ArchitecturalScene,
  lot: LotGeometry,
  estate: EstateGuidelineProfile,
  projectName = 'HomeLab Residence',
): SceneGraph {
  const nodes: Record<string, AnyNode> = {};
  const halfW = lot.widthM / 2;
  const halfD = lot.depthM / 2;
  const toX = (mx: number) => r3(mx - halfW);
  const toZ = (my: number) => r3(my - halfD);
  const pal = PALETTE_MATERIALS[scene.facadePalette] ?? PALETTE_MATERIALS['melbourne-brick'];

  const siteId = 'site_homelabau01' as AnyNodeId;
  const buildingId = 'building_homelab01' as AnyNodeId;

  const hasLevel2 =
    scene.storeys === 2 || scene.walls.some((w) => w.level === 2);
  const levelIds: Record<1 | 2, AnyNodeId> = {
    1: 'level_ground01' as AnyNodeId,
    2: 'level_upper02' as AnyNodeId,
  };

  const levelChildren: Record<1 | 2, string[]> = { 1: [], 2: [] };
  const wallIdMap = new Map<string, AnyNodeId>();
  const wallLengthMap = new Map<string, number>();
  const wallChildMap = new Map<string, string[]>();

  // 1. Pre-register walls so hosted doors/windows link cleanly
  scene.walls.forEach((w, idx) => {
    const pid = makePascalId('wall', w.id, idx) as AnyNodeId;
    wallIdMap.set(w.id, pid);
    wallLengthMap.set(w.id, Math.max(0.25, Math.hypot(w.x2 - w.x1, w.y2 - w.y1)));
    wallChildMap.set(w.id, []);
  });

  // 2. Compile Doors & Windows as hosted wall children with exact Pascal [u, v, 0] coords
  scene.openings.forEach((op, idx) => {
    const hostWallId = wallIdMap.get(op.wallId);
    const wallLen = wallLengthMap.get(op.wallId);
    if (!hostWallId || !wallLen) return;

    const widthM = r3(Math.min(wallLen - 0.16, Math.max(0.45, op.widthMm / 1000)));
    const heightM = r3(Math.max(0.4, Math.min(2.65, op.heightMm / 1000)));
    const sillM = r3(Math.max(0, op.sillMm / 1000));
    const uMin = widthM / 2 + 0.08;
    const uMax = Math.max(uMin, wallLen - widthM / 2 - 0.08);
    const u = r3(Math.max(uMin, Math.min(uMax, op.offsetRatio * wallLen)));
    const vCenter = r3(sillM + heightM / 2);

    const isDoor =
      op.kind === 'entry-door' ||
      op.kind === 'internal-door' ||
      op.kind === 'cavity-slider' ||
      op.kind === 'garage-door' ||
      op.kind === 'alfresco-stacker';

    if (isDoor) {
      const doorId = makePascalId('door', op.id, idx) as AnyNodeId;
      const isGarage = op.kind === 'garage-door';
      const doorType = isGarage
        ? 'garage-sectional'
        : op.kind === 'alfresco-stacker'
          ? 'sliding'
          : op.kind === 'cavity-slider'
            ? 'pocket'
            : 'hinged';
      const doorNode = DoorNode.parse({
        id: doorId,
        name: op.tag || op.kind,
        parentId: hostWallId,
        wallId: hostWallId,
        mark: op.tag.slice(0, 16),
        width: widthM,
        height: heightM,
        position: [u, r3(heightM / 2), 0],
        category: isGarage ? 'garage' : 'interior',
        doorType,
        ...(op.kind === 'alfresco-stacker' ? { slidingStyle: 'patio' as const } : {}),
        metadata: {
          homelabOpeningKind: op.kind,
          clearOpeningMm: op.clearOpeningMm,
          openablePct: op.openablePct,
          tag: op.tag,
        },
      });
      nodes[doorNode.id] = doorNode as unknown as AnyNode;
      wallChildMap.get(op.wallId)?.push(doorNode.id);
    } else {
      const winId = makePascalId('window', op.id, idx) as AnyNodeId;
      const winNode = WindowNode.parse({
        id: winId,
        name: op.tag || op.kind,
        parentId: hostWallId,
        wallId: hostWallId,
        mark: op.tag.slice(0, 16),
        width: widthM,
        height: heightM,
        position: [u, vCenter, 0],
        windowType: op.kind === 'high-sill-window' ? 'awning' : 'sliding',
        metadata: {
          homelabOpeningKind: op.kind,
          sillMm: op.sillMm,
          clearOpeningMm: op.clearOpeningMm,
          openablePct: op.openablePct,
          tag: op.tag,
        },
      });
      nodes[winNode.id] = winNode as unknown as AnyNode;
      wallChildMap.get(op.wallId)?.push(winNode.id);
    }
  });

  // 3. Emit WallNodes per level with Australian material slots
  const levelBounds: Partial<
    Record<1 | 2, { minX: number; maxX: number; minZ: number; maxZ: number; maxH: number }>
  > = {};

  scene.walls.forEach((w) => {
    const pid = wallIdMap.get(w.id);
    if (!pid) return;
    const lvl: 1 | 2 = w.level === 2 && hasLevel2 ? 2 : 1;
    const x1 = toX(w.x1);
    const z1 = toZ(w.y1);
    const x2 = toX(w.x2);
    const z2 = toZ(w.y2);
    const hM = r3(Math.max(2.1, w.heightMm / 1000));
    const thickM = r3(Math.max(0.09, Math.min(0.4, w.thicknessMm / 1000)));

    const b = levelBounds[lvl] ?? {
      minX: Infinity,
      maxX: -Infinity,
      minZ: Infinity,
      maxZ: -Infinity,
      maxH: 2.7,
    };
    b.minX = Math.min(b.minX, x1, x2);
    b.maxX = Math.max(b.maxX, x1, x2);
    b.minZ = Math.min(b.minZ, z1, z2);
    b.maxZ = Math.max(b.maxZ, z1, z2);
    b.maxH = Math.max(b.maxH, hM);
    levelBounds[lvl] = b;

    const extFinish =
      w.wallType === 'external-brick'
        ? pal.brick
        : w.wallType === 'external-timber'
          ? pal.timber
          : w.wallType === 'party-fire-frl60'
            ? pal.party
            : w.wallType === 'internal-stud'
              ? pal.interior
              : pal.render;

    const wallNode = PascalWallSchema.parse({
      id: pid,
      name: w.wallType === 'party-fire-frl60' ? 'FRL 60/60/60 Party Wall' : w.id,
      parentId: levelIds[lvl],
      start: [x1, z1],
      end: [x2, z2],
      height: hM,
      thickness: thickM,
      children: wallChildMap.get(w.id) ?? [],
      slots: {
        a: w.wallType === 'internal-stud' ? pal.interior : extFinish,
        b: w.wallType === 'internal-stud' ? pal.interior : pal.interior,
      },
      metadata: {
        homelabWallType: w.wallType,
        homelabWallId: w.id,
      },
    });
    nodes[wallNode.id] = wallNode as unknown as AnyNode;
    levelChildren[lvl].push(wallNode.id);
  });

  // 4. Emit Floor Slabs per active level
  ([1, 2] as const).forEach((lvl) => {
    const b = levelBounds[lvl];
    if (!b || !Number.isFinite(b.minX)) return;
    const slabId = (lvl === 1 ? 'slab_ground01' : 'slab_upper02') as AnyNodeId;
    const slabNode = SlabNode.parse({
      id: slabId,
      name: lvl === 1 ? 'Ground Waffle Raft Slab' : 'Upper Suspended Floor',
      parentId: levelIds[lvl],
      polygon: [
        [r3(b.minX), r3(b.minZ)],
        [r3(b.maxX), r3(b.minZ)],
        [r3(b.maxX), r3(b.maxZ)],
        [r3(b.minX), r3(b.maxZ)],
      ],
      elevation: lvl === 1 ? 0.24 : 0.05,
      thickness: lvl === 1 ? 0.24 : 0.28,
      slots: {
        surface: 'library:wood-floorplank1',
      },
    });
    nodes[slabNode.id] = slabNode as unknown as AnyNode;
    levelChildren[lvl].push(slabNode.id);
  });

  // 5. Emit Room Zones (with Alfresco marked as outdoor deck!)
  scene.spaces.forEach((sp, idx) => {
    const lvl: 1 | 2 = sp.level === 2 && hasLevel2 ? 2 : 1;
    const x1 = toX(sp.x);
    const z1 = toZ(sp.y);
    const x2 = toX(sp.x + sp.widthM);
    const z2 = toZ(sp.y + sp.depthM);
    const zId = makePascalId('zone', sp.id, idx) as AnyNodeId;
    const zoneNode = ZoneNode.parse({
      id: zId,
      name: sp.name,
      parentId: levelIds[lvl],
      polygon: [
        [x1, z1],
        [x2, z1],
        [x2, z2],
        [x1, z2],
      ],
      color: mapZoneColor(sp.category),
      ...(sp.category === 'alfresco' ? { roomType: 'deck' as const } : {}),
      floor: {
        finish: mapFloorFinishRef(sp.floorFinish),
      },
      metadata: {
        homelabCategory: sp.category,
        homelabFloorFinish: sp.floorFinish,
        ceilingMm: sp.ceilingMm,
        unitIndex: sp.unitIndex,
      },
    });
    nodes[zoneNode.id] = zoneNode as unknown as AnyNode;
    levelChildren[lvl].push(zoneNode.id);
  });

  // 6. Emit Roof seated cleanly on the top wall plate (support: walls)
  const topLvl: 1 | 2 = hasLevel2 && levelBounds[2] ? 2 : 1;
  const topB = levelBounds[topLvl];
  if (topB && Number.isFinite(topB.minX)) {
    const eaveM =
      scene.roofType === 'flat-parapet'
        ? 0.14
        : Math.max(0.3, scene.eaveOverhangMm / 1000);
    const roofW = r3(Math.max(2.0, topB.maxX - topB.minX + eaveM * 2));
    const roofD = r3(Math.max(2.0, topB.maxZ - topB.minZ + eaveM * 2));
    const cx = r3((topB.minX + topB.maxX) / 2);
    const cz = r3((topB.minZ + topB.maxZ) / 2);
    const pitchRad = (scene.roofPitchDeg * Math.PI) / 180;
    const roofH =
      scene.roofType === 'flat-parapet'
        ? 0.48
        : r3(Math.max(0.65, Math.min(2.6, (Math.min(roofW, roofD) / 2) * Math.tan(pitchRad))));
    const topWallPlateY = r3((topLvl === 1 ? 0.24 : 0.05) + topB.maxH);

    const roofId = 'roof_homelab01' as AnyNodeId;
    const segId = 'rseg_homelab01' as AnyNodeId;

    const segNode = RoofSegmentNode.parse({
      id: segId,
      name: `${scene.roofType.toUpperCase()} Roof`,
      parentId: roofId,
      roofType: mapRoofTypeToPascal(scene.roofType),
      width: roofW,
      depth: roofD,
      roofHeight: roofH,
      topMaterialPreset: pal.roofTop,
    });
    const roofNode = RoofNode.parse({
      id: roofId,
      name: 'Main Roof',
      parentId: levelIds[topLvl],
      support: { kind: 'walls' as const },
      position: [cx, topWallPlateY, cz],
      topMaterialPreset: pal.roofTop,
      children: [segNode.id],
    });
    nodes[segNode.id] = segNode as unknown as AnyNode;
    nodes[roofNode.id] = roofNode as unknown as AnyNode;
    levelChildren[topLvl].push(roofNode.id);
  }

  // 7. Emit Levels, Building & Site
  const activeLevelIds: AnyNodeId[] = [levelIds[1]];
  const groundLevel = LevelNode.parse({
    id: levelIds[1],
    name: 'Ground Floor (L1)',
    level: 0,
    parentId: buildingId,
    children: levelChildren[1],
  });
  nodes[groundLevel.id] = groundLevel as unknown as AnyNode;

  if (hasLevel2) {
    activeLevelIds.push(levelIds[2]);
    const upperLevel = LevelNode.parse({
      id: levelIds[2],
      name: 'Upper Floor (L2)',
      level: 1,
      parentId: buildingId,
      children: levelChildren[2],
    });
    nodes[upperLevel.id] = upperLevel as unknown as AnyNode;
  }

  const buildingNode = BuildingNode.parse({
    id: buildingId,
    name: projectName,
    parentId: siteId,
    groundLevelId: groundLevel.id,
    children: activeLevelIds,
  });
  nodes[buildingNode.id] = buildingNode as unknown as AnyNode;

  const siteNode = SiteNode.parse({
    id: siteId,
    name: `${estate.estateName} (${lot.state})`,
    polygon: {
      type: 'polygon',
      points: [
        [r3(-halfW), r3(-halfD)],
        [r3(halfW), r3(-halfD)],
        [r3(halfW), r3(halfD)],
        [r3(-halfW), r3(halfD)],
      ],
    },
    setbacks: {
      front: estate.rules.minFrontSetbackM,
      rear: Math.max(estate.rules.minRearSetbackM, lot.rearEasementM),
      side: estate.rules.minSideSetbackM,
    },
    frontEdge: 2,
    northRotation: (lot.orientationDeg * Math.PI) / 180,
    showGround: true,
    camera: {
      position: [
        r3(Math.max(13, lot.widthM * 0.92)),
        r3(Math.max(11, lot.widthM * 0.72)),
        r3(Math.max(18, lot.depthM * 0.68)),
      ],
      target: [0, hasLevel2 ? 2.6 : 1.5, 1.0],
      mode: 'perspective',
    },
    children: [buildingNode.id],
    metadata: {
      homelabLotWidthM: lot.widthM,
      homelabLotDepthM: lot.depthM,
      homelabEstateId: estate.id,
      homelabState: lot.state,
    },
  });
  nodes[siteNode.id] = siteNode as unknown as AnyNode;

  return {
    nodes: nodes as Record<AnyNodeId, AnyNode>,
    rootNodeIds: [siteNode.id],
  };
}

function guessWallType(node: Record<string, unknown>): HomeLabWall['wallType'] {
  const meta = (node.metadata as Record<string, unknown> | undefined) ?? {};
  const saved = meta.homelabWallType;
  if (
    saved === 'external-brick' ||
    saved === 'external-render' ||
    saved === 'external-timber' ||
    saved === 'internal-stud' ||
    saved === 'party-fire-frl60'
  ) {
    return saved;
  }
  const thick = typeof node.thickness === 'number' ? node.thickness : 0.2;
  const name = typeof node.name === 'string' ? node.name.toLowerCase() : '';
  if (name.includes('party') || name.includes('frl')) return 'party-fire-frl60';
  if (thick <= 0.14) return 'internal-stud';
  return 'external-brick';
}

function guessSpaceCategory(name: string, meta?: Record<string, unknown>): SpaceTagNode['category'] {
  const saved = meta?.homelabCategory;
  if (
    saved === 'living' ||
    saved === 'kitchen' ||
    saved === 'bedroom' ||
    saved === 'master' ||
    saved === 'bathroom' ||
    saved === 'garage' ||
    saved === 'alfresco' ||
    saved === 'laundry' ||
    saved === 'study' ||
    saved === 'corridor'
  ) {
    return saved;
  }
  const lower = name.toLowerCase();
  if (lower.includes('master')) return 'master';
  if (lower.includes('bed')) return 'bedroom';
  if (lower.includes('kitchen') || lower.includes('pantry')) return 'kitchen';
  if (lower.includes('bath') || lower.includes('ensuite') || lower.includes('wc')) return 'bathroom';
  if (lower.includes('laundry')) return 'laundry';
  if (lower.includes('garage')) return 'garage';
  if (lower.includes('alfresco') || lower.includes('deck') || lower.includes('porch')) return 'alfresco';
  if (lower.includes('hall') || lower.includes('gallery') || lower.includes('corridor')) return 'corridor';
  if (lower.includes('study') || lower.includes('wir')) return 'study';
  return 'living';
}

/**
 * Extracts live parametric geometry from `@pascal-app/core`'s `SceneGraph`
 * back into HomeLab. DA's `ArchitecturalScene` so Dual-Gate compliance,
 * Elevations, Section A-A', Schedules, Elemental QS, and 4-Sheet A3 PDFs stay
 * 100% synchronized with every 2D/3D edit or OpenBIM IFC import in Pascal.
 */
export function extractArchitecturalSceneFromPascal(
  graph: SceneGraph,
  lot: LotGeometry,
  fallback: ArchitecturalScene,
): ArchitecturalScene {
  const allNodes = Object.values(graph.nodes ?? {}) as Array<Record<string, unknown>>;
  const halfW = lot.widthM / 2;
  const halfD = lot.depthM / 2;
  const toMx = (px: number) => r3(px + halfW);
  const toMy = (pz: number) => r3(pz + halfD);

  // Map levelId -> 1 | 2
  const levelMap = new Map<string, 1 | 2>();
  const levelNodes = allNodes
    .filter((n) => n.type === 'level')
    .toSorted((a, b) => Number(a.level ?? 0) - Number(b.level ?? 0));
  levelNodes.forEach((lvl, idx) => {
    const id = String(lvl.id ?? '');
    levelMap.set(id, idx === 0 ? 1 : 2);
  });

  const walls: HomeLabWall[] = [];
  const wallLengthById = new Map<string, number>();
  const wallLevelById = new Map<string, 1 | 2>();

  for (const n of allNodes) {
    if (n.type !== 'wall') continue;
    const start = Array.isArray(n.start) ? n.start : null;
    const end = Array.isArray(n.end) ? n.end : null;
    if (!start || !end) continue;
    const id = String(n.id);
    const parentId = String(n.parentId ?? '');
    const level: 1 | 2 = levelMap.get(parentId) ?? 1;
    const x1 = toMx(Number(start[0] ?? 0));
    const y1 = toMy(Number(start[1] ?? 0));
    const x2 = toMx(Number(end[0] ?? 0));
    const y2 = toMy(Number(end[1] ?? 0));
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (len < 0.05) continue;

    wallLengthById.set(id, len);
    wallLevelById.set(id, level);
    walls.push({
      id,
      level,
      x1,
      y1,
      x2,
      y2,
      thicknessMm: Math.round(Number(n.thickness ?? 0.2) * 1000),
      heightMm: Math.round(Number(n.height ?? 2.74) * 1000),
      wallType: guessWallType(n),
    });
  }

  // If the Pascal scene is completely empty (no walls yet), preserve fallback metadata safely
  if (walls.length === 0) {
    return {
      ...fallback,
      walls: [],
      openings: [],
      spaces: [],
    };
  }

  const openings: HomeLabOpening[] = [];
  let doorIdx = 1;
  let winIdx = 1;

  for (const n of allNodes) {
    if (n.type !== 'door' && n.type !== 'window') continue;
    const wallId = String(n.wallId ?? n.parentId ?? '');
    const wallLen = wallLengthById.get(wallId);
    if (!wallLen) continue;
    const level = wallLevelById.get(wallId) ?? 1;
    const pos = Array.isArray(n.position) ? n.position : [wallLen / 2, 1.05, 0];
    const widthM = Math.max(0.4, Number(n.width ?? 0.9));
    const heightM = Math.max(0.4, Number(n.height ?? 2.1));
    const u = Number(pos[0] ?? wallLen / 2);
    const vCenter = Number(pos[1] ?? heightM / 2);
    const sillM = Math.max(0, vCenter - heightM / 2);
    const offsetRatio = r3(Math.max(0.05, Math.min(0.95, u / wallLen)));
    const meta = (n.metadata as Record<string, unknown> | undefined) ?? {};
    const mark = typeof n.mark === 'string' && n.mark.trim() ? n.mark.trim() : '';

    if (n.type === 'door') {
      const cat = String(n.category ?? 'interior');
      const dType = String(n.doorType ?? 'hinged');
      const savedKind = meta.homelabOpeningKind;
      const kind: HomeLabOpening['kind'] =
        savedKind === 'entry-door' ||
        savedKind === 'internal-door' ||
        savedKind === 'cavity-slider' ||
        savedKind === 'garage-door' ||
        savedKind === 'alfresco-stacker'
          ? savedKind
          : cat === 'garage' || dType.startsWith('garage')
            ? 'garage-door'
            : dType === 'sliding' && widthM >= 2.2
              ? 'alfresco-stacker'
              : dType === 'pocket'
                ? 'cavity-slider'
                : widthM >= 0.92
                  ? 'entry-door'
                  : 'internal-door';
      const widthMm = Math.round(widthM * 1000);
      const tag = mark || (kind === 'garage-door' ? `G${doorIdx}` : `D${doorIdx}`);
      doorIdx += 1;
      openings.push({
        id: String(n.id),
        wallId,
        level,
        kind,
        offsetRatio,
        widthMm,
        heightMm: Math.round(heightM * 1000),
        sillMm: 0,
        clearOpeningMm:
          typeof meta.clearOpeningMm === 'number'
            ? meta.clearOpeningMm
            : Math.max(760, widthMm - 50),
        openablePct: kind === 'alfresco-stacker' ? 55 : 100,
        swingDir: 1,
        tag,
      });
    } else {
      const sillMm = Math.round(sillM * 1000);
      const kind: HomeLabOpening['kind'] =
        sillMm >= 1600
          ? 'high-sill-window'
          : heightM >= 2.0
            ? 'full-height-window'
            : 'window';
      const widthMm = Math.round(widthM * 1000);
      const tag = mark || `W${winIdx}`;
      winIdx += 1;
      openings.push({
        id: String(n.id),
        wallId,
        level,
        kind,
        offsetRatio,
        widthMm,
        heightMm: Math.round(heightM * 1000),
        sillMm,
        clearOpeningMm: Math.round(widthMm * 0.5),
        openablePct:
          typeof meta.openablePct === 'number' ? meta.openablePct : 55,
        swingDir: 1,
        tag,
      });
    }
  }

  const spaces: SpaceTagNode[] = [];
  for (const n of allNodes) {
    if (n.type !== 'zone') continue;
    const poly = Array.isArray(n.polygon) ? (n.polygon as Array<[number, number]>) : [];
    if (poly.length < 3) continue;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const pt of poly) {
      minX = Math.min(minX, Number(pt[0]));
      maxX = Math.max(maxX, Number(pt[0]));
      minZ = Math.min(minZ, Number(pt[1]));
      maxZ = Math.max(maxZ, Number(pt[1]));
    }
    const wM = r3(maxX - minX);
    const dM = r3(maxZ - minZ);
    if (wM < 0.4 || dM < 0.4) continue;
    const meta = (n.metadata as Record<string, unknown> | undefined) ?? {};
    const name = String(n.name ?? 'Room');
    const category = guessSpaceCategory(name, meta);
    const finishRaw = meta.homelabFloorFinish;
    const floorFinish: SpaceTagNode['floorFinish'] =
      finishRaw === 'oak' ||
      finishRaw === 'tile' ||
      finishRaw === 'carpet' ||
      finishRaw === 'concrete' ||
      finishRaw === 'deck'
        ? finishRaw
        : category === 'garage'
          ? 'concrete'
          : category === 'alfresco'
            ? 'deck'
            : category === 'bathroom' || category === 'laundry'
              ? 'tile'
              : category === 'bedroom' || category === 'master'
                ? 'carpet'
                : 'oak';

    spaces.push({
      id: String(n.id),
      level: levelMap.get(String(n.parentId ?? '')) ?? 1,
      name,
      category,
      x: toMx(minX),
      y: toMy(minZ),
      widthM: wM,
      depthM: dM,
      ceilingMm: typeof meta.ceilingMm === 'number' ? meta.ceilingMm : 2740,
      floorFinish,
      unitIndex: typeof meta.unitIndex === 'number' ? meta.unitIndex : undefined,
    });
  }

  // Detect storeys and roof type from Pascal RoofSegmentNodes if present
  const storeys: 1 | 2 = walls.some((w) => w.level === 2) ? 2 : 1;
  let roofType = fallback.roofType;
  const rseg = allNodes.find((n) => n.type === 'roof-segment');
  if (rseg && typeof rseg.roofType === 'string') {
    if (rseg.roofType === 'hip') roofType = 'hip';
    else if (rseg.roofType === 'gable') roofType = 'gable';
    else if (rseg.roofType === 'shed') roofType = 'skillion';
    else if (rseg.roofType === 'flat') roofType = 'flat-parapet';
  }

  const partyWalls = walls.filter((w) => w.wallType === 'party-fire-frl60' && w.level === 1);
  const dwellingCount = Math.max(fallback.dwellingCount, partyWalls.length > 0 ? partyWalls.length + 1 : 1);

  return {
    ...fallback,
    storeys,
    dwellingCount,
    roofType,
    walls,
    openings,
    spaces: spaces.length > 0 ? spaces : fallback.spaces,
  };
}
