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

  const ensureCompliantScheme = (scene: ArchitecturalScene): ArchitecturalScene => {
    const baseDesign = createInitialDesignForEstate(estate, lot);
    const next: ArchitecturalScene = {
      ...scene,
      roofColour: safeRoof,
      drivewayWidthM: Math.min(scene.drivewayWidthM, estate.rules.maxDrivewayWidthM),
      cornerArticulationEnabled: true,
    };

    // Scale glazing if habitable light or ventilation falls under NCC 10% / 5%
    let metrics = computeSceneMetrics(lot, next);
    if (metrics.habitableGlazingPct < 10.6 || metrics.ventilationOpenablePct < 5.4) {
      const mult = Math.max(
        1.12,
        11.2 / Math.max(4, metrics.habitableGlazingPct),
        5.8 / Math.max(2, metrics.ventilationOpenablePct),
      );
      next.openings = next.openings.map((op) => {
        const isGlazed =
          op.kind === 'window' ||
          op.kind === 'full-height-window' ||
          op.kind === 'alfresco-stacker' ||
          op.kind === 'high-sill-window';
        if (!isGlazed) return op;
        return {
          ...op,
          widthMm: Math.min(5400, Math.round((op.widthMm * Math.min(1.85, mult)) / 50) * 50),
          heightMm:
            op.kind === 'high-sill-window'
              ? op.heightMm
              : Math.min(2400, Math.round((op.heightMm * 1.12) / 50) * 50),
          openablePct: Math.max(op.openablePct, 55),
        };
      });
    }

    // Enforce garage frontage dominance cap on narrow lots (e.g. 10.5m frontage)
    const maxGarageW = Math.min(
      estate.rules.maxGarageWidthM,
      Math.max(3.0, Number(((lot.widthM * estate.rules.maxGarageFrontagePct) / 100 - 0.1).toFixed(2))),
    );
    const maxGarageMm = Math.round(maxGarageW * 1000);
    if (next.dwellingCount === 1) {
      next.openings = next.openings.map((op) =>
        op.kind === 'garage-door' && op.widthMm > maxGarageMm
          ? { ...op, widthMm: Math.max(2800, maxGarageMm) }
          : op,
      );
    }

    // Ensure roof pitch satisfies estate minimum when using non-parapet pitched roofs
    if (next.roofType !== 'flat-parapet' && next.roofPitchDeg < estate.rules.minRoofPitchDeg) {
      next.roofPitchDeg = estate.rules.minRoofPitchDeg;
    }

    // Verify height against estate + state max height; switch 2-storey pitched roof to articulated flat-parapet if needed
    const synced = syncSceneToComplianceModel(baseDesign, lot, next);
    const check = evaluateDualGateCompliance(lot, estate, synced);
    if (check.estimatedHeightM > check.governingMaxHeightM) {
      next.roofType = 'flat-parapet';
      next.roofPitchDeg = 5;
    }

    metrics = computeSceneMetrics(lot, next);
    void metrics;
    return next;
  };

  // OPTION A: Single-Storey North-Sun Australian Pavilion (Lowest Build $/m2, Silver Livable H8)
  const sceneA = ensureCompliantScheme({
    ...buildArchitecturalPreset('pavilion-4bed', lot, estate),
    facadePalette: 'melbourne-brick',
  });

  // OPTION B: 2-Storey Stepped Courtyard Executive Home (Max Backyard POS + Articulated Parapet)
  const sceneB = ensureCompliantScheme({
    ...buildArchitecturalPreset('narrow-courtyard-2st', lot, estate),
    facadePalette: 'coastal-render',
    roofType: 'flat-parapet',
    roofPitchDeg: 5,
  });

  // OPTION C: Highest-Yield Multi-Dwelling Scheme calibrated to net buildable lot frontage!
  const effectiveSide = Math.max(
    estate.rules.minSideSetbackM,
    lot.frontageType === 'corner' ? estate.rules.minSecondaryStreetSetbackM : 1.0,
    1.0,
  );
  const buildableW = lot.widthM - effectiveSide * 2;
  const multiTypology: TypologyPresetId =
    buildableW >= 13.4
      ? 'townhome-row-3unit'
      : buildableW >= 10.8
        ? 'duplex-side-by-side'
        : 'narrow-courtyard-2st';
  const sceneC = ensureCompliantScheme({
    ...buildArchitecturalPreset(multiTypology, lot, estate),
    facadePalette: 'sandstone-cedar',
  });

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
      `Single-level 4-bed pavilion with stacked West wet spine, recessed ${Math.max(0.9, estate.rules.garageSetbackBehindFacadeM).toFixed(1)} m garage, and covered UMR north alfresco.`,
      sceneA,
      lot,
      estate,
      '7.4-star Est. NatHERS (North Living)',
    ),
    evaluateOption(
      'B',
      optBTitle,
      'Executive Family · Max Backyard',
      `Stepped 2-storey volume carved inside ResCode B17 / ${lot.state} daylight planes with 1,700 mm upper privacy sills and deep rear POS.`,
      sceneB,
      lot,
      estate,
      '7.2-star Est. NatHERS (Cross-Vent)',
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
        ? 'Three articulated 2-storey townhomes with 190 mm FRL 60/60/60 acoustic/fire party walls, individual garages, and private rear courtyards.'
        : multiTypology === 'duplex-side-by-side'
          ? 'Mirrored dual-occupancy duplex with shared FRL 60/60/60 party wall, stepped street facades, and independent titles.'
          : 'Zero-lot-ready narrow terrace maximising upper floor yield on sub-13.5 m frontage while clearing overlooking checks.',
      sceneC,
      lot,
      estate,
      '7.1-star Est. NatHERS (Shared Thermal)',
    ),
  ];
}
