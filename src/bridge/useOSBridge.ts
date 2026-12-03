import { useCallback, useEffect, useRef } from 'react';
import {
  createAppFocusMessage,
  createAppReadyMessage,
  createNotifyMessage,
  createOpenAppMessage,
  createRequestAuthMessage,
} from '@development-awareness/lab-contract';
import {
  exchangeOsAuthHandoff,
  type HomeLabUserSession,
} from '../data/cloudHomeStore';
import {
  emitActivity as emitZeroPiiActivity,
  type ActivityMetaInput,
} from '../lib/activity';
import type { ArchitecturalScene } from '../types/architecture';
import type { ComplianceReport, HomeDesignModel, LotGeometry } from '../types/homeDesign';
import {
  APP_FOCUS_THROTTLE_MS,
  createWindowRateLimiter,
  isAllowedHostOrigin,
  logBridgeDrop,
  resolveInitialHostOrigin,
  setVerifiedHostOrigin,
  validateInboundHostMessage,
} from './originGuard';
import {
  APP_ID,
  APP_VERSION,
  buildHomeDesignPatchMessage,
  formatPatchRejectedNotice,
  parseInboundHostMessage,
} from './protocol';
import type {
  CompanionAppId,
  HomeLabOutboundMessage,
  OSTheme,
  OsPatchRejectedMessageV2,
  ProjectV2,
} from './types';

export { emitZeroPiiActivity as emitActivity, formatPatchRejectedNotice };

export function isHostToChildMessage(data: unknown): boolean {
  return parseInboundHostMessage(data, 'validation', { error: () => {}, warn: () => {} }).ok;
}

export interface UseHomeLabBridgeParams {
  lot: LotGeometry;
  design: HomeDesignModel;
  report: ComplianceReport;
  scene?: Pick<ArchitecturalScene, 'dwellingCount' | 'typology'>;
  userDesignEditSeq?: number;
  onInboundProject: (project: ProjectV2) => void;
  onRenderStateChange: (active: boolean) => void;
  onBridgeModeChange: (embedded: boolean) => void;
  onThemeChange?: (theme: OSTheme) => void;
  onAuthSession?: (session: HomeLabUserSession) => void;
  onAuthSignOut?: () => void;
  onPatchRejected?: (rejection: OsPatchRejectedMessageV2) => void;
}

interface PendingDesignPatchSnapshot {
  projectId: string;
  design: HomeDesignModel;
  report: ComplianceReport;
  scene?: Pick<ArchitecturalScene, 'dwellingCount' | 'typology'>;
}

