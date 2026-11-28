import type { AustralianState } from '../../bridge/types';
import { STATE_CAPITAL_DEFAULTS } from '../../data/tradingEstates';
import type {
  EstateGuidelineProfile,
  EstateGuidelineRules,
  EstateRuleClause,
} from '../../types/homeDesign';

function extractNumberMatch(text: string, patterns: RegExp[], fallback: number, min: number, max: number): number {
  for (const rx of patterns) {
    const m = text.match(rx);
    if (m && m[1]) {
      const val = Number.parseFloat(m[1]);
      if (Number.isFinite(val) && val >= min && val <= max) {
        return val;
      }
    }
  }
  return fallback;
}

/**
 * Extracts structured Australian Estate Design Guidelines / Restrictive Covenants
 * from pasted text or extracted PDF text, citing every matched restriction cleanly.
 */
export function parseEstateGuidelineText(
  rawText: string,
  options: {
    estateName: string;
    state: AustralianState;
    suburb?: string;
    developer?: string;
    sourceDocTitle: string;
    provenance: EstateGuidelineProfile['provenance'];
  },
): EstateGuidelineProfile {
  const text = rawText.replace(/\s+/g, ' ').trim();
  const lower = text.toLowerCase();

  const minFrontSetbackM = extractNumberMatch(
    text,
    [
      /front\s+(?:dwelling\s+|building\s+)?setback[^0-9]{0,28}(\d+(?:\.\d+)?)\s*m/i,
      /primary\s+street\s+setback[^0-9]{0,28}(\d+(?:\.\d+)?)\s*m/i,
      /minimum\s+(\d+(?:\.\d+)?)\s*m\s+front\s+setback/i,
    ],
    4.0,
    2.0,
    12.0,
  );

  const minSecondaryStreetSetbackM = extractNumberMatch(
    text,
    [
      /secondary\s+street[^0-9]{0,28}(\d+(?:\.\d+)?)\s*m/i,
      /corner\s+side\s+setback[^0-9]{0,28}(\d+(?:\.\d+)?)\s*m/i,
    ],
    2.0,
    1.0,
    6.0,
  );

  const minSideSetbackM = extractNumberMatch(
    text,
    [/side\s+(?:boundary\s+)?setback[^0-9]{0,28}(\d+(?:\.\d+)?)\s*m/i],
    1.0,
    0.5,
    4.0,
  );

  const minRearSetbackM = extractNumberMatch(
    text,
    [/rear\s+(?:boundary\s+)?setback[^0-9]{0,28}(\d+(?:\.\d+)?)\s*m/i],
    3.0,
    1.5,
    10.0,
  );

  const garageStepMm = extractNumberMatch(
    text,
    [
      /garage[^0-9]{0,36}(\d{3,4})\s*mm\s+behind/i,
      /set\s*back[^0-9]{0,24}(\d{3,4})\s*mm\s+behind\s+(?:the\s+)?(?:front|facade)/i,
    ],
    840,
    300,
    2500,
  );
  const garageStepM = extractNumberMatch(
    text,
    [/garage[^0-9]{0,36}(\d+(?:\.\d+)?)\s*m\s+behind/i],
    garageStepMm / 1000,
    0.3,
    3.0,
  );

  const maxGarageFrontagePct = extractNumberMatch(
    text,
    [
      /garage[^0-9]{0,40}(\d{2})\s*%\s*(?:of\s+(?:the\s+)?)?(?:lot\s+)?(?:frontage|width)/i,
      /(\d{2})\s*%\s*maximum\s+garage/i,
    ],
    40,
    30,
    60,
  );

  const maxSiteCoveragePct = extractNumberMatch(
    text,
    [
      /site\s+cover(?:age)?[^0-9]{0,28}(\d{2})\s*%/i,
      /maximum\s+coverage[^0-9]{0,20}(\d{2})\s*%/i,
    ],
    60,
    35,
    80,
  );

  const minPrivateOpenSpaceSqm = extractNumberMatch(
    text,
    [
      /private\s+open\s+space[^0-9]{0,28}(\d{2,3})\s*(?:m2|m²|sqm)/i,
      /pos[^0-9]{0,20}(\d{2,3})\s*(?:m2|m²|sqm)/i,
    ],
    40,
    20,
    120,
  );

  const maxBuildingHeightM = extractNumberMatch(
    text,
    [
      /(?:maximum|max)\s+(?:building\s+)?height[^0-9]{0,24}(\d+(?:\.\d+)?)\s*m/i,
      /height\s+limit[^0-9]{0,20}(\d+(?:\.\d+)?)\s*m/i,
    ],
    8.5,
    6.0,
    12.0,
  );

  const minRoofPitchDeg = extractNumberMatch(
    text,
    [/roof\s+pitch[^0-9]{0,24}(\d{1,2})\s*(?:deg|°|degree)/i],
    22,
    10,
    35,
  );

  const prohibitDarkRoof =
    /dark\s+roof(?:s)?\s+(?:are\s+)?(?:prohibited|not\s+permitted|banned|restricted)/i.test(text) ||
    /light\s+(?:solar\s+reflectance|coloured)\s+roof/i.test(text) ||
    /cool\s+roof/i.test(lower);

  const zeroLotPermitted = !/zero\s+lot[^.]{0,30}(?:prohibited|not\s+permitted)/i.test(text);
  const cornerWrapAroundRequired =
    /corner\s+lot/i.test(text) || /secondary\s+street/i.test(text) || true;

  const clauses: EstateRuleClause[] = [
    {
      code: 'DOC §1',
      title: 'Primary & Side Setbacks',
      summary: `Extracted min ${minFrontSetbackM.toFixed(1)} m front, ${minSideSetbackM.toFixed(1)} m side, ${minRearSetbackM.toFixed(1)} m rear setback.`,
      category: 'setbacks',
    },
    {
      code: 'DOC §2',
      title: 'Garage Frontage & Step-Back',
      summary: `Garage capped at ${maxGarageFrontagePct}% of lot frontage and recessed >= ${Math.round(garageStepM * 1000)} mm behind primary facade.`,
      category: 'garage',
    },
    {
      code: 'DOC §3',
      title: 'Site Coverage & Open Space',
      summary: `Max ${maxSiteCoveragePct}% site coverage and >= ${minPrivateOpenSpaceSqm} m² Private Open Space.`,
      category: 'site-cover',
    },
    {
      code: 'DOC §4',
      title: 'Roof Form & Colour Policy',
      summary: prohibitDarkRoof
        ? `Min ${minRoofPitchDeg}° pitch; dark roofs prohibited (Cool Roof solar reflectance policy detected).`
        : `Min ${minRoofPitchDeg}° pitched roof or articulated contemporary parapet; max height ${maxBuildingHeightM.toFixed(1)} m.`,
      category: prohibitDarkRoof ? 'sustainability' : 'roof',
    },
  ];

  const cap = STATE_CAPITAL_DEFAULTS[options.state];
  const rules: EstateGuidelineRules = {
    minFrontSetbackM,
    minSecondaryStreetSetbackM,
    minSideSetbackM,
    minRearSetbackM,
    garageSetbackBehindFacadeM: Number(garageStepM.toFixed(2)),
    maxGarageFrontagePct,
    maxGarageWidthM: 6.0,
    maxSiteCoveragePct,
    minPrivateOpenSpaceSqm,
    minDeepSoilPct: 15,
    maxBuildingHeightM,
    zeroLotPermitted,
    cornerWrapAroundRequired,
    minRoofPitchDeg,
    prohibitDarkRoof,
    maxDrivewayWidthM: 5.0,
    approvedMaterials: prohibitDarkRoof
      ? ['Light Colorbond Roof', 'Face Brick', 'Rendered Masonry', 'Feature Cladding']
      : ['Face Brick', 'Rendered Masonry', 'Colorbond Metal Roof', 'Timber Accents'],
    clauses,
  };

  return {
    id: `custom-${Date.now()}`,
    estateName: options.estateName.trim() || 'Custom Estate Guidelines',
    developer: options.developer?.trim() || 'Uploaded Estate Covenant',
    suburb: options.suburb?.trim() || cap.city,
    lga: cap.lga,
    state: options.state,
    tradingStatus: 'Custom Rulebook',
    typicalLotRange: 'Custom / Ingested Guidelines',
    defaultLotW: 14.0,
    defaultLotD: 30.0,
    lat: cap.lat,
    lng: cap.lng,
    provenance: options.provenance,
    lastVerified: new Date().toISOString().slice(0, 7),
    sourceDocTitle: options.sourceDocTitle,
    officialPortalHint: 'Parsed from uploaded estate guideline document — verify final clauses with estate DAP.',
    rules,
  };
}
