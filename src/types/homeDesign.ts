import type { FeatureCollection, Polygon } from 'geojson';
import type { AustralianState } from '../bridge/types';

export type LotFrontageType = 'standard' | 'corner' | 'zero-lot';

export type BushfireAttackLevel =
  | 'BAL-LOW'
  | 'BAL-12.5'
  | 'BAL-19'
  | 'BAL-29'
  | 'BAL-40'
  | 'BAL-FZ';

export type RoofType = 'hip' | 'gable' | 'skillion' | 'flat-parapet';

export type RoofColour =
  | 'Surfmist (Light)'
  | 'Shale Grey (Medium-Light)'
  | 'Woodland Grey (Medium-Dark)'
  | 'Monument (Dark)';

export type FacadePaletteId =
  | 'coastal-render'
  | 'melbourne-brick'
  | 'sandstone-cedar'
  | 'contemporary-charcoal';

export type RoomCategory =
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
  | 'corridor';

export interface LotGeometry {
  widthM: number;
  depthM: number;
  frontageType: LotFrontageType;
  orientationDeg: number; // 0 = North facing street, 180 = North facing rear backyard
  state: AustralianState;
  lga: string;
  address: string;
  parcelId: string;
  lat: number;
  lng: number;
  slopePct: number;
  balRating: BushfireAttackLevel;
  rearEasementM: number;
  sideEasementM: number;
  boundaryGeoJson?: FeatureCollection<Polygon>;
}

export interface EstateRuleClause {
  code: string;
  title: string;
  summary: string;
  category: 'setbacks' | 'garage' | 'facade' | 'roof' | 'site-cover' | 'open-space' | 'sustainability';
}

export interface EstateGuidelineRules {
  minFrontSetbackM: number;
  minSecondaryStreetSetbackM: number;
  minSideSetbackM: number;
  minRearSetbackM: number;
  garageSetbackBehindFacadeM: number;
  maxGarageFrontagePct: number;
  maxGarageWidthM: number;
  maxSiteCoveragePct: number;
  minPrivateOpenSpaceSqm: number;
  minDeepSoilPct: number;
  maxBuildingHeightM: number;
  zeroLotPermitted: boolean;
  cornerWrapAroundRequired: boolean;
  minRoofPitchDeg: number;
  prohibitDarkRoof: boolean;
  maxDrivewayWidthM: number;
  approvedMaterials: string[];
  clauses: EstateRuleClause[];
}

export type GuidelineProvenance =
  | 'Verified Curated Trading Profile'
  | 'Uploaded Official Estate Guideline PDF'
  | 'User-Edited Custom Rules';

export interface EstateGuidelineProfile {
  id: string;
  estateName: string;
  developer: string;
  suburb: string;
  lga: string;
  state: AustralianState;
  tradingStatus: 'Actively Trading' | 'New Release' | 'Custom Rulebook';
  typicalLotRange: string;
  defaultLotW: number;
  defaultLotD: number;
  lat: number;
  lng: number;
  provenance: GuidelineProvenance;
  lastVerified: string;
  sourceDocTitle: string;
  officialPortalHint: string;
  rules: EstateGuidelineRules;
}

export interface RoomNode {
  id: string;
  name: string;
  category: RoomCategory;
  level: 1 | 2;
  /** Offset in metres from left edge of dwelling footprint */
  xM: number;
  /** Offset in metres from rear edge of dwelling footprint */
  yM: number;
  widthM: number;
  depthM: number;
  ceilingMm: number;
}

export interface ImportedVectorLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  layer: string;
}

export interface ImportedAssetSummary {
  id: string;
  fileName: string;
  format: 'dxf' | 'dwg' | 'ifc' | 'pdf' | 'image' | 'geojson' | 'kml';
  fileSizeBytes: number;
  importedAt: string;
  entityCount: number;
  layers: string[];
  notes: string;
  /** Normalised vector segments in lot coordinate metres for 2D underlay */
  vectors?: ImportedVectorLine[];
  /** Optional rendered data URL for calibrated PDF/Image floor plan tracing */
  underlayDataUrl?: string;
  /** Optional native @pascal-app/core SceneGraph parsed via @pascal-app/ifc-converter */
  pascalSceneGraph?: unknown;
  opacity: number;
  visible: boolean;
}

export interface HomeDesignModel {
  storeys: 1 | 2;
  bedrooms: number;
  bathrooms: number;
  carSpaces: 1 | 2;
  ceilingHeightGroundMm: number;
  ceilingHeightUpperMm: number;
  roofType: RoofType;
  roofPitchDeg: number;
  roofColour: RoofColour;
  facadePalette: FacadePaletteId;
  frontSetbackM: number;
  sideLeftSetbackM: number;
  sideRightSetbackM: number;
  rearSetbackM: number;
  garageWidthM: number;
  garageDepthM: number;
  garageSetbackBehindFacadeM: number;
  drivewayWidthM: number;
  cornerArticulationEnabled: boolean;
  entryCorridorWidthMm: number;
  entryDoorClearWidthMm: number;
  internalDoorClearWidthMm: number;
  groundWcClearanceMm: number;
  stepFreeEntry: boolean;
  hoblessShower: boolean;
  reinforcedBathWalls: boolean;
  habitableGlazingPct: number;
  ventilationOpenablePct: number;
  rooms: RoomNode[];
}

export interface ComplianceCheckItem {
  id: string;
  gate: 'gate-1-estate' | 'gate-2-statutory';
  codeFamily: 'Estate DAP' | 'NCC 2022 Vol 2' | 'ABCB Livable Housing' | 'State Siting Code' | 'AS 3959 Bushfire';
  title: string;
  status: 'pass' | 'fail' | 'advisory';
  measured: string;
  required: string;
  clauseRef: string;
  remediationHint: string;
}

export interface ComplianceReport {
  stateCodeName: string;
  governingFrontSetbackM: number;
  governingSideSetbackM: number;
  governingRearSetbackM: number;
  governingMaxCoveragePct: number;
  governingMaxHeightM: number;
  lotAreaSqm: number;
  footprintSqm: number;
  totalGfaSqm: number;
  australianSquares: number;
  siteCoveragePct: number;
  privateOpenSpaceSqm: number;
  deepSoilPct: number;
  garageFrontagePct: number;
  estimatedHeightM: number;
  estimatedBuildCostAud: number;
  gate1Checks: ComplianceCheckItem[];
  gate2Checks: ComplianceCheckItem[];
  gate1PassCount: number;
  gate1FailCount: number;
  gate2PassCount: number;
  gate2FailCount: number;
  overallScorePct: number;
  readyForSubmission: boolean;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  provider?: 'cloud-ai' | 'deterministic-solver';
  proposedActionLabel?: string;
  proposedPatch?: Partial<HomeDesignModel>;
  applied?: boolean;
}

export interface SavedHomeProject {
  id: string;
  ownerId: string;
  idempotencyKey?: string;
  name: string;
  notes: string;
  lot: LotGeometry;
  estate: EstateGuidelineProfile;
  design: HomeDesignModel;
  scene?: import('./architecture').ArchitecturalScene;
  pascalSceneGraph?: unknown;
  importedAssetMeta?: Omit<
    ImportedAssetSummary,
    'underlayDataUrl' | 'vectors' | 'pascalSceneGraph'
  > | null;
  complianceSummary: {
    gfaSqm: number;
    squares: number;
    gate1Passed: boolean;
    gate2Passed: boolean;
    overallScorePct: number;
  };
  createdAt: string;
  updatedAt: string;
}
