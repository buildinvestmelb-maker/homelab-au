import { describe, expect, it } from 'vitest';
import { AUSTRALIAN_STATES, getMga2020FromLng } from '../src/bridge/types';
import {
  getOrCreateGuestSession,
  getPrivateProjectById,
  listUserProjects,
  loadWorkspaceDraft,
  saveUserProjectIdempotent,
  saveWorkspaceDraft,
  signUpAccount,
} from '../src/data/cloudHomeStore';
import { ACTIVE_TRADING_ESTATES, getEstatesForState } from '../src/data/tradingEstates';
import { buildArchitecturalPreset } from '../src/engines/cad/architecturalPresets';
import { solveThreeArchitecturalOptions } from '../src/engines/cad/generativeLotSolver';
import {
  computeSceneMetrics,
  convertDxfVectorsToWalls,
  syncSceneToComplianceModel,
} from '../src/engines/cad/geometryQueries';
import {
  detectClosedRoomsFromWalls,
  getResCodeB17MaxHeightAtSetback,
  getResCodeB17ProfilePoints,
} from '../src/engines/cad/spatialBimEngine';
import {
  createInitialDesignForEstate,
  evaluateDualGateCompliance,
  getStateStatutoryCode,
  solveComplianceAutoFix,
  validateEmailInput,
  validateLotBounds,
  validateProjectNameInput,
} from '../src/engines/compliance/dualGateEngine';
import {
  PRE_CERTIFICATION_DISCLAIMER,
  buildAreaCostCsv,
  buildLayeredMetricDxf,
  buildOpenBimIfc4,
} from '../src/engines/export/exportEngine';
import { parseEstateGuidelineText } from '../src/engines/guidelines/guidelineParser';
import {
  parseDxfContent,
  parseGeoJsonOrKml,
  parseIfcContent,
  validateImportFile,
} from '../src/engines/import/importEngine';
import type { WallNode } from '../src/types/architecture';
import type { LotGeometry } from '../src/types/homeDesign';

function makeLot(state: LotGeometry['state'], w = 14, d = 32): LotGeometry {
  return {
    widthM: w,
    depthM: d,
    frontageType: 'standard',
    orientationDeg: 180,
    state,
    lga: 'Test Council',
    address: `12 Sample St, ${state}`,
    parcelId: 'Lot 101',
    lat: -37.72,
    lng: 144.66,
    slopePct: 1,
    balRating: 'BAL-LOW',
    rearEasementM: 2.0,
    sideEasementM: 0,
  };
}