export function useOSBridge({
  lot,
  design,
  report,
  scene,
  userDesignEditSeq = 0,
  onInboundProject,
  onRenderStateChange,
  onBridgeModeChange,
  onThemeChange,
  onAuthSession,
  onAuthSignOut,
  onPatchRejected,
}: UseHomeLabBridgeParams) {
  const hostOriginRef = useRef<string | null>(null);
  const readySentRef = useRef<boolean>(false);
  const lastFocusSentAtRef = useRef<number>(0);
  const handledHandoffCodesRef = useRef<Set<string>>(new Set());

  // Authoritative project tracking: never optimistically advance revision on send.
  const osProjectIdRef = useRef<string | null>(null);
  const osRevisionRef = useRef<number | null>(null);
  const lastSentEditSeqRef = useRef<number>(0);
  const pendingPatchRef = useRef<PendingDesignPatchSnapshot | null>(null);
  const staleRetryCountRef = useRef<number>(0);

  const onInboundProjectRef = useRef(onInboundProject);
  onInboundProjectRef.current = onInboundProject;
  const onRenderStateChangeRef = useRef(onRenderStateChange);
  onRenderStateChangeRef.current = onRenderStateChange;
  const onBridgeModeChangeRef = useRef(onBridgeModeChange);
  onBridgeModeChangeRef.current = onBridgeModeChange;
  const onThemeChangeRef = useRef(onThemeChange);
  onThemeChangeRef.current = onThemeChange;
  const onAuthSessionRef = useRef(onAuthSession);
  onAuthSessionRef.current = onAuthSession;
  const onAuthSignOutRef = useRef(onAuthSignOut);
  onAuthSignOutRef.current = onAuthSignOut;
  const onPatchRejectedRef = useRef(onPatchRejected);
  onPatchRejectedRef.current = onPatchRejected;

  const postToParent = useCallback((message: HomeLabOutboundMessage): boolean => {
    if (typeof window === 'undefined' || !window.parent || window.parent === window) {
      return false;
    }
    const targetOrigin = hostOriginRef.current;
    if (!targetOrigin || !isAllowedHostOrigin(targetOrigin)) {
      return false;
    }
    try {
      window.parent.postMessage(message, targetOrigin);
      return true;
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    const embedded = typeof window !== 'undefined' && window.parent !== window;
    onBridgeModeChangeRef.current(embedded);
    if (!embedded) return;

    const initialOrigin = resolveInitialHostOrigin();
    if (initialOrigin) {
      hostOriginRef.current = initialOrigin;
      setVerifiedHostOrigin(initialOrigin);
    } else {
      hostOriginRef.current = null;
    }
    readySentRef.current = false;

    const rateLimiter = createWindowRateLimiter();

    const onPointerDown = () => {
      const now = Date.now();
      if (now - lastFocusSentAtRef.current < APP_FOCUS_THROTTLE_MS) return;
      lastFocusSentAtRef.current = now;
      postToParent(createAppFocusMessage({ appId: APP_ID }));
    };

    const onMessage = (event: MessageEvent) => {
      const verdict = validateInboundHostMessage({ event, rateLimiter });
      if (!verdict.ok) {
        if (!verdict.silent) {
          logBridgeDrop(verdict.reason, verdict.detail);
        }
        return;
      }

      const parsed = parseInboundHostMessage(verdict.data, verdict.origin);
      if (!parsed.ok) {
        if (parsed.reason !== 'unsupported_protocol_version') {
          logBridgeDrop(parsed.reason, { origin: verdict.origin });
        }
        return;
      }

      hostOriginRef.current = verdict.origin;
      setVerifiedHostOrigin(verdict.origin);

      const msg = parsed.message;
      if (msg.type === 'OS_INIT') {
        if (!readySentRef.current) {
          readySentRef.current = postToParent(
            createAppReadyMessage({ appId: APP_ID, appVersion: APP_VERSION }),
          );
        }
        if (msg.theme) {
          onThemeChangeRef.current?.(msg.theme);
        }
        if (typeof msg.active === 'boolean') {
          onRenderStateChangeRef.current(msg.active);
        }
        if (msg.project) {
          osProjectIdRef.current = msg.project.identity.id;
          osRevisionRef.current = msg.project.identity.revision;
          pendingPatchRef.current = null;
          staleRetryCountRef.current = 0;
          onInboundProjectRef.current(msg.project);
        }
      } else if (msg.type === 'OS_THEME_SYNC') {
        onThemeChangeRef.current?.(msg.theme);
      } else if (msg.type === 'OS_AUTH_HANDOFF') {
        const code = msg.handoffCode.trim();
        if (handledHandoffCodesRef.current.has(code)) {
          return;
        }
        if (handledHandoffCodesRef.current.size > 50) {
          handledHandoffCodesRef.current.clear();
        }
        handledHandoffCodesRef.current.add(code);
        void exchangeOsAuthHandoff(code).then((nextSession) => {
          if (nextSession) {
            onAuthSessionRef.current?.(nextSession);
          }
        });
      } else if (msg.type === 'OS_AUTH_SIGN_OUT') {
        onAuthSignOutRef.current?.();
      } else if (msg.type === 'OS_PROJECT_SYNC') {
        if (msg.sourceAppId === APP_ID) {
          // Commit ack from desktop for our own patch: update known revision only.
          // No rehydration of local inputs, no notice, and no outbound patch.
          const ackRev = msg.revision ?? msg.project?.identity.revision ?? null;
          if (ackRev !== null) {
            osRevisionRef.current = ackRev;
          }
          if (msg.project) {
            osProjectIdRef.current = msg.project.identity.id;
          }
          pendingPatchRef.current = null;
          staleRetryCountRef.current = 0;
          return;
        }
        if (msg.project) {
          osProjectIdRef.current = msg.project.identity.id;
          osRevisionRef.current = msg.revision ?? msg.project.identity.revision;
          onInboundProjectRef.current(msg.project);
        } else if (msg.revision !== null) {
          osRevisionRef.current = msg.revision;
        }
      } else if (msg.type === 'OS_RENDER_STATE') {
        onRenderStateChangeRef.current(msg.active);
      } else if (msg.type === 'OS_PATCH_REJECTED') {
        const rej = msg.message;
        osRevisionRef.current = rej.revision;
        const pending = pendingPatchRef.current;

        if (rej.reason === 'stale_revision' && pending && staleRetryCountRef.current < 1) {
          staleRetryCountRef.current = 1;
          const retryMsg = buildHomeDesignPatchMessage({
            projectId: pending.projectId,
            design: pending.design,
            report: pending.report,
            scene: pending.scene,
            baseRevision: rej.revision,
          });
          if (retryMsg && postToParent(retryMsg)) {
            return;
          }
        }

        pendingPatchRef.current = null;
        staleRetryCountRef.current = 0;
        onPatchRejectedRef.current?.(rej);
      }
    };

    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('message', onMessage);
    if (hostOriginRef.current) {
      readySentRef.current = postToParent(
        createAppReadyMessage({ appId: APP_ID, appVersion: APP_VERSION }),
      );
    }

    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('message', onMessage);
    };
  }, [postToParent]);

  // Debounced outbound Schema v2 design-only PROJECT_PATCH.
  // Strictly gated on explicit user edits (userDesignEditSeq > 0) — NEVER fires on mount,
  // draft hydration, OS_INIT, or OS_PROJECT_SYNC.
  useEffect(() => {
    if (userDesignEditSeq <= 0 || userDesignEditSeq === lastSentEditSeqRef.current) {
      return;
    }

    const timer = window.setTimeout(() => {
      const projectId = osProjectIdRef.current;
      if (!projectId) return;

      const patchMsg = buildHomeDesignPatchMessage({
        projectId,
        design,
        report,
        scene,
        ...(osRevisionRef.current !== null ? { baseRevision: osRevisionRef.current } : {}),
      });
      if (!patchMsg) return;

      lastSentEditSeqRef.current = userDesignEditSeq;
      pendingPatchRef.current = { projectId, design, report, scene };
      staleRetryCountRef.current = 0;
      postToParent(patchMsg);
    }, 280);

    return () => window.clearTimeout(timer);
  }, [design, postToParent, report, scene, userDesignEditSeq]);

  const openCompanionApp = useCallback(
    (targetAppId: CompanionAppId) => {
      postToParent(
        createOpenAppMessage({
          targetAppId,
          sourceAppId: APP_ID,
          context: {
            fromApp: APP_ID,
            state: lot.state,
            gfaSqm: Number(report.totalGfaSqm.toFixed(1)),
            storeys: design.storeys,
          },
        }),
      );
      postToParent(
        createNotifyMessage({
          level: 'info',
          title: `Handoff to ${targetAppId}`,
          message: `Opened ${targetAppId} with ${report.totalGfaSqm} m² (${report.australianSquares} sq) design envelope.`,
        }),
      );
    },
    [design.storeys, lot.state, postToParent, report.australianSquares, report.totalGfaSqm],
  );

  const requestAuth = useCallback(
    (reason?: string) => {
      const cleaned = typeof reason === 'string' ? reason.trim().slice(0, 120) : '';
      postToParent(
        createRequestAuthMessage({
          appId: APP_ID,
          ...(cleaned ? { reason: cleaned } : {}),
        }),
      );
    },
    [postToParent],
  );

  const emitActivity = useCallback(
    (event: string, target?: string, meta?: ActivityMetaInput) => {
      emitZeroPiiActivity(event, target, meta, {
        hostOrigin: hostOriginRef.current ?? undefined,
        postToParent,
      });
    },
    [postToParent],
  );

  return { openCompanionApp, requestAuth, emitActivity };
}
