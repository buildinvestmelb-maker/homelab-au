import type {
  ArchitecturalScene,
  SceneMetricsSummary,
  TypologyPresetId,
} from '../../types/architecture';
import type {
  ComplianceReport,
  EstateGuidelineProfile,
  LotGeometry,
} from '../../types/homeDesign';
import {
  createInitialDesignForEstate,
  evaluateDualGateCompliance,
} from '../compliance/dualGateEngine';
import { buildArchitecturalPreset } from './architecturalPresets';
import { computeSceneMetrics, syncSceneToComplianceModel } from './geometryQueries';

export interface GenerativeLotOption {
  id: string;
  optionLetter: 'A' | 'B' | 'C';
  title: string;
  strategyBadge: string;
  summary: string;
  typology: TypologyPresetId;
  scene: ArchitecturalScene;
  metrics: SceneMetricsSummary;
  report: ComplianceReport;
  estLandValueAud: number;
  estGrossRealisationAud: number;
  estDevelopmentMarginPct: number;
  solarScoreLabel: string;
}

const STATE_MARKET_RATE_SQM: Record<string, number> = {
  NSW: 5900,
  VIC: 4950,
  QLD: 4750,
  WA: 4400,
  SA: 4300,
  ACT: 5200,
  TAS: 4100,
  NT: 3950,
};

function evaluateOption(
  optionLetter: 'A' | 'B' | 'C',
  title: string,
  strategyBadge: string,
  summary: string,
  scene: ArchitecturalScene,
  lot: LotGeometry,
  estate: EstateGuidelineProfile,
  solarScoreLabel: string,
): GenerativeLotOption {
  const baseDesign = createInitialDesignForEstate(estate, lot);
  const metrics = computeSceneMetrics(lot, scene);
  const synced = syncSceneToComplianceModel(baseDesign, lot, scene);
  const baseReport = evaluateDualGateCompliance(lot, estate, synced);
  const report: ComplianceReport = {
    ...baseReport,
    totalGfaSqm: metrics.totalGfaSqm || baseReport.totalGfaSqm,
    australianSquares: metrics.australianSquares || baseReport.australianSquares,
    estimatedBuildCostAud:
      metrics.totalQsCostAud > 0 ? metrics.totalQsCostAud : baseReport.estimatedBuildCostAud,
  };

  const landArea = lot.widthM * lot.depthM;
  const landRatePerSqm = lot.state === 'NSW' ? 1450 : lot.state === 'VIC' ? 1050 : 920;
  const estLandValueAud = Math.round(landArea * landRatePerSqm);

  const builtSaleRate = STATE_MARKET_RATE_SQM[lot.state] ?? 4700;
  const multiDwellingPremium = scene.dwellingCount >= 3 ? 1.16 : scene.dwellingCount === 2 ? 1.11 : 1.0;
  const estGrossRealisationAud = Math.round(
    (estLandValueAud * 0.92 + metrics.totalGfaSqm * builtSaleRate * 0.62) * multiDwellingPremium,
  );
  const totalCost = estLandValueAud + report.estimatedBuildCostAud * 1.08;
  const estDevelopmentMarginPct = Number(
    (((estGrossRealisationAud - totalCost) / Math.max(1, totalCost)) * 100).toFixed(1),
  );

  return {
    id: `opt-${optionLetter.toLowerCase()}-${scene.typology}`,
    optionLetter,
    title,
    strategyBadge,
    summary,
    typology: scene.typology,
    scene,
    metrics,
    report,
    estLandValueAud,
    estGrossRealisationAud,
    estDevelopmentMarginPct,
    solarScoreLabel,
  };
}

/**
 * Synthesizes 3 genuinely distinct, architecturally buildable & code-screened
 * residential schemes tailored to the active lot dimensions, state code,
 * BAL rating, and Estate Design Guidelines (including uploaded PDFs).
 */
