import {
  CURRENT_PROTOCOL_MAJOR,
  CURRENT_PROTOCOL_VERSION,
  PREVIOUS_PROTOCOL_MAJOR,
  createProjectPatchMessage,
  logUnsupportedProtocolError,
  projectV1ToV2,
  validateChildToHostMessage,
  validateHostToChildMessage,
  validateProjectPatchV2,
  validateProtocolVersion,
  type HostToChildMessageV2,
  type OsPatchRejectedMessageV2,
  type ProjectDesign,
  type ProjectPatchForWriter,
  type ProjectPatchMessageV2,
  type ProjectV2,
  type ThemeMode,
} from '@development-awareness/lab-contract';
import type { ArchitecturalScene } from '../types/architecture';
import type { ComplianceReport, HomeDesignModel } from '../types/homeDesign';

export const APP_ID = 'homelab-au' as const;
export const APP_VERSION = '5.0.0' as const;

export type NormalizedHostMessage =
  | {
      type: 'OS_INIT';
      protocolMajor: 1 | 2;
      theme: ThemeMode | null;
      project: ProjectV2 | null;
      active: boolean | null;
    }
  | {
      type: 'OS_PROJECT_SYNC';
      protocolMajor: 1 | 2;
      sourceAppId: string | null;
      project: ProjectV2 | null;
      revision: number | null;
    }
  | {
      type: 'OS_THEME_SYNC';
      protocolMajor: 1 | 2;
      theme: ThemeMode;
    }
  | {
      type: 'OS_AUTH_HANDOFF';
      protocolMajor: 1 | 2;
      handoffCode: string;
    }
  | {
      type: 'OS_AUTH_SIGN_OUT';
      protocolMajor: 1 | 2;
      appId: string | null;
    }
  | {
      type: 'OS_RENDER_STATE';
      protocolMajor: 1 | 2;
      active: boolean;
    }
  | {
      type: 'OS_PATCH_REJECTED';
      protocolMajor: 2;
      message: OsPatchRejectedMessageV2;
    };

export type InboundHostParseResult =
  | { ok: true; message: NormalizedHostMessage }
  | {
      ok: false;
      reason:
        | 'invalid_shape'
        | 'unsupported_protocol_version'
        | 'removed_message_type'
        | 'validation_failed'
        | 'unknown_message_type';
      logLine?: string;
    };

function parseTheme(value: unknown): ThemeMode | null {
  return value === 'dark' || value === 'light' ? value : null;
}

function parseHandoffCode(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed.length < 32 || trimmed.length > 128 || /\s/.test(trimmed)) return null;
  return trimmed;
}

function normalizeLegacyOrV2Project(raw: unknown): ProjectV2 | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const v2Check = validateHostToChildMessage(
    {
      protocolVersion: CURRENT_PROTOCOL_VERSION,
      type: 'OS_PROJECT_SYNC',
      sourceAppId: 'lab-os',
      revision: 1,
      updatedAt: '2026-12-01T00:00:00.000Z',
      project: raw,
    },
    { appId: APP_ID },
  );
  if (v2Check.ok && v2Check.value.type === 'OS_PROJECT_SYNC') {
    return v2Check.value.project;
  }
  const migrated = projectV1ToV2(raw, {
    actorId: 'lab-os',
    source: 'homelab-v1-host-compat',
  });
  return migrated.ok ? migrated.value : null;
}

function mapValidatedV2HostMessage(msg: HostToChildMessageV2): NormalizedHostMessage {
  switch (msg.type) {
    case 'OS_INIT':
      return {
        type: 'OS_INIT',
        protocolMajor: 2,
        theme: msg.theme,
        project: msg.project,
        active: msg.active,
      };
    case 'OS_PROJECT_SYNC':
      return {
        type: 'OS_PROJECT_SYNC',
        protocolMajor: 2,
        sourceAppId: msg.sourceAppId,
        project: msg.project,
        revision: msg.revision,
      };
    case 'OS_THEME_SYNC':
      return {
        type: 'OS_THEME_SYNC',
        protocolMajor: 2,
        theme: msg.theme,
      };
    case 'OS_AUTH_HANDOFF':
      return {
        type: 'OS_AUTH_HANDOFF',
        protocolMajor: 2,
        handoffCode: msg.handoffCode,
      };
    case 'OS_AUTH_SIGN_OUT':
      return {
        type: 'OS_AUTH_SIGN_OUT',
        protocolMajor: 2,
        appId: msg.appId,
      };
    case 'OS_RENDER_STATE':
      return {
        type: 'OS_RENDER_STATE',
        protocolMajor: 2,
        active: msg.active,
      };
    case 'OS_PATCH_REJECTED':
      return {
        type: 'OS_PATCH_REJECTED',
        protocolMajor: 2,
        message: msg,
      };
  }
}

