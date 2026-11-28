import type { AustralianState } from '../../bridge/types';
import type {
  ComplianceCheckItem,
  ComplianceReport,
  EstateGuidelineProfile,
  HomeDesignModel,
  LotGeometry,
  RoomNode,
} from '../../types/homeDesign';

export interface StateSitingCode {
  codeName: string;
  shortName: string;
  clauseRef: string;
  minFrontSetbackM: number;
  minSideSetbackM: number;
  minRearSetbackM: number;
  maxSiteCoveragePct: number;
  maxHeightM: number;
  minPosSqm: number;
  nccLivablePartH8Mandatory: boolean;
  livableNote: string;
}

export function getStateStatutoryCode(
  state: AustralianState,
  lotAreaSqm: number,
): StateSitingCode {
  switch (state) {
    case 'VIC': {
      const smallLot = lotAreaSqm < 300;
      return {
        codeName: smallLot
          ? 'VIC Small Lot Housing Code (Type A/B) & ResCode Clause 54'
          : 'VIC Building Regulations 2018 Part 5 & ResCode Clause 54',
        shortName: smallLot ? 'VIC SLHC / Cl.54' : 'VIC ResCode Cl.54',
        clauseRef: smallLot ? 'VIC SLHC Type A/B · VPP Cl.54' : 'VIC Building Regs 2018 Pt.5 · Cl.54',
        minFrontSetbackM: smallLot ? 3.0 : 4.0,
        minSideSetbackM: 1.0,
        minRearSetbackM: 3.0,
        maxSiteCoveragePct: smallLot ? 75 : 60,
        maxHeightM: 9.0,
        minPosSqm: smallLot ? 24 : 40,
        nccLivablePartH8Mandatory: true,
        livableNote: 'Mandatory in VIC since 1 May 2024 (NCC 2022 Vol 2 Part H8).',
      };
    }
    case 'NSW':
      return {
        codeName: 'NSW Codes SEPP (Housing Code) & BASIX Thermal Readiness',
        shortName: 'NSW Codes SEPP',
        clauseRef: 'NSW Codes SEPP 2008 Pt.3 (Housing Code)',
        minFrontSetbackM: lotAreaSqm < 450 ? 4.5 : 4.5,
        minSideSetbackM: 0.9,
        minRearSetbackM: 3.0,
        maxSiteCoveragePct: lotAreaSqm < 450 ? 55 : 50,
        maxHeightM: 8.5,
        minPosSqm: 24,
        nccLivablePartH8Mandatory: false,
        livableNote: 'Advisory best-practice in NSW (BASIX 7-Star thermal & water applies).',
      };
    case 'QLD': {
      const smallLot = lotAreaSqm < 450;
      return {
        codeName: smallLot
          ? 'QLD Development Code (QDC) MP 1.1 (<450 m²)'
          : 'QLD Development Code (QDC) MP 1.2 (>=450 m²)',
        shortName: smallLot ? 'QLD QDC MP1.1' : 'QLD QDC MP1.2',
        clauseRef: smallLot ? 'QDC MP 1.1 A1–A6' : 'QDC MP 1.2 A1–A6',
        minFrontSetbackM: smallLot ? 3.0 : 6.0,
        minSideSetbackM: smallLot ? 1.0 : 1.5,
        minRearSetbackM: smallLot ? 1.5 : 2.0,
        maxSiteCoveragePct: 50,
        maxHeightM: 8.5,
        minPosSqm: 25,
        nccLivablePartH8Mandatory: true,
        livableNote: 'Mandatory in QLD since 1 October 2023 (NCC 2022 Vol 2 Part H8).',
      };
    }
    case 'WA':
      return {
        codeName: 'WA State Planning Policy 7.3 — R-Codes Vol 1',
        shortName: 'WA R-Codes Vol 1',
        clauseRef: 'SPP 7.3 R-Codes Vol 1 §5.1',
        minFrontSetbackM: lotAreaSqm < 350 ? 3.0 : 4.0,
        minSideSetbackM: 1.0,
        minRearSetbackM: 3.0,
        maxSiteCoveragePct: 55,
        maxHeightM: 9.0,
        minPosSqm: 24,
        nccLivablePartH8Mandatory: false,
        livableNote: 'Advisory in WA (R-Codes Vol 1 outdoor living & accessibility rules apply).',
      };
    case 'SA':
      return {
        codeName: 'SA Planning & Design Code — General Neighbourhood Zone',
        shortName: 'SA P&D Code',
        clauseRef: 'SA Planning & Design Code DTS/DPF 5–12',
        minFrontSetbackM: 4.0,
        minSideSetbackM: 0.9,
        minRearSetbackM: 3.0,
        maxSiteCoveragePct: 60,
        maxHeightM: 9.0,
        minPosSqm: 24,
        nccLivablePartH8Mandatory: true,
        livableNote: 'Mandatory in SA since 1 October 2024 (NCC 2022 Vol 2 Part H8).',
      };
    case 'TAS':
      return {
        codeName: 'Tasmanian Planning Scheme — General Residential Zone',
        shortName: 'TAS Planning Scheme',
        clauseRef: 'TPS Clause 8.4.2 Setbacks & Building Envelope',
        minFrontSetbackM: 4.5,
        minSideSetbackM: 1.5,
        minRearSetbackM: 4.0,
        maxSiteCoveragePct: 50,
        maxHeightM: 8.5,
        minPosSqm: 24,
        nccLivablePartH8Mandatory: true,
        livableNote: 'Mandatory in TAS since 1 October 2024 (NCC 2022 Vol 2 Part H8).',
      };
    case 'ACT':
      return {
        codeName: 'ACT Territory Plan — Single Dwelling Housing Code',
        shortName: 'ACT Territory Plan',
        clauseRef: 'ACT Residential Zones Policy §3.1–3.8',
        minFrontSetbackM: 4.0,
        minSideSetbackM: 1.5,
        minRearSetbackM: 3.0,
        maxSiteCoveragePct: 50,
        maxHeightM: 8.5,
        minPosSqm: 36,
        nccLivablePartH8Mandatory: true,
        livableNote: 'Mandatory in ACT since 1 October 2023 (NCC 2022 Vol 2 Part H8).',
      };
    case 'NT':
      return {
        codeName: 'NT Planning Scheme — Low Density Residential (LR)',
        shortName: 'NT Planning Scheme',
        clauseRef: 'NTPS Clause 5.4.3 Building Setbacks & Cyclone C',
        minFrontSetbackM: 4.5,
        minSideSetbackM: 1.5,
        minRearSetbackM: 3.0,
        maxSiteCoveragePct: 50,
        maxHeightM: 8.5,
        minPosSqm: 45,
        nccLivablePartH8Mandatory: true,
        livableNote: 'Mandatory in NT since 1 October 2023 (NCC 2022 Vol 2 Part H8).',
      };
  }
}