describe('HomeLab. DA — BIM/CAD Free-Design Scene Graph, Townhomes & Elemental QS', () => {
  it('builds architect-considered Pavilion and 3-Unit Townhome presets with FRL 60/60/60 party walls & Elemental QS', () => {
    const woodlea = ACTIVE_TRADING_ESTATES[0];
    const lotHome = makeLot('VIC', 14, 32);
    const homeScene = buildArchitecturalPreset('pavilion-4bed', lotHome, woodlea);
    const homeMetrics = computeSceneMetrics(lotHome, homeScene);
    expect(homeScene.walls.length).toBeGreaterThanOrEqual(12);
    expect(homeScene.openings.length).toBeGreaterThanOrEqual(8);
    expect(homeMetrics.totalGfaSqm).toBeGreaterThan(150);
    expect(homeMetrics.totalQsCostAud).toBeGreaterThan(250000);
    expect(homeMetrics.qsBreakdown.length).toBeGreaterThanOrEqual(6);

    // 3-Unit Townhome Row
    const lotTh = makeLot('VIC', 18, 32);
    const thScene = buildArchitecturalPreset('townhome-row-3unit', lotTh, woodlea);
    const thMetrics = computeSceneMetrics(lotTh, thScene);
    expect(thScene.dwellingCount).toBe(3);
    expect(thScene.storeys).toBe(2);
    expect(thMetrics.partyFireWallLengthM).toBeGreaterThan(30);
    expect(thMetrics.upperOverlookingAlerts).toBe(0); // Rear upper windows default to 1700mm privacy sill!

    // Lowering a rear upper-floor sill below 1700mm triggers Clause 55 overlooking alert
    const breachedTh = {
      ...thScene,
      openings: thScene.openings.map((o) =>
        o.level === 2 && o.kind === 'high-sill-window' ? { ...o, sillMm: 900 } : o,
      ),
    };
    expect(computeSceneMetrics(lotTh, breachedTh).upperOverlookingAlerts).toBeGreaterThanOrEqual(1);
  });

  it('converts imported DXF vector segments directly into editable parametric WallNodes', () => {
    const walls = convertDxfVectorsToWalls([
      { x1: 1, y1: 4, x2: 13, y2: 4, layer: 'WALLS' },
      { x1: 6, y1: 4, x2: 6, y2: 18, layer: 'INTERNAL' },
      { x1: 9, y1: 4, x2: 9, y2: 18, layer: 'PARTY_FIRE' },
    ]);
    expect(walls).toHaveLength(3);
    expect(walls[0].wallType).toBe('external-brick');
    expect(walls[1].wallType).toBe('internal-stud');
    expect(walls[2].wallType).toBe('party-fire-frl60');
  });

  it('syncs live BIM scene measurements cleanly into Dual-Gate compliance evaluation', () => {
    const woodlea = ACTIVE_TRADING_ESTATES[0];
    const lot = makeLot('VIC', 14, 32);
    const scene = buildArchitecturalPreset('pavilion-4bed', lot, woodlea);
    const base = createInitialDesignForEstate(woodlea, lot);
    const synced = syncSceneToComplianceModel(base, lot, scene);
    const report = evaluateDualGateCompliance(lot, woodlea, synced);
    expect(report.gate1FailCount).toBe(0);
    expect(report.gate2FailCount).toBe(0);
    expect(report.readyForSubmission).toBe(true);
  });

  it('detects closed room polygons and exact areas from free-drawn T-junction wall graphs', () => {
    const walls: WallNode[] = [
      { id: 'w1', level: 1, x1: 1, y1: 5, x2: 11, y2: 5, thicknessMm: 240, heightMm: 2740, wallType: 'external-brick' },
      { id: 'w2', level: 1, x1: 11, y1: 5, x2: 11, y2: 13, thicknessMm: 240, heightMm: 2740, wallType: 'external-brick' },
      { id: 'w3', level: 1, x1: 11, y1: 13, x2: 1, y2: 13, thicknessMm: 240, heightMm: 2740, wallType: 'external-brick' },
      { id: 'w4', level: 1, x1: 1, y1: 13, x2: 1, y2: 5, thicknessMm: 240, heightMm: 2740, wallType: 'external-brick' },
      // T-junction internal partition splitting 10m x 8m into 4m x 8m (32m2) + 6m x 8m (48m2)
      { id: 'w5', level: 1, x1: 5, y1: 5, x2: 5, y2: 13, thicknessMm: 110, heightMm: 2740, wallType: 'internal-stud' },
    ];
    const rooms = detectClosedRoomsFromWalls(walls, 1);
    expect(rooms).toHaveLength(2);
    const areas = rooms.map((r) => r.areaSqm).toSorted((a, b) => a - b);
    expect(areas[0]).toBeCloseTo(32, 0);
    expect(areas[1]).toBeCloseTo(48, 0);
  });

  it('computes Victorian ResCode B17 daylight envelope profile and guarantees 100% Dual-Gate PASS across all 3 Lot Solver options on narrow, standard, wide, and corner lots', () => {
    expect(getResCodeB17MaxHeightAtSetback(1.0, 1.0, 9.0)).toBeCloseTo(3.6, 1);
    expect(getResCodeB17MaxHeightAtSetback(1.99, 1.0, 9.0)).toBeCloseTo(6.9, 1);
    const prof = getResCodeB17ProfilePoints(1.0, 8.5);
    expect(prof.length).toBeGreaterThanOrEqual(4);

    const woodlea = ACTIVE_TRADING_ESTATES[0];
    const testLots: LotGeometry[] = [
      makeLot('VIC', 10.5, 28),
      makeLot('VIC', 14, 32),
      makeLot('VIC', 18, 32),
      { ...makeLot('VIC', 16, 32), frontageType: 'corner' },
    ];

    for (const testLot of testLots) {
      const options = solveThreeArchitecturalOptions(testLot, woodlea);
      expect(options).toHaveLength(3);
      for (const opt of options) {
        expect(opt.report.gate1FailCount).toBe(0);
        expect(opt.report.gate2FailCount).toBe(0);
        expect(opt.report.readyForSubmission).toBe(true);
        expect(opt.estGrossRealisationAud).toBeGreaterThan(opt.report.estimatedBuildCostAud);
      }
    }

    const wideOptions = solveThreeArchitecturalOptions(makeLot('VIC', 18, 32), woodlea);
    expect(wideOptions[2].scene.dwellingCount).toBe(3);
  });

  it('builds a valid 4-sheet Landscape A3 Council / DAP architectural drawing set PDF (A-101 to A-401)', async () => {
    const { buildCouncilA3DrawingSetPdf } = await import('../src/engines/export/a3DrawingSetExport');
    const woodlea = ACTIVE_TRADING_ESTATES[0];
    const lot = makeLot('VIC', 18, 32);
    const scene = buildArchitecturalPreset('townhome-row-3unit', lot, woodlea);
    const metrics = computeSceneMetrics(lot, scene);
    const base = createInitialDesignForEstate(woodlea, lot);
    const synced = syncSceneToComplianceModel(base, lot, scene);
    const report = evaluateDualGateCompliance(lot, woodlea, synced);

    const doc = buildCouncilA3DrawingSetPdf('Woodlea 3-Unit Row', lot, woodlea, scene, metrics, report);
    expect(doc.getNumberOfPages()).toBe(4);
    const pageSize = doc.internal.pageSize;
    expect(Math.round(pageSize.getWidth())).toBe(420);
    expect(Math.round(pageSize.getHeight())).toBe(297);
    const raw = doc.output('datauristring');
    expect(raw.startsWith('data:application/pdf')).toBe(true);
    expect(raw.length).toBeGreaterThan(15000);
  });

  it('compiles Australian Pavilion and 3-Unit Townhome presets into schema-valid @pascal-app/core 1.1.6 SceneGraphs and round-trips live edits back into Dual-Gate compliance', async () => {
    const {
      compileArchitecturalSceneToPascal,
      extractArchitecturalSceneFromPascal,
    } = await import('../src/engines/pascal/pascalSceneBridge');
    const woodlea = ACTIVE_TRADING_ESTATES[0];

    // 1. Single-storey Pavilion round-trip
    const lot1 = makeLot('VIC', 14, 32);
    const pav = buildArchitecturalPreset('pavilion-4bed', lot1, woodlea);
    const pavGraph = compileArchitecturalSceneToPascal(pav, lot1, woodlea, 'Pavilion Test');
    expect(pavGraph.rootNodeIds).toHaveLength(1);
    const pavNodes = Object.values(pavGraph.nodes) as Array<{ type?: string }>;
    expect(pavNodes.some((n) => n.type === 'site')).toBe(true);
    expect(pavNodes.some((n) => n.type === 'building')).toBe(true);
    expect(pavNodes.some((n) => n.type === 'roof-segment')).toBe(true);
    const roundTripPav = extractArchitecturalSceneFromPascal(pavGraph, lot1, pav);
    expect(roundTripPav.walls.length).toBe(pav.walls.length);
    expect(roundTripPav.openings.length).toBe(pav.openings.length);
    expect(roundTripPav.spaces.length).toBe(pav.spaces.length);

    // 2. 2-Storey 3-Unit Townhome Row round-trip preserving FRL 60/60/60 party walls & Dual-Gate PASS
    const lot3 = makeLot('VIC', 18, 32);
    const th = buildArchitecturalPreset('townhome-row-3unit', lot3, woodlea);
    const thGraph = compileArchitecturalSceneToPascal(th, lot3, woodlea, 'Townhomes Test');
    const roundTripTh = extractArchitecturalSceneFromPascal(thGraph, lot3, th);
    expect(roundTripTh.storeys).toBe(2);
    expect(roundTripTh.dwellingCount).toBe(3);
    expect(roundTripTh.walls.filter((w) => w.wallType === 'party-fire-frl60').length).toBeGreaterThanOrEqual(4);
    const base = createInitialDesignForEstate(woodlea, lot3);
    const synced = syncSceneToComplianceModel(base, lot3, roundTripTh);
    const report = evaluateDualGateCompliance(lot3, woodlea, synced);
    expect(report.gate1FailCount).toBe(0);
    expect(report.gate2FailCount).toBe(0);
    expect(report.readyForSubmission).toBe(true);
  });
});

