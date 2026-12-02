import { useCallback, useEffect, useRef } from 'react';
import {
  getMga2020FromLng,
  type ChildToHostMessage,
  type CompanionAppId,
  type HostToChildMessage,
  type OSTheme,
  type SiteProject,
} from './types';
import {
  exchangeOsAuthHandoff,
  type HomeLabUserSession,
} from '../data/cloudHomeStore';
import {
  emitActivity as emitZeroPiiActivity,
  type ActivityMetaInput,
} from '../lib/activity';
import {
  APP_FOCUS_THROTTLE_MS,
  createWindowRateLimiter,
  isAllowedHostOrigin,
  logBridgeDrop,
  resolveInitialHostOrigin,
  setVerifiedHostOrigin,
  validateInboundHostMessage,
} from './originGuard';
import type { ComplianceReport, HomeDesignModel, LotGeometry } from '../types/homeDesign';

const APP_ID = 'homelab-au' as const;

export { emitZeroPiiActivity as emitActivity };

export function isHostToChildMessage(data: unknown): data is HostToChildMessage {
  if (!data || typeof data !== 'object') return false;
  const msg = data as Record<string, unknown>;
  if (msg.type === 'OS_THEME_SYNC') {
    return msg.theme === 'dark' || msg.theme === 'light';
  }
  if (msg.type === 'OS_AUTH_HANDOFF') {
    if (typeof msg.handoffCode !== 'string') return false;
    const code = msg.handoffCode.trim();
    return code.length >= 32 && code.length <= 128 && !/\s/.test(code);
  }
  return (
    msg.type === 'OS_INIT' ||
    msg.type === 'OS_PROJECT_SYNC' ||
    msg.type === 'OS_RENDER_STATE' ||
    msg.type === 'OS_PAYLOAD'
  );
}

export interface UseHomeLabBridgeParams {
  projectName: string;
  lot: LotGeometry;
  design: HomeDesignModel;
  report: ComplianceReport;
  onInboundProject: (project: SiteProject) => void;
  onRenderStateChange: (active: boolean) => void;
  onBridgeModeChange: (embedded: boolean) => void;
  onThemeChange?: (theme: OSTheme) => void;
  onAuthSession?: (session: HomeLabUserSession) => void;
}

export function useOSBridge({
  projectName,
  lot,
  design,
  report,
  onInboundProject,
  onRenderStateChange,
  onBridgeModeChange,
  onThemeChange,
  onAuthSession,
}: UseHomeLabBridgeParams) {
  const hostOriginRef = useRef<string | null>(null);
  const readySentRef = useRef<boolean>(false);
  const lastFocusSentAtRef = useRef<number>(0);
  const lastPatchHashRef = useRef<string>('');
  const handledHandoffCodesRef = useRef<Set<string>>(new Set());
  const onAuthSessionRef = useRef(onAuthSession);
  onAuthSessionRef.current = onAuthSession;

  const postToParent = useCallback((message: ChildToHostMessage): boolean => {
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
    onBridgeModeChange(embedded);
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
      postToParent({ type: 'APP_FOCUS', appId: APP_ID });
    };

    const onMessage = (event: MessageEvent) => {
      const verdict = validateInboundHostMessage({ event, rateLimiter });
      if (!verdict.ok) {
        if (!verdict.silent) {
          logBridgeDrop(verdict.reason, verdict.detail);
        }
        return;
      }
      if (!isHostToChildMessage(verdict.data)) {
        logBridgeDrop('invalid_message_type', { origin: verdict.origin });
        return;
      }

      hostOriginRef.current = verdict.origin;
      setVerifiedHostOrigin(verdict.origin);

      const msg = verdict.data;
      if (msg.type === 'OS_INIT') {
        if (!readySentRef.current) {
          readySentRef.current = postToParent({ type: 'APP_READY', appId: APP_ID, version: '1.0.0' });
        }
        if (msg.theme === 'dark' || msg.theme === 'light') {
          onThemeChange?.(msg.theme);
        }
        if (typeof msg.active === 'boolean') {
          onRenderStateChange(msg.active);
        }
        if (msg.project) onInboundProject(msg.project);
      } else if (msg.type === 'OS_THEME_SYNC') {
        if (msg.theme === 'dark' || msg.theme === 'light') {
          onThemeChange?.(msg.theme);
        }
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
      } else if (msg.type === 'OS_PROJECT_SYNC') {
        if (msg.sourceAppId !== APP_ID && msg.project) {
          onInboundProject(msg.project);
        }
      } else if (msg.type === 'OS_RENDER_STATE') {
        onRenderStateChange(msg.active);
      }
    };

    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('message', onMessage);
    if (hostOriginRef.current) {
      readySentRef.current = postToParent({ type: 'APP_READY', appId: APP_ID, version: '1.0.0' });
    }

    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('message', onMessage);
    };
  }, [onBridgeModeChange, onInboundProject, onRenderStateChange, onThemeChange, postToParent]);

  // Debounced outbound PROJECT_PATCH syncing live home massing & build cost to devaware-os
  useEffect(() => {
    const mga = getMga2020FromLng(lot.lng);
    const patch = {
      name: projectName,
      location: {
        address: lot.address,
        lga: lot.lga,
        state: lot.state,
        lat: lot.lat,
        lng: lot.lng,
        mgaZone: mga.mgaZone,
        mgaEpsg: mga.mgaEpsg,
      },
      geometry: {
        parcelId: lot.parcelId,
        grossAreaSqm: report.lotAreaSqm,
        boundaryGeoJson: lot.boundaryGeoJson,
      },
      massing: {
        dwellingYield: 1,
        grossFloorAreaSqm: report.totalGfaSqm,
        netSaleableAreaSqm: Number((report.totalGfaSqm * 0.88).toFixed(1)),
        siteCoveragePct: report.siteCoveragePct,
        maxHeightM: report.estimatedHeightM,
        storeys: design.storeys,
      },
      environment: {
        bushfireAttackLevel: lot.balRating,
      },
      feasibility: {
        totalDevelopmentCostAud: report.estimatedBuildCostAud,
        constructionCostPerSqmAud: Math.round(
          report.estimatedBuildCostAud / Math.max(1, report.totalGfaSqm),
        ),
      },
    };

    const hash = JSON.stringify(patch);
    if (hash === lastPatchHashRef.current) return;

    const timer = window.setTimeout(() => {
      lastPatchHashRef.current = hash;
      postToParent({ type: 'PROJECT_PATCH', patch, sourceAppId: APP_ID });
    }, 280);

    return () => window.clearTimeout(timer);
  }, [design.storeys, lot, postToParent, projectName, report]);

  const openCompanionApp = useCallback(
    (targetAppId: CompanionAppId) => {
      postToParent({
        type: 'OPEN_APP',
        targetAppId,
        appId: targetAppId,
        sourceAppId: APP_ID,
        payload: {
          fromApp: APP_ID,
          state: lot.state,
          gfaSqm: report.totalGfaSqm,
          estimatedBuildCostAud: report.estimatedBuildCostAud,
        },
      });
      postToParent({
        type: 'NOTIFY',
        level: 'info',
        title: `Handoff to ${targetAppId}`,
        message: `Synced ${report.totalGfaSqm} m² (${report.australianSquares} sq) design envelope.`,
      });
    },
    [lot.state, postToParent, report.australianSquares, report.estimatedBuildCostAud, report.totalGfaSqm],
  );

  const requestAuth = useCallback(
    (reason?: string) => {
      postToParent({
        type: 'REQUEST_AUTH',
        appId: APP_ID,
        sourceAppId: APP_ID,
        ...(reason ? { reason } : {}),
      });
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