export function validateEmailInput(email: string): string | null {
  const trimmed = email.trim();
  if (!trimmed) return 'Please enter your email address.';
  if (trimmed.length > 160) return 'Email address is too long.';
  const ok = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
  if (!ok) return 'Please enter a valid email address (for example, designer@studio.com.au).';
  return null;
}

export function validateProjectNameInput(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return 'Please enter a project name before saving.';
  if (trimmed.length > 160) return 'Project name must be 160 characters or fewer.';
  const hasAlphaNum = /[a-zA-Z0-9]/.test(trimmed);
  if (!hasAlphaNum) {
    return 'Project name must include at least one letter or number.';
  }
  return null;
}

export function validatePositiveDimension(
  value: number,
  label: string,
  min: number,
  max: number,
  unit: string,
): string | null {
  if (!Number.isFinite(value)) {
    return `${label} must be a valid number.`;
  }
  if (value < min || value > max) {
    return `${label} must be between ${min} and ${max} ${unit}.`;
  }
  return null;
}

export function validateLotBounds(widthM: number, depthM: number): string | null {
  const wErr = validatePositiveDimension(widthM, 'Lot width', 6, 120, 'm');
  if (wErr) return wErr;
  const dErr = validatePositiveDimension(depthM, 'Lot depth', 12, 250, 'm');
  if (dErr) return dErr;
  const area = widthM * depthM;
  if (area < 80 || area > 50000) {
    return 'Residential lot area must be between 80 m² and 50,000 m² for Class 1a home design.';
  }
  return null;
}

/**
 * Generates a realistic, metric parametric room layout matching lot geometry,
 * setbacks, garage width, corridor clearance, and bedroom count.
 */