function parseLegacyV1HostMessage(msg: Record<string, unknown>): InboundHostParseResult {
  switch (msg.type) {
    case 'OS_INIT': {
      const project = msg.project ? normalizeLegacyOrV2Project(msg.project) : null;
      return {
        ok: true,
        message: {
          type: 'OS_INIT',
          protocolMajor: 1,
          theme: parseTheme(msg.theme),
          project,
          active: typeof msg.active === 'boolean' ? msg.active : null,
        },
      };
    }
    case 'OS_PROJECT_SYNC': {
      const project = msg.project ? normalizeLegacyOrV2Project(msg.project) : null;
      return {
        ok: true,
        message: {
          type: 'OS_PROJECT_SYNC',
          protocolMajor: 1,
          sourceAppId: typeof msg.sourceAppId === 'string' ? msg.sourceAppId : null,
          project,
          revision:
            typeof msg.revision === 'number' && Number.isInteger(msg.revision)
              ? msg.revision
              : project?.identity.revision ?? null,
        },
      };
    }
    case 'OS_THEME_SYNC': {
      const theme = parseTheme(msg.theme);
      if (!theme) return { ok: false, reason: 'validation_failed' };
      return { ok: true, message: { type: 'OS_THEME_SYNC', protocolMajor: 1, theme } };
    }
    case 'OS_AUTH_HANDOFF': {
      const handoffCode = parseHandoffCode(msg.handoffCode);
      if (!handoffCode) return { ok: false, reason: 'validation_failed' };
      return { ok: true, message: { type: 'OS_AUTH_HANDOFF', protocolMajor: 1, handoffCode } };
    }
    case 'OS_AUTH_SIGN_OUT':
      return {
        ok: true,
        message: {
          type: 'OS_AUTH_SIGN_OUT',
          protocolMajor: 1,
          appId: typeof msg.appId === 'string' ? msg.appId : null,
        },
      };
    case 'OS_RENDER_STATE':
      if (typeof msg.active !== 'boolean') return { ok: false, reason: 'validation_failed' };
      return {
        ok: true,
        message: { type: 'OS_RENDER_STATE', protocolMajor: 1, active: msg.active },
      };
    default:
      return { ok: false, reason: 'unknown_message_type' };
  }
}

export function parseInboundHostMessage(
  raw: unknown,
  origin = 'unknown',
  logger: { error?: (line: string) => void; warn?: (line: string) => void } = console,
): InboundHostParseResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, reason: 'invalid_shape' };
  }
  const msg = raw as Record<string, unknown>;
  const msgType = typeof msg.type === 'string' ? msg.type.trim() : '';
  if (!msgType) return { ok: false, reason: 'invalid_shape' };
  if (msgType === 'OS_PAYLOAD') return { ok: false, reason: 'removed_message_type' };

  if (msg.protocolVersion !== undefined) {
    const versionCheck = validateProtocolVersion(msg.protocolVersion, {
      appId: APP_ID,
      type: msgType,
      origin,
    });
    if (!versionCheck.ok) {
      const logLine = logUnsupportedProtocolError(versionCheck, logger);
      return { ok: false, reason: 'unsupported_protocol_version', logLine };
    }
    if (versionCheck.major === CURRENT_PROTOCOL_MAJOR) {
      const checked = validateHostToChildMessage(raw, { appId: APP_ID, origin });
      if (!checked.ok) {
        return {
          ok: false,
          reason:
            checked.reason === 'unknown_message_type'
              ? 'unknown_message_type'
              : 'validation_failed',
        };
      }
      return { ok: true, message: mapValidatedV2HostMessage(checked.value) };
    }
    if (versionCheck.major !== PREVIOUS_PROTOCOL_MAJOR) {
      const logLine = logUnsupportedProtocolError(
        { received: msg.protocolVersion, appId: APP_ID, type: msgType, origin },
        logger,
      );
      return { ok: false, reason: 'unsupported_protocol_version', logLine };
    }
  }

  return parseLegacyV1HostMessage(msg);
}

/**
 * Extracts the strictly owned Schema v2 `design` section values from Home.lab's scene,
 * compliance model, and deterministic report. Never writes identity, site, environment,
 * terrain, or feasibility.
 */