describe('HomeLab. DA — Universal 8-State & Dual-Gate Compliance Engine', () => {
  it('provides active trading estates and statutory siting codes for all 8 Australian states and territories', () => {
    for (const st of AUSTRALIAN_STATES) {
      expect(getEstatesForState(st).length).toBeGreaterThanOrEqual(1);
      const code = getStateStatutoryCode(st, 420);
      expect(code.codeName.length).toBeGreaterThan(5);
      expect(code.minFrontSetbackM).toBeGreaterThan(0);
    }
    expect(getMga2020FromLng(144.96)?.mgaEpsg).toBe('EPSG:7855');
    expect(getMga2020FromLng(115.86)?.mgaEpsg).toBe('EPSG:7850');
  });

  it('detects both Gate 1 (Estate DAP) and Gate 2 (NCC 2022 Part H8) violations and resolves them deterministically', () => {
    const woodlea = ACTIVE_TRADING_ESTATES[0];
    const lot = makeLot('VIC', 14.0, 32.0);
    const base = createInitialDesignForEstate(woodlea, lot);

    const breached = {
      ...base,
      frontSetbackM: 2.5,
      garageWidthM: 6.8,
      entryCorridorWidthMm: 880,
      entryDoorClearWidthMm: 760,
      ceilingHeightGroundMm: 2200,
    };

    const failReport = evaluateDualGateCompliance(lot, woodlea, breached);
    expect(failReport.readyForSubmission).toBe(false);
    expect(failReport.gate1FailCount).toBeGreaterThanOrEqual(2);
    expect(failReport.gate2FailCount).toBeGreaterThanOrEqual(3);

    const { nextDesign, changes } = solveComplianceAutoFix(lot, woodlea, breached);
    expect(changes.length).toBeGreaterThan(0);
    const fixedReport = evaluateDualGateCompliance(lot, woodlea, nextDesign);
    expect(fixedReport.gate1FailCount).toBe(0);
    expect(fixedReport.gate2FailCount).toBe(0);
    expect(fixedReport.readyForSubmission).toBe(true);
  });

  it('extracts structured numerical constraints from pasted Estate Design Guideline text', () => {
    const parsed = parseEstateGuidelineText(
      'Primary street setback 4.5m minimum. Side setback 1.0m. Garage max 40% of lot frontage and set back 900mm behind front facade. Site coverage 55% maximum. Private open space 45 m2. Dark roofs are prohibited. Minimum roof pitch 22 degrees.',
      {
        estateName: 'Willow Creek Estate',
        state: 'NSW',
        sourceDocTitle: 'Willow_Creek_Guidelines.pdf',
        provenance: 'Uploaded Official Estate Guideline PDF',
      },
    );
    expect(parsed.rules.minFrontSetbackM).toBe(4.5);
    expect(parsed.rules.maxGarageFrontagePct).toBe(40);
    expect(parsed.rules.maxSiteCoveragePct).toBe(55);
    expect(parsed.rules.minPrivateOpenSpaceSqm).toBe(45);
    expect(parsed.rules.prohibitDarkRoof).toBe(true);
    expect(parsed.rules.clauses.length).toBeGreaterThanOrEqual(4);
  });
});