export function generateParametricRooms(
  lot: LotGeometry,
  design: Omit<HomeDesignModel, 'rooms'>,
): RoomNode[] {
  const availW = Math.max(6.4, lot.widthM - design.sideLeftSetbackM - design.sideRightSetbackM);
  const availD = Math.max(11.0, lot.depthM - design.frontSetbackM - design.rearSetbackM);
  const corridorW = Math.max(0.85, Math.min(1.6, design.entryCorridorWidthMm / 1000));
  const garW = Math.max(3.2, Math.min(availW * 0.62, design.garageWidthM));
  const garD = Math.max(5.5, Math.min(availD * 0.44, design.garageDepthM));
  const ceilG = design.ceilingHeightGroundMm;
  const ceilU = design.ceilingHeightUpperMm;

  const leftWingW = Number(Math.max(3.1, availW - garW - corridorW).toFixed(2));
  const rearDepth = Number((availD * 0.34).toFixed(2));
  const midDepth = Number((availD * 0.30).toFixed(2));
  const frontDepth = Number(Math.max(4.5, availD - rearDepth - midDepth).toFixed(2));

  const rooms: RoomNode[] = [
    {
      id: 'rm-master',
      name: 'Master Suite',
      category: 'master',
      level: 1,
      xM: 0,
      yM: 0,
      widthM: Number((availW * 0.44).toFixed(2)),
      depthM: rearDepth,
      ceilingMm: ceilG,
    },
    {
      id: 'rm-alfresco',
      name: 'Alfresco',
      category: 'alfresco',
      level: 1,
      xM: Number((availW * 0.44).toFixed(2)),
      yM: 0,
      widthM: Number((availW * 0.56).toFixed(2)),
      depthM: Number((rearDepth * 0.68).toFixed(2)),
      ceilingMm: ceilG,
    },
    {
      id: 'rm-living',
      name: 'Kitchen / Living',
      category: 'living',
      level: 1,
      xM: Number((availW * 0.44).toFixed(2)),
      yM: Number((rearDepth * 0.68).toFixed(2)),
      widthM: Number((availW * 0.56).toFixed(2)),
      depthM: Number((rearDepth * 0.32 + midDepth).toFixed(2)),
      ceilingMm: ceilG,
    },
    {
      id: 'rm-bath',
      name: 'Bath & WC',
      category: 'bathroom',
      level: 1,
      xM: 0,
      yM: rearDepth,
      widthM: Number((availW * 0.44).toFixed(2)),
      depthM: Number((midDepth * 0.52).toFixed(2)),
      ceilingMm: Math.min(ceilG, 2400),
    },
    {
      id: 'rm-bed2',
      name: 'Bed 2',
      category: 'bedroom',
      level: 1,
      xM: 0,
      yM: Number((rearDepth + midDepth * 0.52).toFixed(2)),
      widthM: Number((availW * 0.44).toFixed(2)),
      depthM: Number((midDepth * 0.48 + (frontDepth - garD)).toFixed(2)),
      ceilingMm: ceilG,
    },
    {
      id: 'rm-bed3',
      name: design.bedrooms >= 4 ? 'Bed 3' : 'Study',
      category: design.bedrooms >= 4 ? 'bedroom' : 'study',
      level: 1,
      xM: 0,
      yM: Number((availD - garD).toFixed(2)),
      widthM: leftWingW,
      depthM: Number(garD.toFixed(2)),
      ceilingMm: ceilG,
    },
    {
      id: 'rm-corridor',
      name: 'Hall',
      category: 'corridor',
      level: 1,
      xM: leftWingW,
      yM: Number((availD - garD).toFixed(2)),
      widthM: Number(corridorW.toFixed(2)),
      depthM: Number(garD.toFixed(2)),
      ceilingMm: ceilG,
    },
    {
      id: 'rm-garage',
      name: design.carSpaces === 2 ? 'Garage' : '1-Car Garage',
      category: 'garage',
      level: 1,
      xM: Number((availW - garW).toFixed(2)),
      yM: Number((availD - garD).toFixed(2)),
      widthM: Number(garW.toFixed(2)),
      depthM: Number(garD.toFixed(2)),
      ceilingMm: ceilG,
    },
  ];

  if (design.storeys === 2) {
    const upperW = Number((availW * 0.86).toFixed(2));
    const upperD = Number((availD * 0.62).toFixed(2));
    rooms.push(
      {
        id: 'rm-u-rumpus',
        name: 'Upper Retreat',
        category: 'living',
        level: 2,
        xM: Number(((availW - upperW) / 2).toFixed(2)),
        yM: Number((availD * 0.14).toFixed(2)),
        widthM: Number((upperW * 0.52).toFixed(2)),
        depthM: Number((upperD * 0.55).toFixed(2)),
        ceilingMm: ceilU,
      },
      {
        id: 'rm-u-bed4',
        name: 'Bed 4',
        category: 'bedroom',
        level: 2,
        xM: Number(((availW - upperW) / 2 + upperW * 0.52).toFixed(2)),
        yM: Number((availD * 0.14).toFixed(2)),
        widthM: Number((upperW * 0.48).toFixed(2)),
        depthM: Number((upperD * 0.55).toFixed(2)),
        ceilingMm: ceilU,
      },
      {
        id: 'rm-u-ensuite',
        name: 'Upper Bath',
        category: 'bathroom',
        level: 2,
        xM: Number(((availW - upperW) / 2).toFixed(2)),
        yM: Number((availD * 0.14 + upperD * 0.55).toFixed(2)),
        widthM: Number((upperW * 0.44).toFixed(2)),
        depthM: Number((upperD * 0.45).toFixed(2)),
        ceilingMm: ceilU,
      },
      {
        id: 'rm-u-bed5',
        name: 'Bed 5 Suite',
        category: 'bedroom',
        level: 2,
        xM: Number(((availW - upperW) / 2 + upperW * 0.44).toFixed(2)),
        yM: Number((availD * 0.14 + upperD * 0.55).toFixed(2)),
        widthM: Number((upperW * 0.56).toFixed(2)),
        depthM: Number((upperD * 0.45).toFixed(2)),
        ceilingMm: ceilU,
      },
    );
  }

  return rooms;
}

export function createInitialDesignForEstate(
  estate: EstateGuidelineProfile,
  lot: LotGeometry,
): HomeDesignModel {
  const maxGar = Math.min(
    estate.rules.maxGarageWidthM,
    Math.floor((lot.widthM * (estate.rules.maxGarageFrontagePct / 100) - 0.15) * 10) / 10,
  );
  const safeGarW = Math.max(3.5, Math.min(5.5, maxGar));
  const base: Omit<HomeDesignModel, 'rooms'> = {
    storeys: 1,
    bedrooms: 4,
    bathrooms: 2,
    carSpaces: safeGarW >= 5.0 ? 2 : 1,
    ceilingHeightGroundMm: 2700,
    ceilingHeightUpperMm: 2550,
    roofType: 'hip',
    roofPitchDeg: Math.max(22, estate.rules.minRoofPitchDeg),
    roofColour: estate.rules.prohibitDarkRoof ? 'Surfmist (Light)' : 'Shale Grey (Medium-Light)',
    facadePalette: 'melbourne-brick',
    frontSetbackM: Number((estate.rules.minFrontSetbackM + 0.2).toFixed(1)),
    sideLeftSetbackM: Number(Math.max(1.0, estate.rules.minSideSetbackM).toFixed(1)),
    sideRightSetbackM: Number(Math.max(1.0, estate.rules.minSideSetbackM).toFixed(1)),
    rearSetbackM: Number(Math.max(5.5, estate.rules.minRearSetbackM + 1.5).toFixed(1)),
    garageWidthM: safeGarW,
    garageDepthM: 6.0,
    garageSetbackBehindFacadeM: Number(Math.max(0.9, estate.rules.garageSetbackBehindFacadeM).toFixed(2)),
    drivewayWidthM: Math.min(4.6, estate.rules.maxDrivewayWidthM),
    cornerArticulationEnabled: true,
    entryCorridorWidthMm: 1050,
    entryDoorClearWidthMm: 870,
    internalDoorClearWidthMm: 820,
    groundWcClearanceMm: 1250,
    stepFreeEntry: true,
    hoblessShower: true,
    reinforcedBathWalls: true,
    habitableGlazingPct: 14,
    ventilationOpenablePct: 7.5,
  };
  const draft: HomeDesignModel = {
    ...base,
    rooms: generateParametricRooms(lot, base),
  };
  return solveComplianceAutoFix(lot, estate, draft).nextDesign;
}

