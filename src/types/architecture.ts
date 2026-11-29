import type {
  BushfireAttackLevel,
  FacadePaletteId,
  RoofColour,
  RoofType,
} from './homeDesign';

export type StudioTheme = 'paper' | 'graphite';

/**
 * Specialist lifecycle depth from Year 1 architecture studio to 30-year practice principal.
 */
export type LifecycleStage =
  | 'studio-y1'       // Concept massing, free sketching, white-card clay model, sun study
  | 'design-dev'      // Full free wall/opening/furniture CAD, live estate guidelines, dual-gate checks
  | 'documentation'   // Orthographic N/S/E/W elevations, Section A-A', Door/Window/Room schedules
  | 'principal';      // Townhome rows, FRL party walls, overlooking arcs, elemental QS costing, 4K render capture

export type TypologyPresetId =
  | 'pavilion-4bed'
  | 'narrow-courtyard-2st'
  | 'townhome-row-3unit'
  | 'duplex-side-by-side'
  | 'blank-site';

export type CadTool =
  | 'select'
  | 'wall'
  | 'door'
  | 'window'
  | 'furniture'
  | 'room'
  | 'measure'
  | 'section'
  | 'erase';

export type WallConstructionType =
  | 'external-brick'    // 240mm Brick veneer + 90mm stud
  | 'external-render'   // 220mm Hebel / rendered masonry
  | 'external-timber'   // 160mm Timber batten rainscreen
  | 'internal-stud'     // 110mm Timber/steel stud partition
  | 'party-fire-frl60'; // 190mm Acoustic / Fire FRL 60/60/60 inter-tenancy wall (townhomes/duplex)

export type OpeningKind =
  | 'entry-door'
  | 'internal-door'
  | 'cavity-slider'
  | 'alfresco-stacker'
  | 'garage-door'
  | 'window'
  | 'high-sill-window'
  | 'full-height-window';

export type FurnitureKind =
  | 'kitchen-island'
  | 'bed-king'
  | 'bed-queen'
  | 'sofa'
  | 'dining'
  | 'bath'
  | 'shower-hobless'
  | 'wc-ncc'
  | 'vanity'
  | 'wardrobe'
  | 'laundry-tub'
  | 'alfresco-table'
  | 'car'
  | 'stair'
  | 'tree';

export type FloorFinish = 'oak' | 'tile' | 'carpet' | 'concrete' | 'deck' | 'lawn';

export type RenderStyle =
  | 'pbr-daylight'
  | 'golden-dusk'
  | 'clay-model'
  | 'technical-envelope'
  | 'street-eye';

export type SolarSeason = 'winter-solstice' | 'equinox' | 'summer-solstice';

/** All coordinates are in METRES relative to lot origin:
 *  x = 0 (left boundary) .. lot.widthM (right boundary)
 *  y = 0 (rear boundary) .. lot.depthM (street frontage boundary)
 */
export interface WallNode {
  id: string;
  level: 1 | 2;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  thicknessMm: number;
  heightMm: number;
  wallType: WallConstructionType;
}

export interface OpeningNode {
  id: string;
  wallId: string;
  level: 1 | 2;
  kind: OpeningKind;
  /** Position ratio along wall from (x1,y1) -> (x2,y2), clamped 0.1..0.9 */
  offsetRatio: number;
  widthMm: number;
  heightMm: number;
  sillMm: number;
  clearOpeningMm: number;
  openablePct: number;
  swingDir: 1 | -1;
  tag: string;
}

export interface SpaceTagNode {
  id: string;
  level: 1 | 2;
  name: string;
  category:
    | 'living'
    | 'kitchen'
    | 'master'
    | 'bedroom'
    | 'bathroom'
    | 'wc'
    | 'garage'
    | 'alfresco'
    | 'study'
    | 'laundry'
    | 'corridor'
    | 'courtyard';
  x: number;
  y: number;
  widthM: number;
  depthM: number;
  ceilingMm: number;
  floorFinish: FloorFinish;
  unitIndex?: number; // For multi-dwelling townhomes / duplexes (Unit 1, 2, 3...)
}

export interface FurnitureNode {
  id: string;
  level: 1 | 2;
  kind: FurnitureKind;
  x: number;
  y: number;
  widthM: number;
  depthM: number;
  rotationDeg: number;
}

export interface SectionCutLine {
  yM: number; // Horizontal architectural section cut line A-A' across lot depth
  facing: 'rear' | 'street';
  label: string;
}

export interface CadLayerVisibility {
  walls: boolean;
  openings: boolean;
  furniture: boolean;
  dimensions: boolean;
  setbacks: boolean;
  easements: boolean;
  overlookingArcs: boolean;
  underlay: boolean;
}

export interface ArchitecturalScene {
  typology: TypologyPresetId;
  dwellingCount: number; // 1 for single home, 2 for duplex, 3+ for townhome row
  storeys: 1 | 2;
  walls: WallNode[];
  openings: OpeningNode[];
  spaces: SpaceTagNode[];
  furniture: FurnitureNode[];
  sectionCut: SectionCutLine;
  roofType: RoofType;
  roofPitchDeg: number;
  roofColour: RoofColour;
  facadePalette: FacadePaletteId;
  eaveOverhangMm: number;
  drivewayWidthM: number;
  cornerArticulationEnabled: boolean;
}

export interface ElementalQsLine {
  element: string;
  quantity: string;
  rateAud: string;
  subtotalAud: number;
}

export interface SceneMetricsSummary {
  actualFrontSetbackM: number;
  actualRearSetbackM: number;
  actualLeftSetbackM: number;
  actualRightSetbackM: number;
  footprintSqm: number;
  upperFloorSqm: number;
  totalGfaSqm: number;
  australianSquares: number;
  externalWallLengthM: number;
  internalWallLengthM: number;
  partyFireWallLengthM: number;
  totalGlazingSqm: number;
  openableVentSqm: number;
  habitableGlazingPct: number;
  ventilationOpenablePct: number;
  garageDoorWidthM: number;
  minGroundEntryDoorClearMm: number;
  minGroundInternalDoorClearMm: number;
  corridorMinWidthMm: number;
  hasHoblessShower: boolean;
  hasNccGroundWc: boolean;
  hasStair: boolean;
  upperOverlookingAlerts: number;
  minHabitableCeilingMm: number;
  qsBreakdown: ElementalQsLine[];
  totalQsCostAud: number;
}

export interface ArchitecturalDesignSnapshot {
  scene: ArchitecturalScene;
  balRating: BushfireAttackLevel;
}
