import { useCallback, useEffect, useRef } from 'react';
import {
  getMga2020FromLng,
  type ChildToHostMessage,
  type CompanionAppId,
  type HostToChildMessage,
  type OSTheme,
  type SiteProject,
} from './types';
import type { ComplianceReport, HomeDesignModel, LotGeometry } from '../types/homeDesign';

const APP_ID = 'homelab-au' as const;

export function isHostToChildMessage(data: unknown): data is HostToChildMessage {
  if (!data || typeof data !== 'object') return false;
  const msg = data as Record<string, unknown>;
  if (msg.type === 'OS_THEME_SYNC') {
    return msg.theme === 'dark' || msg.theme === 'light';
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
}: UseHomeLabBridgeParams) {
  const hostOriginRef = useRef<string>('*');
  const lastPatchHashRef = useRef<string>('');

  const postToParent = useCallback((message: ChildToHostMessage) => {
    if (typeof window === 'undefined' || !window.parent || window.parent === window) {
      return;
    }
    try {
      window.parent.postMessage(message, hostOriginRef.current || '*');
    } catch {
      try {
        window.parent.postMessage(message, '*');
      } catch {
        // Safe standalone no-op
      }
    }
  }, []);

  useEffect(() => {
    const embedded = typeof window !== 'undefined' && window.parent !== window;
    onBridgeModeChange(embedded);

    const onPointerDown = () => {
      postToParent({ type: 'APP_FOCUS', appId: APP_ID });
    };

    const onMessage = (event: MessageEvent) => {
      if (!isHostToChildMessage(event.data)) return;
      if (event.origin && event.origin !== 'null') {
        hostOriginRef.current = event.origin;
      }
      const msg = event.data;
      if (msg.type === 'OS_INIT') {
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
    postToParent({ type: 'APP_READY', appId: APP_ID, version: '1.0.0' });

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

  return { openCompanionApp };
}
