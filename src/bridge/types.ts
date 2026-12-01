import type { FeatureCollection, GeoJsonObject } from 'geojson';

export type AustralianState =
  | 'NSW'
  | 'VIC'
  | 'QLD'
  | 'WA'
  | 'SA'
  | 'TAS'
  | 'ACT'
  | 'NT';

export const AUSTRALIAN_STATES: readonly AustralianState[] = [
  'VIC',
  'NSW',
  'QLD',
  'WA',
  'SA',
  'TAS',
  'ACT',
  'NT',
] as const;

export type ParcelIdScheme = 'lot-dp' | 'spi' | 'lot-plan' | 'ct' | 'gnaf';

export interface Mga2020Zone {
  mgaZone: number;
  mgaEpsg: string;
}

/**
 * Computes the GDA2020 / MGA2020 zone and EPSG code (Zones 49–56 / EPSG:7849–7856)
 * from longitude, matching the locked @devaware/os-bridge contract.
 */
export function getMga2020FromLng(lng: number): Mga2020Zone {
  const rawZone = Math.floor((lng + 180) / 6) + 1;
  const mgaZone = Math.min(56, Math.max(49, rawZone));
  return {
    mgaZone,
    mgaEpsg: `EPSG:${7800 + mgaZone}`,
  };
}

export interface SiteLocation {
  address?: string;
  lga?: string;
  state: AustralianState;
  lat: number;
  lng: number;
  mgaZone: number;
  mgaEpsg: string;
}

export interface SiteGeometry {
  parcelId?: string;
  parcelIdScheme?: ParcelIdScheme;
  boundaryGeoJson?: FeatureCollection | GeoJsonObject;
  exclusionMasksGeoJson?: FeatureCollection | GeoJsonObject;
  grossAreaSqm?: number;
  netDevelopableAreaSqm?: number;
}

export interface SiteEarthworks {
  cutVolumeM3?: number;
  fillVolumeM3?: number;
  netBalanceM3?: number;
  finishedFloorLevelAHD?: number;
  updatedByApp?: string;
}

export interface SiteMassing {
  lotYield?: number;
  dwellingYield?: number;
  grossFloorAreaSqm?: number;
  netSaleableAreaSqm?: number;
  siteCoveragePct?: number;
  maxHeightM?: number;
  fsr?: number;
  storeys?: number;
  zoningCode?: string;
  footprintsGeoJson?: FeatureCollection;
}

export interface SiteEnvironment {
  bushfireAttackLevel?:
    | 'BAL-LOW'
    | 'BAL-12.5'
    | 'BAL-19'
    | 'BAL-29'
    | 'BAL-40'
    | 'BAL-FZ';
  floodOverlay?: boolean;
  solarExposureHrs?: number;
  windRegion?: 'A' | 'B' | 'C' | 'D';
  climateZone?: string;
}

export interface SiteFeasibility {
  grossRealisationAud?: number;
  totalDevelopmentCostAud?: number;
  constructionCostPerSqmAud?: number;
  residualLandValueAud?: number;
}

export interface SiteProject {
  projectId: string;
  name: string;
  updatedAt: string;
  location: SiteLocation;
  geometry: SiteGeometry;
  earthworks?: SiteEarthworks;
  massing?: SiteMassing;
  environment?: SiteEnvironment;
  feasibility?: SiteFeasibility;
}

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends object
    ? T[K] extends Array<unknown>
      ? T[K]
      : DeepPartial<T[K]>
    : T[K];
};

export type ToastLevel = 'info' | 'success' | 'warning' | 'error';

export type ChildToHostMessage =
  | { type: 'APP_READY'; appId?: string; version?: string }
  | { type: 'APP_FOCUS'; appId?: string }
  | {
      type: 'OPEN_APP';
      appId?: string;
      targetAppId?: string;
      sourceAppId?: string;
      payload?: Record<string, unknown>;
    }
  | {
      type: 'PROJECT_PATCH';
      patch: DeepPartial<SiteProject>;
      sourceAppId?: string;
    }
  | {
      type: 'NOTIFY';
      level?: ToastLevel;
      title: string;
      message?: string;
    }
  | {
      type: 'REQUEST_AUTH';
      appId?: string;
      sourceAppId?: string;
      reason?: string;
    }
  | {
      type: 'APP_ACTIVITY';
      appId?: string;
      source: 'home';
      event: string;
      target?: string;
      meta?: Record<string, string | number | boolean>;
      sessionId: string;
      ts: string;
    };

export type OSTheme = 'dark' | 'light';

export type CompanionAppId =
  | 'cutsheet-au'
  | 'enviro-sim-au'
  | 'feaso-os'
  | 'feasolab-au'
  | 'formgen-au'
  | 'property-ai-academy';

export type HostToChildMessage =
  | {
      type: 'OS_INIT';
      theme?: OSTheme;
      project: SiteProject;
      active: boolean;
      appId: string;
      windowId: string;
      payload?: Record<string, unknown>;
    }
  | { type: 'OS_THEME_SYNC'; theme: OSTheme }
  | { type: 'OS_PAYLOAD'; payload: Record<string, unknown> }
  | {
      type: 'OS_AUTH_HANDOFF';
      handoffCode: string;
      appId?: string;
      expiresAt?: string;
    }
  | {
      type: 'OS_PROJECT_SYNC';
      project: SiteProject;
      sourceAppId?: string;
      updatedAt: string;
    }
  | {
      type: 'OS_RENDER_STATE';
      active: boolean;
      reason?: 'focus' | 'blur' | 'minimize' | 'restore' | 'init';
    };
