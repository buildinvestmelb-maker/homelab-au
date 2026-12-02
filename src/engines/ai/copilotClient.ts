import type {
  ComplianceReport,
  EstateGuidelineProfile,
  HomeDesignModel,
  LotGeometry,
} from '../../types/homeDesign';
import {
  solveComplianceAutoFix,
} from '../compliance/dualGateEngine';

export interface CopilotResponse {
  reply: string;
  provider: 'cloud-ai' | 'deterministic-solver';
  proposedActionLabel?: string;
  proposedPatch?: Partial<HomeDesignModel>;
  aiOff?: boolean;
  requiresAuth?: boolean;
  quotaExceeded?: boolean;
  notice?: string;
}

export interface CopilotQueryOptions {
  accessToken?: string | null;
}

/**
 * Local deterministic architectural advisor grounded 100% in active lot,
 * trading estate DAP guidelines, and NCC 2022 + 8-state statutory rules.
 */
export function runDeterministicArchitecturalAdvisor(
  prompt: string,
  lot: LotGeometry,
  estate: EstateGuidelineProfile,
  design: HomeDesignModel,
  report: ComplianceReport,
): CopilotResponse {
  const lower = prompt.toLowerCase();
  const failing = [...report.gate1Checks, ...report.gate2Checks].filter((c) => c.status === 'fail');

  // 1. Fix / resolve compliance request
  if (/(fix|resolve|comply|compliance|error|fail|pass|adjust|remediat)/i.test(lower)) {
    if (failing.length === 0) {
      return {
        provider: 'deterministic-solver',
        reply: `Your home design already passes 100% of Gate 1 (${estate.estateName} DAP) and Gate 2 (NCC 2022 + ${lot.state} siting) checks (${report.totalGfaSqm} m² · ${report.australianSquares} sq). No geometry adjustments are needed.`,
      };
    }
    const { nextDesign, changes } = solveComplianceAutoFix(lot, estate, design);
    return {
      provider: 'deterministic-solver',
      reply: `Prepared a deterministic compliance fix grounded in ${estate.estateName} (${estate.provenance}) and NCC 2022 Vol 2:\n• ${changes.join('\n• ')}`,
      proposedActionLabel: `Apply ${changes.length} Code Fix(es)`,
      proposedPatch: {
        frontSetbackM: nextDesign.frontSetbackM,
        sideLeftSetbackM: nextDesign.sideLeftSetbackM,
        sideRightSetbackM: nextDesign.sideRightSetbackM,
        rearSetbackM: nextDesign.rearSetbackM,
        garageWidthM: nextDesign.garageWidthM,
        garageSetbackBehindFacadeM: nextDesign.garageSetbackBehindFacadeM,
        drivewayWidthM: nextDesign.drivewayWidthM,
        roofColour: nextDesign.roofColour,
        roofPitchDeg: nextDesign.roofPitchDeg,
        roofType: nextDesign.roofType,
        cornerArticulationEnabled: nextDesign.cornerArticulationEnabled,
        entryCorridorWidthMm: nextDesign.entryCorridorWidthMm,
        entryDoorClearWidthMm: nextDesign.entryDoorClearWidthMm,
        internalDoorClearWidthMm: nextDesign.internalDoorClearWidthMm,
        groundWcClearanceMm: nextDesign.groundWcClearanceMm,
        stepFreeEntry: nextDesign.stepFreeEntry,
        hoblessShower: nextDesign.hoblessShower,
        reinforcedBathWalls: nextDesign.reinforcedBathWalls,
        ceilingHeightGroundMm: nextDesign.ceilingHeightGroundMm,
        ceilingHeightUpperMm: nextDesign.ceilingHeightUpperMm,
        habitableGlazingPct: nextDesign.habitableGlazingPct,
        ventilationOpenablePct: nextDesign.ventilationOpenablePct,
      },
    };
  }

  // 2. Double-storey / 2-storey / 5-bed concept request
  if (/(double\s*stor|2\s*stor|two\s*stor|5\s*bed|upper\s*floor)/i.test(lower)) {
    const candidate: HomeDesignModel = {
      ...design,
      storeys: 2,
      bedrooms: Math.max(4, /5\s*bed/i.test(lower) ? 5 : 4),
      bathrooms: 3,
      ceilingHeightGroundMm: 2700,
      ceilingHeightUpperMm: 2550,
    };
    const { nextDesign } = solveComplianceAutoFix(lot, estate, candidate);
    return {
      provider: 'deterministic-solver',
      reply: `Configured a code-compliant 2-storey ${nextDesign.bedrooms}-bedroom concept for ${estate.estateName} (${lot.widthM}m × ${lot.depthM}m). Maintains <= ${report.governingMaxHeightM}m maximum height, >= ${report.governingFrontSetbackM.toFixed(1)}m front setback, and full NCC 2022 Part H8 ground-level accessibility.`,
      proposedActionLabel: `Apply 2-Storey ${nextDesign.bedrooms}-Bed Layout`,
      proposedPatch: {
        storeys: 2,
        bedrooms: nextDesign.bedrooms,
        bathrooms: 3,
        frontSetbackM: nextDesign.frontSetbackM,
        rearSetbackM: nextDesign.rearSetbackM,
        garageWidthM: nextDesign.garageWidthM,
        roofPitchDeg: nextDesign.roofPitchDeg,
        roofType: nextDesign.roofType,
        roofColour: nextDesign.roofColour,
        entryCorridorWidthMm: nextDesign.entryCorridorWidthMm,
        entryDoorClearWidthMm: nextDesign.entryDoorClearWidthMm,
      },
    };
  }

  // 3. Single-storey / family / 4-bed / 3-bed concept request
  if (/(single\s*stor|1\s*stor|4\s*bed|3\s*bed|family\s*home|design\s*a|concept)/i.test(lower)) {
    const beds = /3\s*bed/i.test(lower) ? 3 : 4;
    const candidate: HomeDesignModel = {
      ...design,
      storeys: 1,
      bedrooms: beds,
      bathrooms: 2,
      ceilingHeightGroundMm: 2700,
    };
    const { nextDesign } = solveComplianceAutoFix(lot, estate, candidate);
    return {
      provider: 'deterministic-solver',
      reply: `Prepared a compliant single-storey ${beds}-bedroom Australian family home with rear alfresco for ${estate.estateName} (${lot.state}). Respects ${estate.rules.minFrontSetbackM.toFixed(1)}m front setback, <= ${estate.rules.maxGarageFrontagePct}% garage width cap, and NCC 2022 Livable Housing Silver clearances.`,
      proposedActionLabel: `Apply Single-Storey ${beds}-Bed Concept`,
      proposedPatch: {
        storeys: 1,
        bedrooms: beds,
        bathrooms: 2,
        frontSetbackM: nextDesign.frontSetbackM,
        rearSetbackM: nextDesign.rearSetbackM,
        garageWidthM: nextDesign.garageWidthM,
        roofColour: nextDesign.roofColour,
        entryCorridorWidthMm: nextDesign.entryCorridorWidthMm,
        entryDoorClearWidthMm: nextDesign.entryDoorClearWidthMm,
      },
    };
  }

  // 4. Explain estate guidelines / restrictions
  const clauseSummary = estate.rules.clauses
    .map((c) => `• ${c.code} (${c.title}): ${c.summary}`)
    .join('\n');
  const alertLine =
    failing.length > 0
      ? `\n\nActive alerts to address (${failing.length}): ${failing.map((f) => `${f.title} [${f.clauseRef}]`).join('; ')}. Ask me to "fix all compliance issues" to auto-resolve.`
      : '\n\nCurrent status: 100% Dual-Gate compliant across both Estate DAP and NCC/State rules.';

  return {
    provider: 'deterministic-solver',
    reply: `Active design restrictions for ${estate.estateName} (${lot.state} · ${report.stateCodeName}):\n${clauseSummary}${alertLine}`,
  };
}