export function solveThreeArchitecturalOptions(
  lot: LotGeometry,
  estate: EstateGuidelineProfile,
): GenerativeLotOption[] {
  const safeRoof = estate.rules.prohibitDarkRoof
    ? 'Surfmist (Light)'
    : 'Shale Grey (Medium-Light)';

  const boostGlazingForWideLot = (scene: ArchitecturalScene): ArchitecturalScene => {
    if (lot.widthM <= 15) return scene;
    const scaleFactor = Math.min(1.65, lot.widthM / 13.5);
    return {
      ...scene,
      openings: scene.openings.map((op) => {
        const isGlazed =
          op.kind === 'window' ||
          op.kind === 'full-height-window' ||
          op.kind === 'alfresco-stacker' ||
          op.kind === 'high-sill-window';
        if (!isGlazed) return op;
        return {
          ...op,
          widthMm: Math.min(5400, Math.round((op.widthMm * scaleFactor) / 50) * 50),
          heightMm:
            op.kind === 'high-sill-window'
              ? op.heightMm
              : Math.min(2400, Math.round((op.heightMm * 1.15) / 50) * 50),
        };
      }),
    };
  };

  // OPTION A: Single-Storey North-Sun Australian Pavilion (Lowest Build $/m2, Silver Livable H8)
  const sceneA = boostGlazingForWideLot(buildArchitecturalPreset('pavilion-4bed', lot, estate));
  sceneA.roofColour = safeRoof;
  sceneA.facadePalette = 'melbourne-brick';

  // OPTION B: 2-Storey Stepped Courtyard Executive Home (Max Backyard POS + Upper Balcony)
  const sceneB = boostGlazingForWideLot(buildArchitecturalPreset('narrow-courtyard-2st', lot, estate));
  sceneB.roofColour = safeRoof;
  sceneB.facadePalette = 'coastal-render';
  sceneB.roofType = estate.rules.minRoofPitchDeg >= 20 ? 'hip' : 'skillion';
  sceneB.roofPitchDeg = Math.max(15, estate.rules.minRoofPitchDeg);

  // OPTION C: Highest-Yield Multi-Dwelling Scheme calibrated to lot frontage!
  const multiTypology: TypologyPresetId =
    lot.widthM >= 16.0
      ? 'townhome-row-3unit'
      : lot.widthM >= 13.5
        ? 'duplex-side-by-side'
        : 'narrow-courtyard-2st';
  const sceneC = boostGlazingForWideLot(buildArchitecturalPreset(multiTypology, lot, estate));
  sceneC.roofColour = safeRoof;
  sceneC.facadePalette = 'sandstone-cedar';
  if (estate.rules.minRoofPitchDeg >= 20 && sceneC.roofType === 'flat-parapet') {
    sceneC.roofType = 'hip';
    sceneC.roofPitchDeg = estate.rules.minRoofPitchDeg;
  }

  const optATitle = 'Single-Storey North Pavilion';
  const optBTitle = '2-Storey Architectural Courtyard';
  const optCTitle =
    multiTypology === 'townhome-row-3unit'
      ? '3-Unit Attached Townhome Row (Cl.55)'
      : multiTypology === 'duplex-side-by-side'
        ? 'Side-by-Side Dual-Occ Duplex'
        : 'High-Density Small-Lot Terrace (SLHC)';

  return [
    evaluateOption(
      'A',
      optATitle,
      'Owner-Occupier · Low $/m²',
      `Single-level 4-bed pavilion with stacked West wet spine, recessed ${Math.max(0.9, estate.rules.garageSetbackBehindFacadeM).toFixed(1)}m garage, and covered UMR north alfresco.`,
      sceneA,
      lot,
      estate,
      '7.4★ Est. NatHERS (North Living)',
    ),
    evaluateOption(
      'B',
      optBTitle,
      'Executive Family · Max Backyard',
      `Stepped 2-storey volume carved inside ResCode B17 / ${lot.state} daylight planes with 1,700mm upper privacy sills and deep rear POS.`,
      sceneB,
      lot,
      estate,
      '7.2★ Est. NatHERS (Cross-Vent)',
    ),
    evaluateOption(
      'C',
      optCTitle,
      multiTypology === 'townhome-row-3unit'
        ? 'Developer Yield · 3 Dwellings'
        : multiTypology === 'duplex-side-by-side'
          ? 'Dual-Occ Yield · 2 Dwellings'
          : 'Small-Lot Yield · 2 Storey',
      multiTypology === 'townhome-row-3unit'
        ? 'Three articulated 2-storey townhomes with 190mm FRL 60/60/60 acoustic/fire party walls, individual garages, and private rear courtyards.'
        : multiTypology === 'duplex-side-by-side'
          ? 'Mirrored dual-occupancy duplex with shared FRL 60/60/60 party wall, stepped street facades, and independent titles.'
          : 'Zero-lot-ready narrow terrace maximising upper floor yield on sub-13.5m frontage while clearing overlooking checks.',
      sceneC,
      lot,
      estate,
      '7.1★ Est. NatHERS (Shared Thermal)',
    ),
  ];
}