describe('HomeLab. DA — Commercial Imports, Exporters & Validation Bounds', () => {
  it('enforces file extension allowlist, 0-byte rejection, 25 MB cap, and binary PNG/JPEG signature validation', async () => {
    expect(validateImportFile({ name: 'notes.txt', size: 120 })).toMatch(/Unsupported file type/i);
    expect(validateImportFile({ name: 'empty.dxf', size: 0 })).toMatch(/empty/i);
    expect(validateImportFile({ name: 'huge.ifc', size: 30 * 1024 * 1024 })).toMatch(/25 MB/i);
    expect(validateImportFile({ name: 'plan.dxf', size: 2048 })).toBeNull();

    const { processCommercialFileImport } = await import('../src/engines/import/importEngine');
    const fakePng = new File(['plain text pretending to be png'], 'disguised.png', {
      type: 'image/png',
    });
    await expect(
      processCommercialFileImport(fakePng, makeLot('VIC'), 'drawing'),
    ).rejects.toThrow(/valid PNG image signature/i);
  });

  it('parses valid DXF, IFC4, and GeoJSON files and rejects corrupted files cleanly', () => {
    const lot = makeLot('VIC', 14, 32);
    const woodlea = ACTIVE_TRADING_ESTATES[0];
    const design = createInitialDesignForEstate(woodlea, lot);
    const report = evaluateDualGateCompliance(lot, woodlea, design);

    const dxf = buildLayeredMetricDxf(lot, design, report);
    const dxfImport = parseDxfContent(dxf, 'export.dxf', dxf.length, lot);
    expect(dxfImport.asset.entityCount).toBeGreaterThan(8);
    expect(dxfImport.asset.layers).toContain('LOT_BOUNDARY');
    expect(() => parseDxfContent('corrupt text', 'bad.dxf', 12, lot)).toThrow(/DXF/i);

    const ifc = buildOpenBimIfc4('Test Residence', lot, woodlea, design);
    const ifcImport = parseIfcContent(ifc, 'model.ifc', ifc.length);
    expect(ifcImport.asset.entityCount).toBeGreaterThan(5);
    expect(() => parseIfcContent('bad ifc', 'bad.ifc', 7)).toThrow(/ISO-10303-21/i);

    const geojson = JSON.stringify({
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [144.664, -37.717],
            [144.66416, -37.717],
            [144.66416, -37.71728],
            [144.664, -37.71728],
            [144.664, -37.717],
          ],
        ],
      },
    });
    const geoImport = parseGeoJsonOrKml(geojson, 'lot.geojson', geojson.length);
    expect(geoImport.suggestedLotPatch?.widthM).toBeGreaterThan(8);

    const csv = buildAreaCostCsv('Test Residence', lot, woodlea, design, report);
    expect(csv).toContain(PRE_CERTIFICATION_DISCLAIMER.slice(0, 40));
  });

  it('rejects malformed emails, blank/symbol project names, and negative lot dimensions', () => {
    expect(validateEmailInput('not-an-email')).not.toBeNull();
    expect(validateEmailInput('studio@homelab.com.au')).toBeNull();
    expect(validateProjectNameInput('')).not.toBeNull();
    expect(validateProjectNameInput('!@#$%^&*()')).not.toBeNull();
    expect(validateProjectNameInput('Lot 4218 Residence')).toBeNull();
    expect(validateLotBounds(-10, 30)).not.toBeNull();
    expect(validateLotBounds(14, 32)).toBeNull();
  });
});