export async function queryAiDesignCopilot(
  prompt: string,
  lot: LotGeometry,
  estate: EstateGuidelineProfile,
  design: HomeDesignModel,
  report: ComplianceReport,
  options?: CopilotQueryOptions,
): Promise<CopilotResponse> {
  const trimmed = prompt.trim();
  if (!trimmed) {
    throw new Error('Please enter a design question or instruction for the AI Co-Pilot.');
  }
  if (trimmed.length > 1000) {
    throw new Error('Prompt is too long. Please keep instructions under 1,000 characters.');
  }

  // Always compute deterministic fallback so external outages never lose guidance
  const localResult = runDeterministicArchitecturalAdvisor(trimmed, lot, estate, design, report);

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 9000);
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const token = options?.accessToken?.trim();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const res = await fetch('/api/ai-copilot', {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        prompt: trimmed,
        context: {
          state: lot.state,
          lotWidthM: lot.widthM,
          lotDepthM: lot.depthM,
          frontageType: lot.frontageType,
          balRating: lot.balRating,
          estateName: estate.estateName,
          estateRules: estate.rules,
          stateCodeName: report.stateCodeName,
          failingChecks: [...report.gate1Checks, ...report.gate2Checks]
            .filter((c) => c.status === 'fail')
            .map((c) => ({ title: c.title, measured: c.measured, required: c.required, clauseRef: c.clauseRef })),
        },
      }),
    });
    window.clearTimeout(timer);

    if (res.status === 401) {
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        requiresAuth?: boolean;
      };
      if (data.requiresAuth) {
        return {
          ...localResult,
          requiresAuth: true,
          notice:
            data.error ||
            'Sign in with your free Lab Account to use AI Studio Copilot and renders.',
        };
      }
    }

    if (res.status === 429) {
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        quotaExceeded?: boolean;
      };
      return {
        ...localResult,
        quotaExceeded: Boolean(data.quotaExceeded ?? true),
        notice:
          data.error ||
          'You have reached today’s AI usage limit. CAD, Dual-Gate compliance checks and exports remain unlimited.',
      };
    }

    if (res.status === 503) {
      const data = (await res.json().catch(() => ({}))) as {
        status?: string;
        aiOff?: boolean;
        authUnconfigured?: boolean;
        error?: string;
      };
      if (
        data.status === 'ai_off' ||
        data.aiOff ||
        data.status === 'auth_unconfigured' ||
        data.authUnconfigured
      ) {
        return {
          ...localResult,
          aiOff: true,
          notice:
            data.error ||
            'AI is off. CAD, Dual-Gate compliance checks, and exports remain available.',
        };
      }
      if (data.error) {
        return {
          ...localResult,
          notice: data.error,
        };
      }
    }

    if (res.ok) {
      const data = (await res.json()) as {
        status?: string;
        aiOff?: boolean;
        error?: string;
        reply?: string;
        provider?: 'cloud-ai' | 'deterministic-solver';
      };
      if (data.status === 'ai_off' || data.aiOff) {
        return {
          ...localResult,
          aiOff: true,
          notice:
            data.error ||
            'AI is off. CAD, Dual-Gate compliance checks, and exports remain available.',
        };
      }
      if (data.reply && data.provider === 'cloud-ai') {
        return {
          reply: data.reply,
          provider: 'cloud-ai',
          proposedActionLabel: localResult.proposedActionLabel,
          proposedPatch: localResult.proposedPatch,
        };
      }
    }
  } catch {
    // Graceful outage fallback to deterministic architectural solver
  }

  return localResult;
}