export function buildHomeDesignValues(
  design: HomeDesignModel,
  report: ComplianceReport,
  scene?: Pick<ArchitecturalScene, 'dwellingCount' | 'typology'>,
): ProjectDesign {
  const gfaSqm = Number.isFinite(report.totalGfaSqm)
    ? Math.max(0, Number(report.totalGfaSqm.toFixed(1)))
    : 0;
  const nsaSqm = Number((gfaSqm * 0.88).toFixed(1));
  const siteCoveragePct = Number.isFinite(report.siteCoveragePct)
    ? Math.min(100, Math.max(0, Number(report.siteCoveragePct.toFixed(1))))
    : null;
  const heightM = Number.isFinite(report.estimatedHeightM)
    ? Math.max(0, Number(report.estimatedHeightM.toFixed(2)))
    : null;
  const yieldVal =
    scene && typeof scene.dwellingCount === 'number' && Number.isFinite(scene.dwellingCount)
      ? Math.max(0, Math.round(scene.dwellingCount))
      : 1;
  const storeys = Math.max(1, Math.round(design.storeys));
  const carBays =
    typeof design.carSpaces === 'number' && Number.isFinite(design.carSpaces)
      ? Math.max(0, Math.round(design.carSpaces))
      : null;
  const chosenOption =
    scene && typeof scene.typology === 'string' && scene.typology.trim()
      ? scene.typology.trim().slice(0, 120)
      : null;

  return {
    yield: yieldVal,
    gfaSqm,
    nsaSqm,
    siteCoveragePct,
    heightM,
    storeys,
    carBays,
    chosenOption,
  };
}

export function buildHomeDesignPatchMessage(params: {
  projectId: string;
  design: HomeDesignModel;
  report: ComplianceReport;
  scene?: Pick<ArchitecturalScene, 'dwellingCount' | 'typology'>;
  baseRevision?: number;
  nowIso?: string;
}): ProjectPatchMessageV2<typeof APP_ID> | null {
  const nowIso = params.nowIso ?? new Date().toISOString();
  const designSection = buildHomeDesignValues(params.design, params.report, params.scene);

  const patch: ProjectPatchForWriter<typeof APP_ID> = {
    design: designSection,
    provenance: {
      'design.yield': {
        actorKind: 'person',
        actorId: APP_ID,
        at: nowIso,
        source: 'homelab-au studio design edit',
        confidence: 'verified',
      },
      'design.gfaSqm': {
        actorKind: 'app',
        actorId: APP_ID,
        at: nowIso,
        source: 'homelab-au computeSceneMetrics totalGfaSqm',
        confidence: 'verified',
      },
      'design.nsaSqm': {
        actorKind: 'app',
        actorId: APP_ID,
        at: nowIso,
        source: 'homelab-au derived NSA (88% of GFA)',
        confidence: 'high',
      },
      'design.siteCoveragePct': {
        actorKind: 'app',
        actorId: APP_ID,
        at: nowIso,
        source: 'homelab-au evaluateDualGateCompliance siteCoveragePct',
        confidence: 'verified',
      },
      'design.heightM': {
        actorKind: 'app',
        actorId: APP_ID,
        at: nowIso,
        source: 'homelab-au evaluateDualGateCompliance estimatedHeightM',
        confidence: 'verified',
      },
      'design.storeys': {
        actorKind: 'person',
        actorId: APP_ID,
        at: nowIso,
        source: 'homelab-au studio design storeys',
        confidence: 'verified',
      },
      'design.carBays': {
        actorKind: 'person',
        actorId: APP_ID,
        at: nowIso,
        source: 'homelab-au studio design carSpaces',
        confidence: 'verified',
      },
      'design.chosenOption': {
        actorKind: 'person',
        actorId: APP_ID,
        at: nowIso,
        source: 'homelab-au studio typology selection',
        confidence: 'verified',
      },
    },
  };

  const patchCheck = validateProjectPatchV2(patch, {
    writerId: APP_ID,
    strict: true,
  });
  if (!patchCheck.ok) return null;

  const message = createProjectPatchMessage({
    projectId: params.projectId,
    patch: patchCheck.value,
    ...(params.baseRevision !== undefined ? { baseRevision: params.baseRevision } : {}),
    sourceAppId: APP_ID,
  });

  const msgCheck = validateChildToHostMessage(message, { senderId: APP_ID });
  return msgCheck.ok && msgCheck.value.type === 'PROJECT_PATCH'
    ? (msgCheck.value as ProjectPatchMessageV2<typeof APP_ID>)
    : null;
}

export function formatPatchRejectedNotice(msg: OsPatchRejectedMessageV2): string {
  const paths = msg.rejectedPaths.length > 0 ? msg.rejectedPaths.join(', ') : 'design';
  if (msg.reason === 'stale_revision') {
    return `Lab Computer updated the project to revision ${msg.revision} in another window. Re-synced revision; edit again to push your design changes. Local BIM work remains intact.`;
  }
  if (msg.reason === 'unauthorised_section') {
    return `Lab Computer declined a project update to ${paths} because Home.lab can only update the design section. Your local BIM work remains intact.`;
  }
  return `Lab Computer could not apply the design update (${paths}). Your local BIM work remains intact.`;
}