describe('HomeLab. DA — Private Data Wall & Idempotent Save Protection', () => {
  it('isolates saved projects strictly between accounts and prevents duplicate records on rapid saves', async () => {
    const userA = await signUpAccount({
      email: `user-a-${Date.now()}@example.com`,
      password: 'password123',
      displayName: 'Studio A',
    });
    const userB = await signUpAccount({
      email: `user-b-${Date.now()}@example.com`,
      password: 'password123',
      displayName: 'Studio B',
    });

    const estate = ACTIVE_TRADING_ESTATES[0];
    const lot = makeLot('VIC', 14, 32);
    const scene = buildArchitecturalPreset('pavilion-4bed', lot, estate);
    const design = createInitialDesignForEstate(estate, lot);
    const report = evaluateDualGateCompliance(lot, estate, design);

    const payload = {
      id: '',
      name: 'Private Residence Alpha',
      notes: 'Confidential lot',
      lot,
      estate,
      design,
      scene,
      complianceSummary: {
        gfaSqm: report.totalGfaSqm,
        squares: report.australianSquares,
        gate1Passed: report.gate1FailCount === 0,
        gate2Passed: report.gate2FailCount === 0,
        overallScorePct: report.overallScorePct,
      },
    };

    const idemKey = `idem_${Date.now()}`;
    const [r1, r2, r3] = await Promise.all([
      saveUserProjectIdempotent(userA, payload, idemKey),
      saveUserProjectIdempotent(userA, payload, idemKey),
      saveUserProjectIdempotent(userA, payload, idemKey),
    ]);

    expect(r1.id).toBe(r2.id);
    expect(r2.id).toBe(r3.id);

    const aProjects = await listUserProjects(userA);
    expect(aProjects.length).toBe(1);

    expect(await getPrivateProjectById(userB, r1.id)).toBeNull();
    expect(await getPrivateProjectById(null, r1.id)).toBeNull();
    expect((await getPrivateProjectById(userA, r1.id))?.scene?.walls.length).toBe(scene.walls.length);
  });

  it('provisions a stable local guest workspace with draft persistence while isolating it from signed-in accounts', async () => {
    const guest1 = getOrCreateGuestSession();
    const guest2 = getOrCreateGuestSession();

    expect(guest1.provider).toBe('local-vault');
    expect(guest1.isGuest).toBe(true);
    expect(guest1.email).toBe('local@home.lab');
    expect(guest1.displayName).toBe('Local Studio');
    expect(guest1.userId).toBe(guest2.userId);

    const signedIn = await signUpAccount({
      email: `cloud-user-${Date.now()}@example.com`,
      password: 'password123',
      displayName: 'Cloud Practice',
    });

    const estate = ACTIVE_TRADING_ESTATES[0];
    const lot = makeLot('VIC', 14, 32);
    const scene = buildArchitecturalPreset('pavilion-4bed', lot, estate);
    const design = createInitialDesignForEstate(estate, lot);
    const report = evaluateDualGateCompliance(lot, estate, design);

    const guestSaved = await saveUserProjectIdempotent(
      guest1,
      {
        id: '',
        name: 'Guest Draft Residence',
        notes: 'Saved locally without login',
        lot,
        estate,
        design,
        scene,
        complianceSummary: {
          gfaSqm: report.totalGfaSqm,
          squares: report.australianSquares,
          gate1Passed: report.gate1FailCount === 0,
          gate2Passed: report.gate2FailCount === 0,
          overallScorePct: report.overallScorePct,
        },
      },
      `guest_idem_${Date.now()}`,
    );

    const guestProjects = await listUserProjects(guest1);
    expect(guestProjects.some((p) => p.id === guestSaved.id)).toBe(true);
    expect(await getPrivateProjectById(signedIn, guestSaved.id)).toBeNull();
    expect(await getPrivateProjectById(null, guestSaved.id)).toBeNull();

    saveWorkspaceDraft(guest1.userId, {
      activeProjectId: guestSaved.id,
      projectName: 'Guest Draft Residence',
      projectNotes: 'Local draft autosave',
      lot,
      estate,
      design,
      scene,
      savedAt: new Date().toISOString(),
    });

    const loadedGuestDraft = loadWorkspaceDraft(guest1.userId);
    expect(loadedGuestDraft?.projectName).toBe('Guest Draft Residence');
    expect(loadedGuestDraft?.ownerId).toBe(guest1.userId);
    expect(loadWorkspaceDraft(signedIn.userId)).toBeNull();
  });
});