/**
 * Deterministic Dual-Gate Australian Building Code & Trading Estate Compliance Engine.
 * Gate 1 = Estate Developer / DAP Design Guidelines
 * Gate 2 = Statutory Building Code (NCC 2022 Vol 2 + ABCB Livable Housing Part H8 + 8-State Siting + AS 3959 BAL)
 */
export function evaluateDualGateCompliance(
  lot: LotGeometry,
  estate: EstateGuidelineProfile,
  design: HomeDesignModel,
): ComplianceReport {
  const lotAreaSqm = Math.max(80, lot.widthM * lot.depthM);
  const stateCode = getStateStatutoryCode(lot.state, lotAreaSqm);
  const er = estate.rules;

  const governingFrontSetbackM = Math.max(er.minFrontSetbackM, stateCode.minFrontSetbackM);
  const governingSideSetbackM = Math.max(
    er.zeroLotPermitted && lot.frontageType === 'zero-lot' ? 0 : er.minSideSetbackM,
    er.zeroLotPermitted && lot.frontageType === 'zero-lot' ? 0 : stateCode.minSideSetbackM,
  );
  const governingRearSetbackM = Math.max(er.minRearSetbackM, stateCode.minRearSetbackM, lot.rearEasementM);
  const governingMaxCoveragePct = Math.min(er.maxSiteCoveragePct, stateCode.maxSiteCoveragePct);
  const governingMaxHeightM = Math.min(er.maxBuildingHeightM, stateCode.maxHeightM);

  const footprintW = Math.max(4.0, lot.widthM - design.sideLeftSetbackM - design.sideRightSetbackM);
  const footprintD = Math.max(6.0, lot.depthM - design.frontSetbackM - design.rearSetbackM);
  const footprintSqm = Number((footprintW * footprintD).toFixed(1));
  const upperGfaSqm = design.storeys === 2 ? Number((footprintSqm * 0.56).toFixed(1)) : 0;
  const totalGfaSqm = Number((footprintSqm + upperGfaSqm).toFixed(1));
  const australianSquares = Number((totalGfaSqm / 9.2903).toFixed(1));
  const siteCoveragePct = Number(((footprintSqm / lotAreaSqm) * 100).toFixed(1));

  // Rear private open space + alfresco contribution
  const rearGardenSqm = Math.max(0, lot.widthM * design.rearSetbackM);
  const privateOpenSpaceSqm = Number(rearGardenSqm.toFixed(1));
  const drivewayAreaSqm = design.drivewayWidthM * design.frontSetbackM;
  const hardscapeSqm = footprintSqm + drivewayAreaSqm;
  const deepSoilPct = Number((Math.max(0, (lotAreaSqm - hardscapeSqm) / lotAreaSqm) * 100).toFixed(1));

  const garageFrontagePct = Number(((design.garageWidthM / lot.widthM) * 100).toFixed(1));
  const roofRiseM =
    design.roofType === 'flat-parapet'
      ? 0.55
      : Number(((Math.min(footprintW, 9.0) / 2) * Math.tan((design.roofPitchDeg * Math.PI) / 180)).toFixed(2));
  const wallHeightM =
    design.storeys === 2
      ? (design.ceilingHeightGroundMm + 320 + design.ceilingHeightUpperMm + 350) / 1000
      : (design.ceilingHeightGroundMm + 380) / 1000;
  const estimatedHeightM = Number((wallHeightM + roofRiseM).toFixed(2));

  // Commercial Australian Class 1a pre-feasibility build rate ($/m² AUD)
  const balPremiumAud =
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
  const baseRate = design.storeys === 2 ? 2380 : 2050;
  const estimatedBuildCostAud = Math.round(totalGfaSqm * baseRate + balPremiumAud);

  // ---------------- GATE 1: ESTATE DEVELOPER / DAP GUIDELINES ----------------
  const gate1Checks: ComplianceCheckItem[] = [
    {
      id: 'g1-front-setback',
      gate: 'gate-1-estate',
      codeFamily: 'Estate DAP',
      title: 'Primary Street Front Setback',
      status: design.frontSetbackM >= er.minFrontSetbackM ? 'pass' : 'fail',
      measured: `${design.frontSetbackM.toFixed(1)} m`,
      required: `>= ${er.minFrontSetbackM.toFixed(1)} m`,
      clauseRef: `${estate.estateName} DAP — Front Siting`,
      remediationHint: `Increase front setback to at least ${er.minFrontSetbackM.toFixed(1)} m.`,
    },
    {
      id: 'g1-garage-dominance',
      gate: 'gate-1-estate',
      codeFamily: 'Estate DAP',
      title: 'Garage Frontage Dominance Cap',
      status:
        garageFrontagePct <= er.maxGarageFrontagePct && design.garageWidthM <= er.maxGarageWidthM
          ? 'pass'
          : 'fail',
      measured: `${design.garageWidthM.toFixed(1)} m (${garageFrontagePct.toFixed(1)}%)`,
      required: `<= ${er.maxGarageFrontagePct}% & <= ${er.maxGarageWidthM.toFixed(1)} m`,
      clauseRef: `${estate.estateName} DAP — Garage Width Limit`,
      remediationHint: `Reduce garage width to <= ${Math.min(er.maxGarageWidthM, (lot.widthM * er.maxGarageFrontagePct) / 100).toFixed(1)} m.`,
    },
    {
      id: 'g1-garage-stepback',
      gate: 'gate-1-estate',
      codeFamily: 'Estate DAP',
      title: 'Garage Recess Behind Front Facade',
      status: design.garageSetbackBehindFacadeM >= er.garageSetbackBehindFacadeM ? 'pass' : 'fail',
      measured: `${Math.round(design.garageSetbackBehindFacadeM * 1000)} mm`,
      required: `>= ${Math.round(er.garageSetbackBehindFacadeM * 1000)} mm`,
      clauseRef: `${estate.estateName} DAP — Garage Articulation`,
      remediationHint: `Set garage back at least ${Math.round(er.garageSetbackBehindFacadeM * 1000)} mm behind primary facade.`,
    },
    {
      id: 'g1-site-cover',
      gate: 'gate-1-estate',
      codeFamily: 'Estate DAP',
      title: 'Estate Maximum Site Coverage',
      status: siteCoveragePct <= er.maxSiteCoveragePct ? 'pass' : 'fail',
      measured: `${siteCoveragePct.toFixed(1)}%`,
      required: `<= ${er.maxSiteCoveragePct}%`,
      clauseRef: `${estate.estateName} DAP — Site Coverage`,
      remediationHint: `Increase setbacks or move living area to upper floor to stay <= ${er.maxSiteCoveragePct}%.`,
    },
    {
      id: 'g1-pos',
      gate: 'gate-1-estate',
      codeFamily: 'Estate DAP',
      title: 'Private Open Space & Deep Soil',
      status:
        privateOpenSpaceSqm >= er.minPrivateOpenSpaceSqm && deepSoilPct >= er.minDeepSoilPct
          ? 'pass'
          : 'fail',
      measured: `${privateOpenSpaceSqm.toFixed(0)} m² POS · ${deepSoilPct.toFixed(0)}% deep soil`,
      required: `>= ${er.minPrivateOpenSpaceSqm} m² POS · >= ${er.minDeepSoilPct}% deep soil`,
      clauseRef: `${estate.estateName} DAP — Landscaping & POS`,
      remediationHint: `Increase rear setback to expand Private Open Space >= ${er.minPrivateOpenSpaceSqm} m².`,
    },
    {
      id: 'g1-roof-palette',
      gate: 'gate-1-estate',
      codeFamily: 'Estate DAP',
      title: 'Roof Pitch & Solar Reflectance Palette',
      status:
        (design.roofType === 'flat-parapet' || design.roofPitchDeg >= er.minRoofPitchDeg) &&
        (!er.prohibitDarkRoof || design.roofColour !== 'Monument (Dark)')
          ? 'pass'
          : 'fail',
      measured: `${design.roofPitchDeg}° · ${design.roofColour}`,
      required: er.prohibitDarkRoof
        ? `>= ${er.minRoofPitchDeg}° · Light/Med roof (No dark roof)`
        : `>= ${er.minRoofPitchDeg}° pitch or articulated parapet`,
      clauseRef: `${estate.estateName} DAP — Roof Form & Cool Roof Policy`,
      remediationHint: er.prohibitDarkRoof
        ? `Select a light/medium Colorbond colour (e.g. Surfmist) and pitch >= ${er.minRoofPitchDeg}°.`
        : `Set roof pitch >= ${er.minRoofPitchDeg}°.`,
    },
    {
      id: 'g1-driveway',
      gate: 'gate-1-estate',
      codeFamily: 'Estate DAP',
      title: 'Driveway & Crossover Width',
      status: design.drivewayWidthM <= er.maxDrivewayWidthM ? 'pass' : 'fail',
      measured: `${design.drivewayWidthM.toFixed(1)} m`,
      required: `<= ${er.maxDrivewayWidthM.toFixed(1)} m`,
      clauseRef: `${estate.estateName} DAP — Driveway Crossover`,
      remediationHint: `Narrow driveway to <= ${er.maxDrivewayWidthM.toFixed(1)} m.`,
    },
  ];

  if (lot.frontageType === 'corner' && er.cornerWrapAroundRequired) {
    gate1Checks.push({
      id: 'g1-corner-wrap',
      gate: 'gate-1-estate',
      codeFamily: 'Estate DAP',
      title: 'Corner Lot Secondary Street Articulation',
      status:
        design.cornerArticulationEnabled &&
        Math.min(design.sideLeftSetbackM, design.sideRightSetbackM) >= er.minSecondaryStreetSetbackM
          ? 'pass'
          : 'fail',
      measured: `${Math.min(design.sideLeftSetbackM, design.sideRightSetbackM).toFixed(1)} m · Wrap ${design.cornerArticulationEnabled ? 'ON' : 'OFF'}`,
      required: `>= ${er.minSecondaryStreetSetbackM.toFixed(1)} m secondary setback + facade wrap`,
      clauseRef: `${estate.estateName} DAP — Corner Lot Rule`,
      remediationHint: `Enable corner facade wrap and maintain >= ${er.minSecondaryStreetSetbackM.toFixed(1)} m secondary street setback.`,
    });
  }

  // ---------------- GATE 2: STATUTORY NCC 2022 + 8-STATE SITING ----------------
  const minSideActual = Math.min(design.sideLeftSetbackM, design.sideRightSetbackM);
  const sideRequired =
    lot.frontageType === 'zero-lot' && er.zeroLotPermitted ? 0 : stateCode.minSideSetbackM;
  const livableFailStatus: 'fail' | 'advisory' = stateCode.nccLivablePartH8Mandatory
    ? 'fail'
    : 'advisory';

  const gate2Checks: ComplianceCheckItem[] = [
    {
      id: 'g2-state-siting',
      gate: 'gate-2-statutory',
      codeFamily: 'State Siting Code',
      title: `${stateCode.shortName} Setbacks & Site Cover`,
      status:
        design.frontSetbackM >= stateCode.minFrontSetbackM &&
        minSideActual >= sideRequired &&
        design.rearSetbackM >= Math.max(stateCode.minRearSetbackM, lot.rearEasementM) &&
        siteCoveragePct <= stateCode.maxSiteCoveragePct
          ? 'pass'
          : 'fail',
      measured: `Front ${design.frontSetbackM.toFixed(1)}m · Side ${minSideActual.toFixed(1)}m · Cover ${siteCoveragePct.toFixed(1)}%`,
      required: `Front >= ${stateCode.minFrontSetbackM.toFixed(1)}m · Side >= ${sideRequired.toFixed(1)}m · Cover <= ${stateCode.maxSiteCoveragePct}%`,
      clauseRef: stateCode.clauseRef,
      remediationHint: `Adjust dwelling envelope to comply with ${stateCode.shortName} and rear easement (${lot.rearEasementM.toFixed(1)}m).`,
    },
    {
      id: 'g2-height',
      gate: 'gate-2-statutory',
      codeFamily: 'State Siting Code',
      title: 'Maximum Statutory Building Height',
      status: estimatedHeightM <= governingMaxHeightM ? 'pass' : 'fail',
      measured: `${estimatedHeightM.toFixed(2)} m`,
      required: `<= ${governingMaxHeightM.toFixed(1)} m`,
      clauseRef: `${stateCode.clauseRef} & Estate Height Limit`,
      remediationHint: `Lower roof pitch or ceiling heights to remain under ${governingMaxHeightM.toFixed(1)} m.`,
    },
    {
      id: 'g2-ncc-corridor',
      gate: 'gate-2-statutory',
      codeFamily: 'ABCB Livable Housing',
      title: 'Entry-Level Corridor Clear Width',
      status: design.entryCorridorWidthMm >= 1000 ? 'pass' : livableFailStatus,
      measured: `${design.entryCorridorWidthMm} mm`,
      required: '>= 1000 mm clear width',
      clauseRef: 'NCC 2022 Vol 2 Part H8 · ABCB Livable Std §3',
      remediationHint: 'Widen entrance connecting corridor to at least 1000 mm clear.',
    },
    {
      id: 'g2-ncc-doors',
      gate: 'gate-2-statutory',
      codeFamily: 'ABCB Livable Housing',
      title: 'Entrance & Ground Door Clear Openings',
      status:
        design.entryDoorClearWidthMm >= 820 && design.internalDoorClearWidthMm >= 820
          ? 'pass'
          : livableFailStatus,
      measured: `Entry ${design.entryDoorClearWidthMm} mm · Internal ${design.internalDoorClearWidthMm} mm`,
      required: '>= 820 mm clear opening (typically 870 mm leaf)',
      clauseRef: 'NCC 2022 Vol 2 Part H8 · ABCB Livable Std §3',
      remediationHint: 'Increase entry and ground-level door clear openings to >= 820 mm.',
    },
    {
      id: 'g2-ncc-sanitary',
      gate: 'gate-2-statutory',
      codeFamily: 'ABCB Livable Housing',
      title: 'Ground Sanitary, Hobless Shower & Step-Free Access',
      status:
        design.stepFreeEntry &&
        design.hoblessShower &&
        design.reinforcedBathWalls &&
        design.groundWcClearanceMm >= 1200
          ? 'pass'
          : livableFailStatus,
      measured: `WC ${design.groundWcClearanceMm} mm · Step-free ${design.stepFreeEntry ? 'Yes' : 'No'} · Hobless ${design.hoblessShower ? 'Yes' : 'No'}`,
      required: '>= 1200 mm WC front clearance · Step-free entry · Hobless shower · Reinforced walls',
      clauseRef: 'NCC 2022 Vol 2 Part H8 · ABCB Livable Std §1, §4–§6',
      remediationHint: 'Enable step-free access, hobless shower, reinforced walls, and >= 1200 mm WC clearance.',
    },
    {
      id: 'g2-ncc-ceiling',
      gate: 'gate-2-statutory',
      codeFamily: 'NCC 2022 Vol 2',
      title: 'Habitable Room Ceiling Height',
      status:
        design.ceilingHeightGroundMm >= 2400 &&
        (design.storeys === 1 || design.ceilingHeightUpperMm >= 2400)
          ? 'pass'
          : 'fail',
      measured:
        design.storeys === 2
          ? `Ground ${design.ceilingHeightGroundMm} mm · Upper ${design.ceilingHeightUpperMm} mm`
          : `${design.ceilingHeightGroundMm} mm`,
      required: '>= 2400 mm habitable rooms (>= 2100 mm wet areas)',
      clauseRef: 'NCC 2022 Vol 2 Housing Provisions Part 10.3',
      remediationHint: 'Set habitable room ceiling heights to at least 2400 mm.',
    },
    {
      id: 'g2-ncc-light-vent',
      gate: 'gate-2-statutory',
      codeFamily: 'NCC 2022 Vol 2',
      title: 'Natural Light & Openable Ventilation',
      status:
        design.habitableGlazingPct >= 10 && design.ventilationOpenablePct >= 5 ? 'pass' : 'fail',
      measured: `Light ${design.habitableGlazingPct.toFixed(1)}% · Vent ${design.ventilationOpenablePct.toFixed(1)}%`,
      required: 'Light >= 10% floor area · Openable vent >= 5%',
      clauseRef: 'NCC 2022 Vol 2 Housing Provisions Parts 10.5 & 10.6',
      remediationHint: 'Increase habitable window glazing >= 10% and openable sash area >= 5%.',
    },
    {
      id: 'g2-bal',
      gate: 'gate-2-statutory',
      codeFamily: 'AS 3959 Bushfire',
      title: 'Bushfire Attack Level (AS 3959) Envelope',
      status: lot.balRating === 'BAL-FZ' ? 'advisory' : 'pass',
      measured: `${lot.balRating} (${balPremiumAud > 0 ? `+$${balPremiumAud.toLocaleString('en-AU')} spec allowance` : 'Standard glazing'})`,
      required:
        lot.balRating === 'BAL-FZ'
          ? 'Flame Zone requires specialist fire engineer performance solution'
          : `AS 3959 construction detailing for ${lot.balRating}`,
      clauseRef: 'AS 3959:2018 Construction in Bushfire-Prone Areas',
      remediationHint:
        lot.balRating === 'BAL-FZ'
          ? 'Engage accredited bushfire consultant for BAL-FZ glazing, shutters, and non-combustible external envelope.'
          : 'Verify metal ember mesh screens and BAL-rated glazing schedule.',
    },
  ];

  const gate1PassCount = gate1Checks.filter((c) => c.status === 'pass').length;
  const gate1FailCount = gate1Checks.filter((c) => c.status === 'fail').length;
  const gate2PassCount = gate2Checks.filter((c) => c.status === 'pass').length;
  const gate2FailCount = gate2Checks.filter((c) => c.status === 'fail').length;

  const mandatoryTotal =
    gate1Checks.filter((c) => c.status !== 'advisory').length +
    gate2Checks.filter((c) => c.status !== 'advisory').length;
  const mandatoryPassed =
    gate1Checks.filter((c) => c.status === 'pass').length +
    gate2Checks.filter((c) => c.status === 'pass').length;

  const overallScorePct =
    mandatoryTotal > 0 ? Math.round((mandatoryPassed / mandatoryTotal) * 100) : 100;

  return {
    stateCodeName: stateCode.codeName,
    governingFrontSetbackM,
    governingSideSetbackM,
    governingRearSetbackM,
    governingMaxCoveragePct,
    governingMaxHeightM,
    lotAreaSqm: Number(lotAreaSqm.toFixed(1)),
    footprintSqm,
    totalGfaSqm,
    australianSquares,
    siteCoveragePct,
    privateOpenSpaceSqm,
    deepSoilPct,
    garageFrontagePct,
    estimatedHeightM,
    estimatedBuildCostAud,
    gate1Checks,
    gate2Checks,
    gate1PassCount,
    gate1FailCount,
    gate2PassCount,
    gate2FailCount,
    overallScorePct,
    readyForSubmission: gate1FailCount === 0 && gate2FailCount === 0,
  };
}