describe('HomeLab. DA — @devaware/os-bridge Live Theme Sync & Companion Handoffs', () => {
  it('validates OS_INIT and OS_THEME_SYNC messages via isHostToChildMessage', async () => {
    const { isHostToChildMessage } = await import('../src/bridge/useOSBridge');

    expect(isHostToChildMessage({ type: 'OS_INIT', theme: 'light', active: true })).toBe(true);
    expect(isHostToChildMessage({ type: 'OS_INIT', theme: 'dark', active: true })).toBe(true);
    expect(isHostToChildMessage({ type: 'OS_THEME_SYNC', theme: 'light' })).toBe(true);
    expect(isHostToChildMessage({ type: 'OS_THEME_SYNC', theme: 'dark' })).toBe(true);
    expect(isHostToChildMessage({ type: 'OS_THEME_SYNC', theme: 'sepia' })).toBe(false);
    expect(isHostToChildMessage({ type: 'UNKNOWN_EVENT' })).toBe(false);
    expect(isHostToChildMessage(null)).toBe(false);
  });

  it('syncs theme on OS_INIT and OS_THEME_SYNC and dispatches OPEN_APP for all Lab Computer companions', async () => {
    const React = await import('react');
    const { createRoot } = await import('react-dom/client');
    const { act } = await import('react');
    const { useOSBridge } = await import('../src/bridge/useOSBridge');
    type CompanionAppId = import('../src/bridge/types').CompanionAppId;

    const posted: Array<{ msg: unknown; targetOrigin: string }> = [];
    const mockParent = {
      postMessage: (msg: unknown, targetOrigin: string) => {
        posted.push({ msg, targetOrigin });
      },
    } as unknown as Window;

    const originalParentDescriptor = Object.getOwnPropertyDescriptor(window, 'parent');
    const originalReferrerDescriptor = Object.getOwnPropertyDescriptor(document, 'referrer');
    Object.defineProperty(window, 'parent', {
      configurable: true,
      value: mockParent,
    });
    Object.defineProperty(document, 'referrer', {
      configurable: true,
      value: 'https://www.developmentawareness.com/computer',
    });

    const receivedThemes: Array<'dark' | 'light'> = [];
    let openCompanion: ((appId: CompanionAppId) => void) | null = null;

    const estate = ACTIVE_TRADING_ESTATES[0];
    const lot = makeLot('VIC', 14, 32);
    const design = createInitialDesignForEstate(estate, lot);
    const report = evaluateDualGateCompliance(lot, estate, design);

    function BridgeHarness() {
      const { openCompanionApp } = useOSBridge({
        lot,
        design,
        report,
        onInboundProject: () => {},
        onRenderStateChange: () => {},
        onBridgeModeChange: () => {},
        onThemeChange: (theme) => {
          receivedThemes.push(theme);
        },
      });
      openCompanion = openCompanionApp;
      return null;
    }

    const originalActEnv = (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean })
      .IS_REACT_ACT_ENVIRONMENT;
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      await act(async () => {
        root.render(React.createElement(BridgeHarness));
      });

      const DESKTOP = 'https://www.developmentawareness.com';
      await act(async () => {
        window.dispatchEvent(
          new MessageEvent('message', {
            origin: DESKTOP,
            source: mockParent,
            data: { type: 'OS_INIT', active: true, appId: 'homelab-au', windowId: 'w0' },
          }),
        );
        window.dispatchEvent(
          new MessageEvent('message', {
            origin: DESKTOP,
            source: mockParent,
            data: { type: 'OS_INIT', theme: 'light', active: true, appId: 'homelab-au', windowId: 'w1' },
          }),
        );
        window.dispatchEvent(
          new MessageEvent('message', {
            origin: DESKTOP,
            source: mockParent,
            data: { protocolVersion: '2.0', type: 'OS_THEME_SYNC', theme: 'dark' },
          }),
        );
        window.dispatchEvent(
          new MessageEvent('message', {
            origin: 'https://developmentawareness.com',
            source: mockParent,
            data: { protocolVersion: '2.0', type: 'OS_THEME_SYNC', theme: 'light' },
          }),
        );
        window.dispatchEvent(
          new MessageEvent('message', {
            origin: DESKTOP,
            source: mockParent,
            data: { protocolVersion: '2.0', type: 'OS_THEME_SYNC', theme: 'invalid' },
          }),
        );
      });

      expect(receivedThemes).toEqual(['light', 'dark', 'light']);

      const targets: CompanionAppId[] = [
        'feasolab-au',
        'property-ai-academy',
        'cutsheet-au',
        'signcraft',
        'site-hub',
      ];
      await act(async () => {
        for (const target of targets) {
          openCompanion?.(target);
        }
      });

      const openedMsgs = posted
        .map((p) => p.msg)
        .filter(
          (m): m is { protocolVersion: string; type: 'OPEN_APP'; targetAppId: string } =>
            Boolean(m && typeof m === 'object' && (m as Record<string, unknown>).type === 'OPEN_APP'),
        );

      expect(openedMsgs.map((m) => m.targetAppId)).toEqual(targets);
      expect(openedMsgs.every((m) => m.protocolVersion === '2.0')).toBe(true);
      expect(posted.every((p) => p.targetOrigin !== '*')).toBe(true);
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
      (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
        originalActEnv;
      if (originalParentDescriptor) {
        Object.defineProperty(window, 'parent', originalParentDescriptor);
      }
      if (originalReferrerDescriptor) {
        Object.defineProperty(document, 'referrer', originalReferrerDescriptor);
      }
    }
  });
});