/**
 * Deterministic 1-click Auto-Fix solver: computes minimal exact adjustments to
 * clear every failing Gate 1 (Estate DAP) and Gate 2 (NCC 2022 + State Code) check.
 */
export function solveComplianceAutoFix(
  lot: LotGeometry,
  estate: EstateGuidelineProfile,
  design: HomeDesignModel,
): { nextDesign: HomeDesignModel; changes: string[] } {
  const stateCode = getStateStatutoryCode(lot.state, lot.widthM * lot.depthM);
  const er = estate.rules;
  const changes: string[] = [];

  const next: HomeDesignModel = { ...design };

  const reqFront = Math.max(er.minFrontSetbackM, stateCode.minFrontSetbackM);
  if (next.frontSetbackM < reqFront) {
    next.frontSetbackM = Number((reqFront + 0.1).toFixed(1));
    changes.push(`Front setback increased to ${next.frontSetbackM.toFixed(1)} m`);
  }

  const reqSide =
    lot.frontageType === 'corner'
      ? Math.max(er.minSecondaryStreetSetbackM, stateCode.minSideSetbackM)
      : lot.frontageType === 'zero-lot' && er.zeroLotPermitted
        ? 0
        : Math.max(er.minSideSetbackM, stateCode.minSideSetbackM);

  if (next.sideLeftSetbackM < reqSide) {
    next.sideLeftSetbackM = Number(reqSide.toFixed(1));
    changes.push(`Left side setback adjusted to ${next.sideLeftSetbackM.toFixed(1)} m`);
  }
  if (next.sideRightSetbackM < reqSide) {
    next.sideRightSetbackM = Number(reqSide.toFixed(1));
    changes.push(`Right side setback adjusted to ${next.sideRightSetbackM.toFixed(1)} m`);
  }

  const maxGarByPct = Math.floor((lot.widthM * (er.maxGarageFrontagePct / 100) - 0.05) * 10) / 10;
  const maxGarAllowed = Math.max(3.2, Math.min(er.maxGarageWidthM, maxGarByPct));
  if (next.garageWidthM > maxGarAllowed) {
    next.garageWidthM = Number(maxGarAllowed.toFixed(1));
    changes.push(`Garage width trimmed to ${next.garageWidthM.toFixed(1)} m (<= ${er.maxGarageFrontagePct}% frontage)`);
  }

  if (next.garageSetbackBehindFacadeM < er.garageSetbackBehindFacadeM) {
    next.garageSetbackBehindFacadeM = Number(er.garageSetbackBehindFacadeM.toFixed(2));
    changes.push(`Garage recessed ${Math.round(next.garageSetbackBehindFacadeM * 1000)} mm behind facade`);
  }

  if (next.drivewayWidthM > er.maxDrivewayWidthM) {
    next.drivewayWidthM = Number(er.maxDrivewayWidthM.toFixed(1));
    changes.push(`Driveway width reduced to ${next.drivewayWidthM.toFixed(1)} m`);
  }

  // Ensure Rear Setback meets minimum, easement, POS, and site coverage cap
  const minRearForPos = er.minPrivateOpenSpaceSqm / Math.max(6, lot.widthM);
  const maxCoverPct = Math.min(er.maxSiteCoveragePct, stateCode.maxSiteCoveragePct);
  const availW = Math.max(4, lot.widthM - next.sideLeftSetbackM - next.sideRightSetbackM);
  const maxFootprintArea = (lot.widthM * lot.depthM * (maxCoverPct - 1)) / 100;
  const maxFootprintD = maxFootprintArea / availW;
  const minRearForCover = Math.max(0, lot.depthM - next.frontSetbackM - maxFootprintD);
  const minRearForDeepSoil = Math.max(
    0,
    lot.depthM -
      next.frontSetbackM -
      ((lot.widthM * lot.depthM * (1 - (er.minDeepSoilPct + 1) / 100) -
        next.drivewayWidthM * next.frontSetbackM) /
        availW),
  );

  const reqRear = Math.max(
    er.minRearSetbackM,
    stateCode.minRearSetbackM,
    lot.rearEasementM,
    minRearForPos,
    minRearForCover,
    minRearForDeepSoil,
  );
  if (next.rearSetbackM < reqRear) {
    next.rearSetbackM = Number(Math.min(lot.depthM - next.frontSetbackM - 7.5, reqRear + 0.1).toFixed(1));
    changes.push(`Rear setback expanded to ${next.rearSetbackM.toFixed(1)} m for POS & site coverage`);
  }

  if (er.prohibitDarkRoof && next.roofColour === 'Monument (Dark)') {
    next.roofColour = 'Surfmist (Light)';
    changes.push('Roof colour switched to Surfmist (Light) for Cool Roof guideline');
  }

  if (next.roofType !== 'flat-parapet' && next.roofPitchDeg < er.minRoofPitchDeg) {
    next.roofPitchDeg = er.minRoofPitchDeg;
    changes.push(`Roof pitch raised to ${next.roofPitchDeg}°`);
  }

  if (lot.frontageType === 'corner' && er.cornerWrapAroundRequired && !next.cornerArticulationEnabled) {
    next.cornerArticulationEnabled = true;
    changes.push('Enabled corner secondary-street facade wrap-around articulation');
  }

  if (next.entryCorridorWidthMm < 1000) {
    next.entryCorridorWidthMm = 1020;
    changes.push('Entry corridor widened to 1020 mm (NCC 2022 Part H8 >= 1000 mm)');
  }
  if (next.entryDoorClearWidthMm < 820) {
    next.entryDoorClearWidthMm = 870;
    changes.push('Entrance door clear width increased to 870 mm (NCC Part H8 >= 820 mm)');
  }
  if (next.internalDoorClearWidthMm < 820) {
    next.internalDoorClearWidthMm = 820;
    changes.push('Ground internal doorways increased to 820 mm clear');
  }
  if (next.groundWcClearanceMm < 1200) {
    next.groundWcClearanceMm = 1250;
    changes.push('Ground WC circulation increased to 1250 mm clear');
  }
  if (!next.stepFreeEntry || !next.hoblessShower || !next.reinforcedBathWalls) {
    next.stepFreeEntry = true;
    next.hoblessShower = true;
    next.reinforcedBathWalls = true;
    changes.push('Enabled step-free entry, hobless shower & reinforced bathroom walls');
  }
  if (next.ceilingHeightGroundMm < 2400) {
    next.ceilingHeightGroundMm = 2550;
    changes.push('Ground ceiling height raised to 2550 mm (NCC >= 2400 mm)');
  }
  if (next.storeys === 2 && next.ceilingHeightUpperMm < 2400) {
    next.ceilingHeightUpperMm = 2440;
    changes.push('Upper ceiling height raised to 2440 mm (NCC >= 2400 mm)');
  }
  if (next.habitableGlazingPct < 10) {
    next.habitableGlazingPct = 12;
    changes.push('Habitable glazing increased to 12% of floor area');
  }
  if (next.ventilationOpenablePct < 5) {
    next.ventilationOpenablePct = 6;
    changes.push('Openable ventilation sash increased to 6%');
  }

  // Height guard check
  const maxH = Math.min(er.maxBuildingHeightM, stateCode.maxHeightM);
  const checkAfter = evaluateDualGateCompliance(lot, estate, next);
  if (checkAfter.estimatedHeightM > maxH) {
    next.roofPitchDeg = Math.max(er.minRoofPitchDeg, 15);
    next.ceilingHeightGroundMm = Math.min(next.ceilingHeightGroundMm, 2550);
    next.ceilingHeightUpperMm = Math.min(next.ceilingHeightUpperMm, 2440);
    if (evaluateDualGateCompliance(lot, estate, next).estimatedHeightM > maxH) {
      next.roofType = 'flat-parapet';
    }
    changes.push(`Adjusted roof profile to stay beneath ${maxH.toFixed(1)} m height limit`);
  }

  next.rooms = generateParametricRooms(lot, next);
  return { nextDesign: next, changes };
}
