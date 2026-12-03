'use client';

import '../../lib/pascalBootstrap';
import { subscribeSceneCommits, useScene } from '@pascal-app/core';
import {
  Editor,
  applySceneGraphToEditor,
  type SceneGraph,
  type SidebarTab,
} from '@pascal-app/editor';
import { useViewer } from '@pascal-app/viewer';
import {
  Building2,
  CheckCircle2,
  Cloud,
  Download,
  Hammer,
  Layers,
  LogOut,
  Package,
  Palette,
  Save,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  AustralianState,
  OsPatchRejectedMessageV2,
  ProjectV2,
} from '../../bridge/types';
import { getMga2020FromLng } from '../../bridge/types';
import { formatPatchRejectedNotice, useOSBridge } from '../../bridge/useOSBridge';
import {
  type HomeLabUserSession,
  clearWorkspaceDraft,
  deleteUserProject,
  getOrCreateGuestSession,
  getPrivateProjectById,
  isSupabaseCloudConfigured,
  listUserProjects,
  loadActiveSession,
  loadWorkspaceDraft,
  saveUserProjectIdempotent,
  saveWorkspaceDraft,
  signOutUser,
} from '../../data/cloudHomeStore';
import { extractSafeFileExtension } from '../../lib/activity';
import {
  ACTIVE_TRADING_ESTATES,
  getEstatesForState,
} from '../../data/tradingEstates';
import { queryAiDesignCopilot } from '../../engines/ai/copilotClient';
import { requestAiRenderEnhancement } from '../../engines/ai/renderClient';
import {
  buildArchitecturalPreset,
  TYPOLOGY_PRESETS,
} from '../../engines/cad/architecturalPresets';
import {
  type GenerativeLotOption,
  solveThreeArchitecturalOptions,
} from '../../engines/cad/generativeLotSolver';
import {
  computeSceneMetrics,
  convertDxfVectorsToWalls,
  syncSceneToComplianceModel,
} from '../../engines/cad/geometryQueries';
import {
  createInitialDesignForEstate,
  evaluateDualGateCompliance,
  solveComplianceAutoFix,
  validateLotBounds,
  validateProjectNameInput,
} from '../../engines/compliance/dualGateEngine';
import type { ImportExecutionResult } from '../../engines/import/importEngine';
import {
  compileArchitecturalSceneToPascal,
  extractArchitecturalSceneFromPascal,
} from '../../engines/pascal/pascalSceneBridge';
import type {
  ArchitecturalScene,
  LifecycleStage,
  StudioTheme,
  TypologyPresetId,
} from '../../types/architecture';
import type {
  AiChatMessage,
  EstateGuidelineProfile,
  HomeDesignModel,
  ImportedAssetSummary,
  LotGeometry,
  SavedHomeProject,
} from '../../types/homeDesign';
import { AuthWelcomeScreen } from '../AuthWelcomeScreen';
import { ElevationsAndSectionView } from '../ElevationsAndSectionView';
import { EstateDiscoveryPanel } from '../EstateDiscoveryPanel';
import { ExportsAndHistoryPanel } from '../ExportsAndHistoryPanel';
import { ImportHubPanel } from '../ImportHubPanel';
import { LotSolverModal } from '../LotSolverModal';
import { SchedulesAndQsPanel } from '../SchedulesAndQsPanel';
import { PascalLotOverlay2D } from './PascalLotOverlay2D';
import { PascalResCodeOverlay3D } from './PascalResCodeOverlay3D';
import {
  HomeLabAuditTabPanel,
  HomeLabBriefTabPanel,
  HomeLabStudioContext,
  type HomeLabStudioContextValue,
  PascalBuildToolsPanel,
  PascalItemsCatalogPanel,
  PascalPaintToolsPanel,
  PascalViewerToolbarLeft,
  PascalViewerToolbarRight,
} from './PascalStudioPanels';

type WorkspaceTab = 'studio' | 'elevations' | 'schedules' | 'estates' | 'imports' | 'exports';

const VALID_TABS: WorkspaceTab[] = [
  'studio',
  'elevations',
  'schedules',
  'estates',
  'imports',
  'exports',
];

const INITIAL_ESTATE = ACTIVE_TRADING_ESTATES[0];

const DEFAULT_LOT: LotGeometry = {
  state: 'VIC',
  widthM: 14.0,
  depthM: 32.0,
  orientationDeg: 0,
  slopePct: 1.2,
  frontageType: 'standard',
  lga: INITIAL_ESTATE.lga,
  address: 'Lot 4218, Woodlea Estate, Aintree VIC 3336',
  parcelId: 'LOT4218\\PS842119',
  lat: INITIAL_ESTATE.lat,
  lng: INITIAL_ESTATE.lng,
  rearEasementM: 2.0,
  sideEasementM: 0,
  balRating: 'BAL-LOW',
};

const PRACTICE_STAGES: Array<{ id: LifecycleStage; label: string; short: string }> = [
  { id: 'studio-y1', label: 'Yr 1 Studio · Concept', short: 'Yr 1 Concept' },
  { id: 'design-dev', label: 'Graduate CAD · Design Dev', short: 'Grad CAD' },
  { id: 'documentation', label: 'Architect · Documentation', short: 'Architect' },
  { id: 'principal', label: '30-Yr Director · Principal', short: '30-Yr Director' },
];

function readTabFromUrl(): WorkspaceTab {
  if (typeof window === 'undefined') return 'studio';
  const raw = new URLSearchParams(window.location.search).get('tab');
  return VALID_TABS.includes(raw as WorkspaceTab) ? (raw as WorkspaceTab) : 'studio';
}

function readProjectIdFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get('project');
}

function getLivePascalGraph(): SceneGraph {
  const s = useScene.getState();
  return {
    nodes: s.nodes,
    rootNodeIds: s.rootNodeIds,
  };
}

function readInitialStudioTheme(): StudioTheme {
  if (typeof window === 'undefined') return 'graphite';
  try {
    return window.localStorage.getItem('da-f-theme') === 'light' ? 'paper' : 'graphite';
  } catch {
    return 'graphite';
  }
}

export function HomeLabPascalStudio() {
  const [session, setSession] = useState<HomeLabUserSession>(
    () => loadActiveSession() ?? getOrCreateGuestSession(),
  );
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [studioTheme, setStudioTheme] = useState<StudioTheme>(() => readInitialStudioTheme());
  const [lifecycleStage, setLifecycleStage] = useState<LifecycleStage>('design-dev');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(() => readTabFromUrl());
  const [showB17Prism, setShowB17Prism] = useState(false);
  const [overlaySyncTick, setOverlaySyncTick] = useState(0);
  const [draftTick, setDraftTick] = useState(0);
  const [solverOpen, setSolverOpen] = useState(false);

  const [projectName, setProjectName] = useState('Woodlea Pavilion Residence — Lot 4218');
  const [projectNotes, setProjectNotes] = useState(
    'Architect-considered 4-bed north-facing Australian Pavilion powered by @pascal-app/editor BIM.',
  );
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);

  const [lot, setLot] = useState<LotGeometry>(DEFAULT_LOT);
  const [lotValidationError, setLotValidationError] = useState<string | null>(null);
  const [estate, setEstate] = useState<EstateGuidelineProfile>(INITIAL_ESTATE);

  const [scene, setScene] = useState<ArchitecturalScene>(() =>
    buildArchitecturalPreset('pavilion-4bed', DEFAULT_LOT, INITIAL_ESTATE),
  );
  const [design, setDesign] = useState<HomeDesignModel>(() => {
    const initScene = buildArchitecturalPreset('pavilion-4bed', DEFAULT_LOT, INITIAL_ESTATE);
    const base = createInitialDesignForEstate(INITIAL_ESTATE, DEFAULT_LOT);
    return syncSceneToComplianceModel(base, DEFAULT_LOT, initScene);
  });

  const [importedAsset, setImportedAsset] = useState<ImportedAssetSummary | null>(null);
  const [savedProjects, setSavedProjects] = useState<SavedHomeProject[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{
    tone: 'ok' | 'err' | 'info';
    text: string;
  } | null>(null);

  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [archVizBusy, setArchVizBusy] = useState(false);
  const [messages, setMessages] = useState<AiChatMessage[]>([
    {
      id: 'welcome-v5',
      role: 'assistant',
      content:
        'Home.lab is running on @pascal-app/editor (2D/3D WebGPU/WebGL BIM). Use Pascal Build tools to draw walls, doors, windows, slabs, or roofs — Gate 1 (Estate DAP) and Gate 2 (NCC 2022 + State Siting) recalculate live.',
      timestamp: new Date().toISOString(),
      provider: 'deterministic-solver',
    },
  ]);

  const [platePreview, setPlatePreview] = useState<{
    dataUrl: string;
    provider: string;
    fileName: string;
    notice?: string;
  } | null>(null);

  const savingRef = useRef(false);
  const archVizBusyRef = useRef(false);
  const syncingToPascalRef = useRef(false);
  const workspaceHydratedRef = useRef(false);
  const resetOnEmptyRef = useRef(false);
  const pendingPascalGraphRef = useRef<SceneGraph | null>(null);
  const lotRef = useRef(lot);
  const sceneRef = useRef(scene);
  const estateRef = useRef(estate);
  const projectNameRef = useRef(projectName);

  lotRef.current = lot;
  sceneRef.current = scene;
  estateRef.current = estate;
  projectNameRef.current = projectName;

  // Sync studio theme with Route F data-theme, da-f-theme storage, and `.dark` (Pascal Editor)
  useEffect(() => {
    const root = document.documentElement;
    const themeMode = studioTheme === 'paper' ? 'light' : 'dark';
    root.classList.add('theme-switching');
    root.setAttribute('data-theme', themeMode);
    root.dataset.studioTheme = studioTheme;
    if (themeMode === 'dark') {
      root.classList.add('dark', 'theme-graphite');
    } else {
      root.classList.remove('dark', 'theme-graphite');
    }
    try {
      window.localStorage.setItem('da-f-theme', themeMode);
    } catch {
      // Safe fallback when storage is unavailable
    }
    window.dispatchEvent(new CustomEvent('da:theme', { detail: { theme: themeMode } }));
    // Force immediate style recompute so buttons never freeze mid-transition over WebGL
    void root.offsetHeight;
    const raf = requestAnimationFrame(() => {
      root.classList.remove('theme-switching');
    });
    return () => {
      cancelAnimationFrame(raf);
      root.classList.remove('theme-switching');
    };
  }, [studioTheme]);

  // Default Pascal 3D walls to full-height architectural view ('up') rather than cutaway
  // and run a clean post-hydration commit after initial WebGL/KTX2 load settles.
  const [, setHydrationPulse] = useState(0);
  useEffect(() => {
    useViewer.getState().setWallMode('up');
    const t1 = window.setTimeout(() => {
      useViewer.getState().setWallMode('up');
      setHydrationPulse((v) => v + 1);
    }, 2400);
    const t2 = window.setTimeout(() => {
      setHydrationPulse((v) => v + 1);
    }, 5200);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [session.userId]);

  // Live metrics & Dual-Gate compliance report
  const metrics = useMemo(() => computeSceneMetrics(lot, scene), [lot, scene]);

  const report = useMemo(() => {
    const base = evaluateDualGateCompliance(lot, estate, design);
    return {
      ...base,
      totalGfaSqm: metrics.totalGfaSqm || base.totalGfaSqm,
      australianSquares: metrics.australianSquares || base.australianSquares,
      estimatedBuildCostAud:
        metrics.totalQsCostAud > 0 ? metrics.totalQsCostAud : base.estimatedBuildCostAud,
    };
  }, [lot, estate, design, metrics]);

  const solverOptions = useMemo(
    () => (solverOpen ? solveThreeArchitecturalOptions(lot, estate) : []),
    [solverOpen, lot, estate],
  );

  // @development-awareness/lab-contract companion app sync, single-use SSO handoff & zero-PII activity capture
  const isEmbeddedRef = useRef(false);
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const [userDesignEditSeq, setUserDesignEditSeq] = useState(0);
  const markUserDesignEdit = useCallback(() => {
    setUserDesignEditSeq((n) => n + 1);
  }, []);

  const handleInboundOsProject = useCallback((project: ProjectV2) => {
    setLot((prev) => ({
      ...prev,
      state: project.site.state,
      lga: project.site.lga ?? prev.lga,
      address: project.site.address ?? prev.address,
      parcelId: project.site.lotPlan ?? prev.parcelId,
      lat: project.site.coordinates?.lat ?? prev.lat,
      lng: project.site.coordinates?.lng ?? prev.lng,
      balRating: project.environment.bal ?? prev.balRating,
    }));
  }, []);

  const noopRenderChange = useCallback(() => {}, []);
  const handleBridgeModeChange = useCallback((embedded: boolean) => {
    isEmbeddedRef.current = embedded;
  }, []);
  const handleOsThemeChange = useCallback((theme: 'dark' | 'light') => {
    setStudioTheme(theme === 'light' ? 'paper' : 'graphite');
  }, []);
  const handleOsAuthSession = useCallback((nextSession: HomeLabUserSession) => {
    const prev = sessionRef.current;
    if (
      !prev.isGuest &&
      prev.userId === nextSession.userId &&
      prev.accessToken === nextSession.accessToken
    ) {
      return;
    }
    if (!prev.isGuest && prev.userId !== nextSession.userId) {
      resetOnEmptyRef.current = true;
    }
    if (prev.isGuest) {
      setActiveProjectId(null);
    }
    setSession(nextSession);
    setAuthModalOpen(false);
    setAuthNotice(null);
    setAiError(null);
    setStatusBanner({
      tone: 'ok',
      text: `Lab Account connected (${nextSession.displayName}). Cloud Sync active.`,
    });
  }, []);
  const handleOsAuthSignOut = useCallback(() => {
    if (sessionRef.current.isGuest) return;
    signOutUser();
    resetOnEmptyRef.current = true;
    setActiveProjectId(null);
    setAuthNotice(null);
    setSession(getOrCreateGuestSession());
    setStatusBanner({
      tone: 'info',
      text: 'Signed out from Lab Account. Returned to Local Studio storage on this device.',
    });
  }, []);
  const handleOsPatchRejected = useCallback((rejection: OsPatchRejectedMessageV2) => {
    setStatusBanner({
      tone: 'err',
      text: formatPatchRejectedNotice(rejection),
    });
  }, []);

  const { openCompanionApp, requestAuth, emitActivity } = useOSBridge({
    lot,
    design,
    report,
    scene,
    userDesignEditSeq,
    onInboundProject: handleInboundOsProject,
    onRenderStateChange: noopRenderChange,
    onBridgeModeChange: handleBridgeModeChange,
    onThemeChange: handleOsThemeChange,
    onAuthSession: handleOsAuthSession,
    onAuthSignOut: handleOsAuthSignOut,
    onPatchRejected: handleOsPatchRejected,
  });

  const promptForLabAuth = useCallback(
    (reason?: string) => {
      if (isEmbeddedRef.current) {
        requestAuth(reason);
        return;
      }
      if (reason) {
        setAuthNotice(reason);
      }
      setAuthModalOpen(true);
    },
    [requestAuth],
  );

  // Zero-PII milestone: app_loaded (once per studio mount)
  const appLoadedEmittedRef = useRef(false);
  useEffect(() => {
    if (appLoadedEmittedRef.current) return;
    appLoadedEmittedRef.current = true;
    emitActivity('app_loaded', isEmbeddedRef.current ? 'embedded' : 'standalone', {
      state: lotRef.current.state,
    });
  }, [emitActivity]);

  // Zero-PII milestone: compliance_audit (state + pass/hold) on status transitions
  const lastAuditSignatureRef = useRef('');
  useEffect(() => {
    const status = report.readyForSubmission ? 'pass' : 'hold';
    const sig = `${lot.state}:${status}:${report.gate1FailCount === 0}:${report.gate2FailCount === 0}`;
    if (sig === lastAuditSignatureRef.current) return;
    const timer = window.setTimeout(() => {
      lastAuditSignatureRef.current = sig;
      emitActivity('compliance_audit', status, {
        state: lot.state,
        status,
        gate1_pass: report.gate1FailCount === 0,
        gate2_pass: report.gate2FailCount === 0,
      });
    }, 650);
    return () => window.clearTimeout(timer);
  }, [emitActivity, lot.state, report.gate1FailCount, report.gate2FailCount, report.readyForSubmission]);

  // Sync URL back/forward navigation cleanly without remounting Pascal Editor
  useEffect(() => {
    const onPopState = () => {
      setActiveTab(readTabFromUrl());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateTab = useCallback((nextTab: WorkspaceTab) => {
    setActiveTab(nextTab);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', nextTab);
      window.history.pushState({ tab: nextTab }, '', url.toString());
    }
  }, []);

  // Push a HomeLab scene (or imported/saved Pascal SceneGraph) into Pascal Editor cleanly
  const pushSceneToPascal = useCallback(
    (
      nextScene: ArchitecturalScene,
      nextLot: LotGeometry,
      nextEstate: EstateGuidelineProfile,
      title: string,
      explicitPascalGraph?: SceneGraph | null,
    ) => {
      const graph =
        explicitPascalGraph ??
        compileArchitecturalSceneToPascal(nextScene, nextLot, nextEstate, title);
      pendingPascalGraphRef.current = graph;
      syncingToPascalRef.current = true;
      try {
        applySceneGraphToEditor(graph);
      } catch {
        // Editor may still be mounting; onLoad will apply pendingPascalGraphRef
      } finally {
        window.setTimeout(() => {
          syncingToPascalRef.current = false;
        }, 350);
      }
    },
    [],
  );

  // Initial Pascal Editor scene loader
  const handlePascalLoad = useCallback(async (): Promise<SceneGraph | null> => {
    if (pendingPascalGraphRef.current) {
      return pendingPascalGraphRef.current;
    }
    const compiled = compileArchitecturalSceneToPascal(
      sceneRef.current,
      lotRef.current,
      estateRef.current,
      projectNameRef.current,
    );
    pendingPascalGraphRef.current = compiled;
    return compiled;
  }, []);

  // Reconcile the Three.js scene slot once right after Pascal finishes initial scene load
  const sawLoadingRef = useRef(false);
  const initialRenderSyncedRef = useRef(false);
  const handlePascalLoaderChange = useCallback((loading: boolean) => {
    if (loading) {
      sawLoadingRef.current = true;
      return;
    }
    if (!sawLoadingRef.current || initialRenderSyncedRef.current) return;
    initialRenderSyncedRef.current = true;
    window.setTimeout(() => {
      useViewer.getState().setWallMode('up');
      setOverlaySyncTick((t) => t + 1);
    }, 300);
    window.setTimeout(() => {
      setOverlaySyncTick((t) => t + 1);
    }, 1800);
  }, []);

  // Subscribe to live Pascal Editor commits -> sync geometry back into Home.lab compliance & auto-draft
  useEffect(() => {
    let timer: number | null = null;
    const unsub = subscribeSceneCommits(() => {
      if (syncingToPascalRef.current) return;
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (syncingToPascalRef.current) return;
        const liveGraph = getLivePascalGraph();
        if (Object.keys(liveGraph.nodes ?? {}).length === 0) return;
        const prevScene = sceneRef.current;
        const extracted = extractArchitecturalSceneFromPascal(
          liveGraph,
          lotRef.current,
          prevScene,
        );
        const prevMetrics = computeSceneMetrics(lotRef.current, prevScene);
        const nextMetrics = computeSceneMetrics(lotRef.current, extracted);
        const geometryChanged =
          extracted.storeys !== prevScene.storeys ||
          extracted.dwellingCount !== prevScene.dwellingCount ||
          extracted.typology !== prevScene.typology ||
          Math.abs(nextMetrics.totalGfaSqm - prevMetrics.totalGfaSqm) >= 0.05 ||
          Math.abs(nextMetrics.footprintSqm - prevMetrics.footprintSqm) >= 0.05;
        setScene(extracted);
        setDesign((prev) => syncSceneToComplianceModel(prev, lotRef.current, extracted));
        setDraftTick((t) => t + 1);
        if (initialRenderSyncedRef.current && geometryChanged) {
          markUserDesignEdit();
        }
      }, 220);
    });
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      unsub();
    };
  }, [session.userId, markUserDesignEdit]);

  const skipNextDraftSaveRef = useRef(true);

  // Load workspace's strictly owner-isolated saved projects, auto-draft, & verify private ?project=<id> link
  useEffect(() => {
    let cancelled = false;
    workspaceHydratedRef.current = false;

    const loadUserWorkspace = async () => {
      setLoadingProjects(true);
      try {
        const list = await listUserProjects(session);
        if (cancelled) return;
        setSavedProjects(list);

        const draft = loadWorkspaceDraft(session.userId);
        const requestedId = readProjectIdFromUrl();

        if (requestedId) {
          const found = await getPrivateProjectById(session, requestedId);
          if (cancelled) return;
          if (!found) {
            setStatusBanner({
              tone: 'err',
              text: 'Access blocked: this private home design belongs to another account or no longer exists.',
            });
            if (session.isGuest) {
              setAuthNotice(
                'Sign in with the account that owns this home design to open a private project link.',
              );
            }
            const url = new URL(window.location.href);
            url.searchParams.delete('project');
            window.history.replaceState({}, '', url.toString());
          } else {
            skipNextDraftSaveRef.current = true;
            setActiveProjectId(found.id);
            setProjectName(found.name);
            setProjectNotes(found.notes);
            setLot(found.lot);
            setEstate(found.estate);
            setDesign(found.design);
            const restoredScene =
              found.scene ?? buildArchitecturalPreset('pavilion-4bed', found.lot, found.estate);
            setScene(restoredScene);
            pushSceneToPascal(
              restoredScene,
              found.lot,
              found.estate,
              found.name,
              (found.pascalSceneGraph as SceneGraph | undefined) ?? null,
            );
            setStatusBanner({
              tone: 'ok',
              text: `Loaded private design "${found.name}".`,
            });
          }
        } else if (draft && (list.length === 0 || draft.savedAt > list[0].updatedAt)) {
          skipNextDraftSaveRef.current = true;
          setActiveProjectId(draft.activeProjectId);
          setProjectName(draft.projectName);
          setProjectNotes(draft.projectNotes);
          setLot(draft.lot);
          setEstate(draft.estate);
          setDesign(draft.design);
          setScene(draft.scene);
          pushSceneToPascal(
            draft.scene,
            draft.lot,
            draft.estate,
            draft.projectName,
            (draft.pascalSceneGraph as SceneGraph | undefined) ?? null,
          );
        } else if (list.length > 0) {
          const latest = list[0];
          skipNextDraftSaveRef.current = true;
          setActiveProjectId(latest.id);
          setProjectName(latest.name);
          setProjectNotes(latest.notes);
          setLot(latest.lot);
          setEstate(latest.estate);
          setDesign(latest.design);
          const restoredScene =
            latest.scene ?? buildArchitecturalPreset('pavilion-4bed', latest.lot, latest.estate);
          setScene(restoredScene);
          pushSceneToPascal(
            restoredScene,
            latest.lot,
            latest.estate,
            latest.name,
            (latest.pascalSceneGraph as SceneGraph | undefined) ?? null,
          );
        } else if (resetOnEmptyRef.current) {
          skipNextDraftSaveRef.current = true;
          const freshScene = buildArchitecturalPreset('pavilion-4bed', DEFAULT_LOT, INITIAL_ESTATE);
          const freshBase = createInitialDesignForEstate(INITIAL_ESTATE, DEFAULT_LOT);
          const freshDesign = syncSceneToComplianceModel(freshBase, DEFAULT_LOT, freshScene);
          setActiveProjectId(null);
          setProjectName('Woodlea Pavilion Residence — Lot 4218');
          setProjectNotes(
            'Architect-considered 4-bed north-facing Australian Pavilion powered by @pascal-app/editor BIM.',
          );
          setLot(DEFAULT_LOT);
          setEstate(INITIAL_ESTATE);
          setScene(freshScene);
          setDesign(freshDesign);
          pushSceneToPascal(
            freshScene,
            DEFAULT_LOT,
            INITIAL_ESTATE,
            'Woodlea Pavilion Residence — Lot 4218',
          );
        }
      } catch {
        if (!cancelled) {
          setStatusBanner({
            tone: 'err',
            text: 'Unable to load your saved designs right now. Your active workspace remains ready.',
          });
        }
      } finally {
        resetOnEmptyRef.current = false;
        if (!cancelled) {
          workspaceHydratedRef.current = true;
          setLoadingProjects(false);
        }
      }
    };
    void loadUserWorkspace();
    return () => {
      cancelled = true;
    };
  }, [session, pushSceneToPascal]);

  // Debounced owner-scoped draft persistence so Pascal 2D/3D edits & settings survive hard refreshes
  useEffect(() => {
    if (!workspaceHydratedRef.current) return;
    if (skipNextDraftSaveRef.current) {
      skipNextDraftSaveRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      const liveGraph = getLivePascalGraph();
      saveWorkspaceDraft(session.userId, {
        activeProjectId,
        projectName,
        projectNotes,
        lot,
        estate,
        design,
        scene,
        pascalSceneGraph:
          Object.keys(liveGraph.nodes ?? {}).length > 0 ? liveGraph : undefined,
        savedAt: new Date().toISOString(),
      });
    }, 650);
    return () => window.clearTimeout(timer);
  }, [
    session.userId,
    activeProjectId,
    projectName,
    projectNotes,
    lot,
    estate,
    design,
    scene,
    draftTick,
  ]);

  // Preset switching
  const handleSelectPreset = useCallback(
    (presetId: TypologyPresetId) => {
      const meta = TYPOLOGY_PRESETS.find((p) => p.id === presetId);
      const nextLot: LotGeometry =
        presetId === 'townhome-row-3unit' && lot.widthM < 16
          ? { ...lot, widthM: 18, depthM: Math.max(30, lot.depthM) }
          : presetId === 'duplex-side-by-side' && lot.widthM < 14.5
            ? { ...lot, widthM: 15, depthM: Math.max(30, lot.depthM) }
            : presetId === 'narrow-courtyard-2st' && meta
              ? { ...lot, widthM: Math.min(lot.widthM, 12.5) }
              : lot;
      if (nextLot !== lot) setLot(nextLot);
      const nextScene = buildArchitecturalPreset(presetId, nextLot, estate);
      const baseDesign = createInitialDesignForEstate(estate, nextLot);
      const synced = syncSceneToComplianceModel(baseDesign, nextLot, nextScene);
      setScene(nextScene);
      setDesign(synced);
      markUserDesignEdit();
      pushSceneToPascal(nextScene, nextLot, estate, projectName);
      setStatusBanner({
        tone: 'info',
        text: `Loaded "${meta?.title ?? presetId}" directly into Pascal 2D/3D BIM.`,
      });
    },
    [lot, estate, projectName, pushSceneToPascal, markUserDesignEdit],
  );

  // Lot change with strict validation
  const handleLotChange = useCallback(
    (patch: Partial<LotGeometry>) => {
      const candidate: LotGeometry = { ...lot, ...patch };
      const err = validateLotBounds(candidate.widthM, candidate.depthM);
      if (err) {
        setLotValidationError(err);
        return;
      }
      setLotValidationError(null);
      setLot(candidate);
      const rebuilt = buildArchitecturalPreset(scene.typology, candidate, estate);
      const styled: ArchitecturalScene = {
        ...rebuilt,
        facadePalette: scene.facadePalette,
        roofType: scene.roofType,
        roofColour: scene.roofColour,
      };
      setScene(styled);
      setDesign((prev) => syncSceneToComplianceModel(prev, candidate, styled));
      markUserDesignEdit();
      pushSceneToPascal(styled, candidate, estate, projectName);
    },
    [
      lot,
      scene.typology,
      scene.facadePalette,
      scene.roofType,
      scene.roofColour,
      estate,
      projectName,
      pushSceneToPascal,
      markUserDesignEdit,
    ],
  );

  // State change -> dynamically updates Gate 2 statutory code & active trading estate
  const handleStateChange = useCallback(
    (nextState: AustralianState) => {
      const stateEstates = getEstatesForState(nextState);
      const nextEstate = stateEstates[0] ?? estate;
      const nextLot: LotGeometry = {
        ...lot,
        state: nextState,
        lga: nextEstate.lga,
        lat: nextEstate.lat,
        lng: nextEstate.lng,
      };
      setLot(nextLot);
      setEstate(nextEstate);
      const nextScene = buildArchitecturalPreset(scene.typology, nextLot, nextEstate);
      const base = createInitialDesignForEstate(nextEstate, nextLot);
      setScene(nextScene);
      setDesign(syncSceneToComplianceModel(base, nextLot, nextScene));
      markUserDesignEdit();
      pushSceneToPascal(nextScene, nextLot, nextEstate, projectName);
      emitActivity('estate_selected', nextState, { state: nextState });
      setStatusBanner({
        tone: 'info',
        text: `Switched jurisdiction to ${nextState} (${nextEstate.estateName}). Gate 1 & Gate 2 updated live.`,
      });
    },
    [lot, estate, scene.typology, projectName, pushSceneToPascal, emitActivity, markUserDesignEdit],
  );

  // Estate selection (catalog or custom uploaded/pasted guideline)
  const handleSelectEstate = useCallback(
    (nextEstate: EstateGuidelineProfile) => {
      const nextLot: LotGeometry = {
        ...lot,
        state: nextEstate.state,
        lga: nextEstate.lga,
        lat: nextEstate.lat,
        lng: nextEstate.lng,
      };
      setEstate(nextEstate);
      setLot(nextLot);
      const nextScene = buildArchitecturalPreset(scene.typology, nextLot, nextEstate);
      const base = createInitialDesignForEstate(nextEstate, nextLot);
      const synced = syncSceneToComplianceModel(base, nextLot, nextScene);
      setScene(nextScene);
      setDesign(synced);
      markUserDesignEdit();
      pushSceneToPascal(nextScene, nextLot, nextEstate, projectName);
      emitActivity('estate_selected', nextEstate.state, { state: nextEstate.state });
      navigateTab('studio');
      setStatusBanner({
        tone: 'ok',
        text: `Active trading estate set to ${nextEstate.estateName} (${nextEstate.state}). Covenant rules loaded into Gate 1.`,
      });
    },
    [lot, scene.typology, projectName, pushSceneToPascal, emitActivity, navigateTab, markUserDesignEdit],
  );

  const handleUpdateEstateRules = useCallback(
    (updatedEstate: EstateGuidelineProfile) => {
      setEstate(updatedEstate);
      setStatusBanner({
        tone: 'ok',
        text: `Updated covenant rules for ${updatedEstate.estateName}. Gate 1 re-evaluated live.`,
      });
    },
    [],
  );

  // Design parameter patch
  const handleDesignPatch = useCallback(
    (patch: Partial<HomeDesignModel>) => {
      for (const [k, v] of Object.entries(patch)) {
        if (typeof v === 'number' && (!Number.isFinite(v) || v < 0)) {
          setLotValidationError(`Invalid negative or non-numeric value for ${k}.`);
          return;
        }
      }
      setLotValidationError(null);
      setDesign((prev) => ({ ...prev, ...patch }));
      markUserDesignEdit();
      if (
        patch.roofType !== undefined ||
        patch.roofColour !== undefined ||
        patch.facadePalette !== undefined ||
        patch.roofPitchDeg !== undefined
      ) {
        setScene((prev) => {
          const next: ArchitecturalScene = {
            ...prev,
            roofType: patch.roofType ?? prev.roofType,
            roofColour: patch.roofColour ?? prev.roofColour,
            facadePalette: patch.facadePalette ?? prev.facadePalette,
            roofPitchDeg: patch.roofPitchDeg ?? prev.roofPitchDeg,
          };
          pushSceneToPascal(next, lotRef.current, estateRef.current, projectNameRef.current);
          return next;
        });
      }
    },
    [pushSceneToPascal, markUserDesignEdit],
  );

  const handleSceneStylePatch = useCallback(
    (patch: Partial<ArchitecturalScene>) => {
      setScene((prev) => {
        const next = { ...prev, ...patch };
        pushSceneToPascal(next, lotRef.current, estateRef.current, projectNameRef.current);
        return next;
      });
      markUserDesignEdit();
    },
    [pushSceneToPascal, markUserDesignEdit],
  );

  // 1-Click Dual-Gate AI Auto-Fix
  const handleAutoFixAll = useCallback(() => {
    const { nextDesign: fixed } = solveComplianceAutoFix(lot, estate, design);
    const rebuilt = buildArchitecturalPreset(scene.typology, lot, estate);
    const patchedScene: ArchitecturalScene = {
      ...rebuilt,
      roofType: fixed.roofType,
      roofPitchDeg: fixed.roofPitchDeg,
      roofColour: fixed.roofColour,
      facadePalette: fixed.facadePalette,
      drivewayWidthM: fixed.drivewayWidthM,
      cornerArticulationEnabled: fixed.cornerArticulationEnabled,
    };
    setScene(patchedScene);
    setDesign(fixed);
    markUserDesignEdit();
    pushSceneToPascal(patchedScene, lot, estate, projectName);
    setStatusBanner({
      tone: 'ok',
      text: 'Applied Dual-Gate Auto-Fix across Estate DAP & NCC 2022 Part H8. Pascal 3D model updated.',
    });
  }, [lot, estate, design, scene.typology, projectName, pushSceneToPascal, markUserDesignEdit]);

  // Apply 1 of the 3 Generative Lot Solver schemes
  const handleApplySolverOption = useCallback(
    (opt: GenerativeLotOption) => {
      const base = createInitialDesignForEstate(estate, lot);
      const synced = syncSceneToComplianceModel(base, lot, opt.scene);
      setScene(opt.scene);
      setDesign(synced);
      markUserDesignEdit();
      pushSceneToPascal(opt.scene, lot, estate, projectName);
      setSolverOpen(false);
      navigateTab('studio');
      setStatusBanner({
        tone: 'ok',
        text: `Loaded Option ${opt.optionLetter} (${opt.title}) into Pascal 2D/3D Studio — Dual-Gate 100% PASS.`,
      });
    },
    [estate, lot, projectName, pushSceneToPascal, navigateTab, markUserDesignEdit],
  );

  // AI Studio Partner prompt handler
  const handleSendPrompt = useCallback(
    (prompt: string) => {
      const trimmed = prompt.trim();
      if (!trimmed) {
        setAiError('Please enter a design question or instruction for the AI Studio Partner.');
        return;
      }
      if (aiBusy) return;
      setAiError(null);
      setAiNotice(null);
      const userMsg: AiChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        content: trimmed,
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, userMsg]);
      setAiBusy(true);
      void (async () => {
        try {
          const accessToken =
            session.provider === 'supabase' ? session.accessToken ?? null : null;
          const res = await queryAiDesignCopilot(trimmed, lot, estate, design, report, {
            accessToken,
          });
          if (res.requiresAuth) {
            const msg =
              res.notice ||
              'Sign in with your free Lab Account to use AI Studio Copilot and renders.';
            setAiError(msg);
            promptForLabAuth(msg);
            return;
          }
          if (res.quotaExceeded) {
            setAiError(
              res.notice ||
                'You have reached today’s AI usage limit. CAD, Dual-Gate compliance checks and exports remain unlimited.',
            );
            return;
          }
          if (res.aiOff) {
            setAiNotice(
              res.notice ||
                'AI is off. CAD, Dual-Gate compliance checks, and exports remain available.',
            );
          } else if (res.notice) {
            setAiNotice(res.notice);
          }
          const assistantMsg: AiChatMessage = {
            id: `a-${Date.now()}`,
            role: 'assistant',
            content: res.reply,
            timestamp: new Date().toISOString(),
            provider: res.provider,
            proposedActionLabel: res.proposedActionLabel,
            proposedPatch: res.proposedPatch,
          };
          setMessages((prev) => [...prev, assistantMsg]);
        } catch (err) {
          setAiError(
            err instanceof Error
              ? err.message
              : 'Unable to reach AI Studio Partner right now. Please retry.',
          );
        } finally {
          setAiBusy(false);
        }
      })();
    },
    [aiBusy, lot, estate, design, report, session.provider, session.accessToken, promptForLabAuth],
  );

  const handleApplyProposedPatch = useCallback(
    (messageId: string, patch: Partial<HomeDesignModel>) => {
      handleDesignPatch(patch);
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, applied: true } : m)),
      );
      setStatusBanner({
        tone: 'ok',
        text: 'Applied AI Studio Partner recommendation to active home design.',
      });
    },
    [handleDesignPatch],
  );

  // File Import handler (DXF / DWG / OpenBIM IFC via @pascal-app/ifc-converter / PDF / PNG / GeoJSON / KML)
  const handleImportSuccess = useCallback(
    (result: ImportExecutionResult) => {
      setImportedAsset(result.asset);
      const safeExt = extractSafeFileExtension(result.asset.fileName, result.asset.format);

      let nextLot = lot;
      if (result.suggestedLotPatch) {
        const candidate = { ...lot, ...result.suggestedLotPatch };
        if (!validateLotBounds(candidate.widthM, candidate.depthM)) {
          nextLot = candidate;
          setLot(candidate);
        }
      }

      let nextEstate = estate;
      if (result.extractedGuideline) {
        nextEstate = result.extractedGuideline;
        setEstate(result.extractedGuideline);
      }

      emitActivity('cad_imported', safeExt, {
        ext: safeExt,
        state: nextLot.state,
      });

      if (result.asset.pascalSceneGraph) {
        const pg = result.asset.pascalSceneGraph as SceneGraph;
        const extracted = extractArchitecturalSceneFromPascal(pg, nextLot, scene);
        setScene(extracted);
        setDesign((prev) =>
          syncSceneToComplianceModel(
            { ...prev, ...result.suggestedDesignPatch },
            nextLot,
            extracted,
          ),
        );
        markUserDesignEdit();
        pushSceneToPascal(extracted, nextLot, nextEstate, projectName, pg);
        setStatusBanner({
          tone: 'ok',
          text: result.plainEnglishSummary,
        });
        return;
      }

      if (result.asset.vectors && result.asset.vectors.length > 0) {
        const dxfWalls = convertDxfVectorsToWalls(result.asset.vectors, 1);
        if (dxfWalls.length > 0) {
          const nextScene: ArchitecturalScene = {
            ...scene,
            walls: dxfWalls,
          };
          setScene(nextScene);
          setDesign((prev) => syncSceneToComplianceModel(prev, nextLot, nextScene));
          markUserDesignEdit();
          pushSceneToPascal(nextScene, nextLot, nextEstate, projectName);
        }
      } else if (result.suggestedDesignPatch) {
        setDesign((prev) => ({ ...prev, ...result.suggestedDesignPatch }));
        markUserDesignEdit();
      }

      setStatusBanner({
        tone: 'ok',
        text: result.plainEnglishSummary,
      });
    },
    [lot, estate, scene, projectName, pushSceneToPascal, emitActivity, markUserDesignEdit],
  );

  const handleConvertDxfToWalls = useCallback(() => {
    if (!importedAsset?.vectors || importedAsset.vectors.length === 0) return;
    const dxfWalls = convertDxfVectorsToWalls(importedAsset.vectors, 1);
    if (dxfWalls.length === 0) return;
    const nextScene: ArchitecturalScene = { ...scene, walls: dxfWalls };
    setScene(nextScene);
    setDesign((prev) => syncSceneToComplianceModel(prev, lot, nextScene));
    markUserDesignEdit();
    pushSceneToPascal(nextScene, lot, estate, projectName);
    navigateTab('studio');
    setStatusBanner({
      tone: 'ok',
      text: `Converted ${dxfWalls.length} imported DXF wall segments into live Pascal 3D walls.`,
    });
  }, [importedAsset, scene, lot, estate, projectName, pushSceneToPascal, navigateTab, markUserDesignEdit]);

  const handleSyncMapLabSample = useCallback(() => {
    const sampleLot: LotGeometry = {
      ...lot,
      widthM: 16.0,
      depthM: 32.0,
      frontageType: 'corner',
      balRating: 'BAL-12.5',
      slopePct: 2.1,
    };
    setLot(sampleLot);
    const nextScene = buildArchitecturalPreset(scene.typology, sampleLot, estate);
    setScene(nextScene);
    setDesign((prev) => syncSceneToComplianceModel(prev, sampleLot, nextScene));
    markUserDesignEdit();
    pushSceneToPascal(nextScene, sampleLot, estate, projectName);
    navigateTab('studio');
    setStatusBanner({
      tone: 'ok',
      text: 'Synced sample 16 m × 32 m corner lot (BAL-12.5) from CutSheet.lab cadastre context.',
    });
  }, [lot, scene.typology, estate, projectName, pushSceneToPascal, navigateTab, markUserDesignEdit]);

  // Idempotent Private Project Save (works seamlessly in Local Studio guest mode and signed-in accounts)
  const handleSaveProject = useCallback(async () => {
    if (savingRef.current) return;
    const nameErr = validateProjectNameInput(projectName);
    if (nameErr) {
      setStatusBanner({ tone: 'err', text: nameErr });
      return;
    }
    const lotErr = validateLotBounds(lot.widthM, lot.depthM);
    if (lotErr) {
      setLotValidationError(lotErr);
      setStatusBanner({ tone: 'err', text: lotErr });
      return;
    }

    savingRef.current = true;
    setSaving(true);
    try {
      const livePascalGraph = getLivePascalGraph();
      const projectId =
        activeProjectId ??
        `proj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const idempotencyKey = activeProjectId
        ? `update-${activeProjectId}`
        : `create-${session.userId}-${projectName.trim().toLowerCase()}`;

      const saved = await saveUserProjectIdempotent(
        session,
        {
          id: projectId,
          idempotencyKey,
          name: projectName.trim(),
          notes: projectNotes,
          lot,
          estate,
          design,
          scene,
          pascalSceneGraph: livePascalGraph,
          importedAssetMeta: importedAsset
            ? {
                id: importedAsset.id,
                fileName: importedAsset.fileName,
                format: importedAsset.format,
                fileSizeBytes: importedAsset.fileSizeBytes,
                importedAt: importedAsset.importedAt,
                entityCount: importedAsset.entityCount,
                layers: importedAsset.layers,
                notes: importedAsset.notes,
                opacity: importedAsset.opacity,
                visible: importedAsset.visible,
              }
            : null,
          complianceSummary: {
            gfaSqm: report.totalGfaSqm,
            squares: report.australianSquares,
            gate1Passed: report.gate1FailCount === 0,
            gate2Passed: report.gate2FailCount === 0,
            overallScorePct: report.overallScorePct,
          },
        },
        idempotencyKey,
      );

      setActiveProjectId(saved.id);
      saveWorkspaceDraft(session.userId, {
        activeProjectId: saved.id,
        projectName: saved.name,
        projectNotes: saved.notes,
        lot: saved.lot,
        estate: saved.estate,
        design: saved.design,
        scene,
        pascalSceneGraph:
          Object.keys(livePascalGraph.nodes ?? {}).length > 0 ? livePascalGraph : undefined,
        savedAt: saved.updatedAt,
      });
      const updatedList = await listUserProjects(session);
      setSavedProjects(updatedList);
      const saveStorage: 'cloud' | 'local' =
        isSupabaseCloudConfigured() &&
        session.provider === 'supabase' &&
        Boolean(session.accessToken)
          ? 'cloud'
          : 'local';
      emitActivity('design_saved', saveStorage, {
        storage: saveStorage,
        state: lot.state,
      });
      setStatusBanner({
        tone: 'ok',
        text: session.isGuest
          ? `Saved "${saved.name}" to local studio storage (${report.readyForSubmission ? 'Dual-Gate PASS' : 'Draft'}).`
          : `Saved "${saved.name}" to your private vault (${report.readyForSubmission ? 'Dual-Gate PASS' : 'Draft'}).`,
      });
    } catch (err) {
      setStatusBanner({
        tone: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to save right now. Your active work has been preserved — please retry.',
      });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [
    session,
    projectName,
    projectNotes,
    lot,
    estate,
    design,
    scene,
    activeProjectId,
    importedAsset,
    report,
    emitActivity,
  ]);

  const handleOpenSavedProject = useCallback(
    (proj: SavedHomeProject) => {
      skipNextDraftSaveRef.current = true;
      setActiveProjectId(proj.id);
      setProjectName(proj.name);
      setProjectNotes(proj.notes);
      setLot(proj.lot);
      setEstate(proj.estate);
      setDesign(proj.design);
      const restoredScene =
        proj.scene ?? buildArchitecturalPreset('pavilion-4bed', proj.lot, proj.estate);
      setScene(restoredScene);
      markUserDesignEdit();
      pushSceneToPascal(
        restoredScene,
        proj.lot,
        proj.estate,
        proj.name,
        (proj.pascalSceneGraph as SceneGraph | undefined) ?? null,
      );
      saveWorkspaceDraft(session.userId, {
        activeProjectId: proj.id,
        projectName: proj.name,
        projectNotes: proj.notes,
        lot: proj.lot,
        estate: proj.estate,
        design: proj.design,
        scene: restoredScene,
        pascalSceneGraph: proj.pascalSceneGraph,
        savedAt: new Date().toISOString(),
      });
      navigateTab('studio');
      setStatusBanner({ tone: 'ok', text: `Opened "${proj.name}" in Pascal 2D/3D Studio.` });
    },
    [session.userId, pushSceneToPascal, navigateTab, markUserDesignEdit],
  );

  const handleDeleteSavedProject = useCallback(
    async (projectId: string) => {
      await deleteUserProject(session, projectId);
      const updated = await listUserProjects(session);
      setSavedProjects(updated);
      if (activeProjectId === projectId) {
        setActiveProjectId(null);
        clearWorkspaceDraft(session.userId);
      }
    },
    [session, activeProjectId],
  );

  const handleAuthenticated = useCallback(
    (nextSession: HomeLabUserSession) => {
      if (!session.isGuest && session.userId !== nextSession.userId) {
        resetOnEmptyRef.current = true;
      }
      if (session.isGuest) {
        setActiveProjectId(null);
      }
      setSession(nextSession);
      setAuthModalOpen(false);
      setAuthNotice(null);
      setAiError(null);
      setStatusBanner({
        tone: 'ok',
        text: `Signed in as ${nextSession.displayName}. Private account storage active.`,
      });
    },
    [session.isGuest, session.userId],
  );

  const handleSignOut = useCallback(() => {
    signOutUser();
    resetOnEmptyRef.current = true;
    setActiveProjectId(null);
    setAuthNotice(null);
    setSession(getOrCreateGuestSession());
    setStatusBanner({
      tone: 'info',
      text: 'Signed out. Returned to Local Studio storage on this device.',
    });
  }, []);

  // 1-Click 4-Sheet Landscape A3 Council / DAP PDF Export
  const handleDownloadA3DrawingSet = useCallback(async () => {
    try {
      const { downloadCouncilA3DrawingSetPdf } = await import(
        '../../engines/export/a3DrawingSetExport'
      );
      downloadCouncilA3DrawingSetPdf(projectName, lot, estate, scene, metrics, report);
      emitActivity('pack_exported', 'pdf', {
        format: 'pdf',
        pack: 'a3-drawing-set',
        state: lot.state,
      });
      setStatusBanner({
        tone: 'ok',
        text: '4-Sheet Landscape A3 Council / DAP Drawing Set (.PDF) downloaded.',
      });
    } catch {
      setStatusBanner({
        tone: 'err',
        text: 'Unable to build the 4-Sheet A3 PDF right now. Please retry.',
      });
    }
  }, [projectName, lot, estate, scene, metrics, report, emitActivity]);

  // 1-Click ArchViz Presentation Plate directly from Pascal's live 3D Canvas
  const handleCaptureArchVizPlate = useCallback(async () => {
    if (archVizBusyRef.current) return;
    const canvas =
      document.querySelector<HTMLCanvasElement>('[data-pascal-viewer-3d] canvas') ??
      document.querySelector<HTMLCanvasElement>('canvas');
    if (!canvas) {
      setStatusBanner({
        tone: 'err',
        text: 'Switch to a 3D view before capturing an ArchViz Presentation Plate.',
      });
      return;
    }
    archVizBusyRef.current = true;
    setArchVizBusy(true);
    try {
      const srcUrl = canvas.toDataURL('image/png');
      const plate = document.createElement('canvas');
      plate.width = 1600;
      plate.height = 960;
      const ctx = plate.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#FAFAF9';
      ctx.fillRect(0, 0, plate.width, plate.height);

      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.addEventListener('load', () => resolve(), { once: true });
        img.addEventListener('error', () => reject(new Error('Snapshot capture failed')), {
          once: true,
        });
        img.src = srcUrl;
      });

      ctx.save();
      ctx.filter = 'contrast(1.06) saturate(1.08)';
      ctx.drawImage(img, 36, 36, 1528, 804);
      ctx.restore();
      ctx.strokeStyle = '#09090B';
      ctx.lineWidth = 2;
      ctx.strokeRect(36, 36, 1528, 804);

      ctx.fillStyle = '#09090B';
      ctx.font = 'bold 22px "Hubot Sans", system-ui, sans-serif';
      ctx.fillText(projectName.toUpperCase(), 40, 885);
      ctx.fillStyle = '#484849';
      ctx.font = '14px "Geist Mono", ui-monospace, monospace';
      ctx.fillText(
        `${estate.estateName} (${lot.state}) · ${lot.widthM} m × ${lot.depthM} m · GFA ${report.totalGfaSqm} m² (${report.australianSquares} sq) · QS AUD $${report.estimatedBuildCostAud.toLocaleString('en-AU')}`,
        40,
        916,
      );

      ctx.fillStyle = report.readyForSubmission ? '#15803D' : '#B45309';
      ctx.font = 'bold 15px "Geist Mono", ui-monospace, monospace';
      ctx.textAlign = 'right';
      ctx.fillText(
        report.readyForSubmission
          ? 'DUAL-GATE DAP + NCC 2022 PASS · HOME.LAB'
          : `${report.gate1FailCount + report.gate2FailCount} COMPLIANCE ITEM(S) OPEN · HOME.LAB`,
        1560,
        888,
      );
      ctx.fillStyle = '#656566';
      ctx.font = '12px "Geist Mono", ui-monospace, monospace';
      ctx.fillText('DEVELOPMENT AWARENESS. LAB', 1560, 916);

      let finalUrl = plate.toDataURL('image/png');
      let provider = 'Home.lab · Pascal 3D ArchViz Plate';
      let plateNotice: string | undefined;

      const renderRes = await requestAiRenderEnhancement({
        imageDataUrl: finalUrl,
        style: studioTheme === 'graphite' ? 'golden-dusk' : 'pbr-daylight',
        summary: `${projectName} on ${estate.estateName} (${lot.state})`,
        accessToken: session.provider === 'supabase' ? session.accessToken ?? null : null,
      });

      if (renderRes.imageDataUrl) {
        finalUrl = renderRes.imageDataUrl;
        provider = 'Cloud Photoreal + Pascal 3D Plate';
      } else if (renderRes.requiresAuth) {
        const msg =
          renderRes.notice ||
          'Sign in with your free Lab Account to use AI Studio Copilot and renders.';
        plateNotice = msg;
        setStatusBanner({ tone: 'info', text: msg });
        promptForLabAuth(msg);
      } else if (renderRes.aiOff) {
        const msg =
          renderRes.notice ||
          'AI is off. CAD, Dual-Gate compliance checks, and exports remain available.';
        plateNotice = msg;
        setStatusBanner({ tone: 'info', text: msg });
      } else if (renderRes.quotaExceeded) {
        const msg =
          renderRes.notice ||
          'You have reached today’s AI usage limit. CAD, Dual-Gate compliance checks and exports remain unlimited.';
        plateNotice = msg;
        setStatusBanner({ tone: 'info', text: msg });
      } else if (renderRes.notice) {
        plateNotice = renderRes.notice;
        setStatusBanner({ tone: 'info', text: renderRes.notice });
      }

      setPlatePreview({
        dataUrl: finalUrl,
        provider,
        fileName: `${projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-archviz-plate.png`,
        ...(plateNotice ? { notice: plateNotice } : {}),
      });
    } catch {
      setStatusBanner({
        tone: 'err',
        text: 'Unable to capture the 3D viewport plate right now. Please retry.',
      });
    } finally {
      archVizBusyRef.current = false;
      setArchVizBusy(false);
    }
  }, [
    projectName,
    estate.estateName,
    lot,
    report,
    studioTheme,
    session.provider,
    session.accessToken,
    promptForLabAuth,
  ]);

  // Context value powering our custom Pascal v2 sidebar tabs & viewer toolbars
  const studioContextValue = useMemo<HomeLabStudioContextValue>(
    () => ({
      lot,
      estate,
      design,
      scene,
      metrics,
      report,
      overlookingAlerts: metrics.upperOverlookingAlerts,
      lifecycleStage,
      lotValidationError,
      messages,
      aiBusy,
      aiError,
      aiNotice,
      archVizBusy,
      showB17Prism,
      setShowB17Prism,
      onSelectPreset: handleSelectPreset,
      onLotChange: handleLotChange,
      onStateChange: handleStateChange,
      onDesignPatch: handleDesignPatch,
      onSceneStylePatch: handleSceneStylePatch,
      onOpenEstatesTab: () => navigateTab('estates'),
      onOpenSolverModal: () => setSolverOpen(true),
      onCaptureArchVizPlate: () => void handleCaptureArchVizPlate(),
      onSendPrompt: handleSendPrompt,
      onApplyProposedPatch: handleApplyProposedPatch,
      onAutoFixAll: handleAutoFixAll,
    }),
    [
      lot,
      estate,
      design,
      scene,
      metrics,
      report,
      lifecycleStage,
      lotValidationError,
      messages,
      aiBusy,
      aiError,
      aiNotice,
      archVizBusy,
      showB17Prism,
      handleSelectPreset,
      handleLotChange,
      handleStateChange,
      handleDesignPatch,
      handleSceneStylePatch,
      navigateTab,
      handleCaptureArchVizPlate,
      handleSendPrompt,
      handleApplyProposedPatch,
      handleAutoFixAll,
    ],
  );

  // Pascal v2 Sidebar Tabs combining Australian Studio panels + native Pascal BIM tools
  const sidebarTabs = useMemo<(SidebarTab & { component: React.ComponentType })[]>(
    () => [
      {
        id: 'homelab-audit',
        label: 'Audit & AI',
        section: 'Australian Studio',
        component: HomeLabAuditTabPanel,
        mobileDefaultSnap: 0.4,
        icon: <ShieldCheck className="h-4 w-4 text-[var(--studio-accent)]" />,
        mobileIcon: <ShieldCheck className="h-5 w-5" />,
      },
      {
        id: 'homelab-brief',
        label: 'Brief & Lot',
        section: 'Australian Studio',
        component: HomeLabBriefTabPanel,
        mobileDefaultSnap: 0.4,
        icon: <SlidersHorizontal className="h-4 w-4" />,
        mobileIcon: <SlidersHorizontal className="h-5 w-5" />,
      },
      {
        id: 'build',
        label: 'Build',
        section: 'Pascal 3D BIM',
        component: PascalBuildToolsPanel,
        mobileDefaultSnap: 0.4,
        icon: <Hammer className="h-4 w-4" />,
        mobileIcon: <Hammer className="h-5 w-5" />,
      },
      {
        id: 'paint',
        label: 'Paint',
        section: 'Pascal 3D BIM',
        component: PascalPaintToolsPanel,
        mobileDefaultSnap: 0.4,
        icon: <Palette className="h-4 w-4" />,
        mobileIcon: <Palette className="h-5 w-5" />,
      },
      {
        id: 'items',
        label: 'Items',
        section: 'Pascal 3D BIM',
        component: PascalItemsCatalogPanel,
        mobileDefaultSnap: 0.4,
        icon: <Package className="h-4 w-4" />,
        mobileIcon: <Package className="h-5 w-5" />,
      },
      {
        id: 'site',
        label: 'Scene',
        section: 'Pascal 3D BIM',
        component: () => null, // Built-in Pascal SitePanel
        mobileDefaultSnap: 0.4,
        icon: <Layers className="h-4 w-4" />,
        mobileIcon: <Layers className="h-5 w-5" />,
      },
      {
        id: 'settings',
        label: 'Config',
        section: 'Pascal 3D BIM',
        component: () => null, // Built-in Pascal SettingsPanel
        mobileDefaultSnap: 0.4,
        icon: <Settings className="h-4 w-4" />,
        mobileIcon: <Settings className="h-5 w-5" />,
      },
    ],
    [],
  );

  const mgaZone = getMga2020FromLng(estate.lng) ?? { mgaZone: 55, mgaEpsg: 'EPSG:7855' };
  const failCount = report.gate1FailCount + report.gate2FailCount;
  const isDark = studioTheme === 'graphite';

  // Stage Overlay for non-3D workspaces (keeps Pascal's WebGPU/WebGL canvas alive underneath)
  const stageOverlay =
    activeTab === 'studio' ? undefined : (
      <div className="h-full w-full overflow-y-auto bg-[var(--studio-canvas)] p-3 sm:p-5">
        <div className="mx-auto max-w-7xl">
          {activeTab === 'elevations' && (
            <ElevationsAndSectionView
              estate={estate}
              lot={lot}
              onExportA3Set={() => void handleDownloadA3DrawingSet()}
              projectName={projectName}
              report={report}
              scene={scene}
              theme={studioTheme}
            />
          )}
          {activeTab === 'schedules' && (
            <SchedulesAndQsPanel metrics={metrics} scene={scene} />
          )}
          {activeTab === 'estates' && (
            <EstateDiscoveryPanel
              activeEstate={estate}
              lot={lot}
              onChangeState={handleStateChange}
              onSelectEstate={handleSelectEstate}
              onUpdateEstateRules={handleUpdateEstateRules}
            />
          )}
          {activeTab === 'imports' && (
            <ImportHubPanel
              importedAsset={importedAsset}
              lot={lot}
              onClearImport={() => setImportedAsset(null)}
              onConvertDxfToWalls={handleConvertDxfToWalls}
              onImportSuccess={handleImportSuccess}
              onSyncMapLabSample={handleSyncMapLabSample}
            />
          )}
          {activeTab === 'exports' && (
            <ExportsAndHistoryPanel
              activeProjectId={activeProjectId}
              design={design}
              estate={estate}
              isGuest={Boolean(session.isGuest)}
              loadingProjects={loadingProjects}
              lot={lot}
              metrics={metrics}
              onDeleteProject={handleDeleteSavedProject}
              onOpenCompanion={openCompanionApp}
              onOpenProject={handleOpenSavedProject}
              onPackExported={(format, variant) =>
                emitActivity('pack_exported', format, {
                  format,
                  ...(variant ? { pack: variant } : {}),
                  state: lot.state,
                })
              }
              projectName={projectName}
              report={report}
              savedProjects={savedProjects}
              scene={scene}
            />
          )}
        </div>
      </div>
    );

  // Route F Studio Navbar mounted directly above Pascal Editor for 100% desktop + mobile parity
  const studioNavbar = (
    <header className="shrink-0 border-b border-[var(--studio-border)] bg-[var(--studio-surface)] text-[var(--studio-ink)]">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 px-2.5 sm:px-3.5 py-1.5">
        <div className="order-1 flex items-center gap-2.5 min-w-0">
          <svg
            aria-hidden="true"
            className="w-6 h-6 shrink-0 text-[var(--studio-ink)]"
            fill="none"
            stroke="currentColor"
            strokeLinecap="butt"
            strokeLinejoin="miter"
            strokeWidth="1.6"
            viewBox="0 0 24 24"
          >
            <path d="M2.5 8H21.5" />
            <path d="M5.8 19.9L12 8.25L18.2 19.9" />
          </svg>
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="font-display font-bold text-sm sm:text-[15px] tracking-[-0.02em] text-[var(--studio-ink)]">
                Home.lab
              </span>
              <a
                className="hidden sm:inline font-mono text-[10px] tracking-[0.04em] text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)] transition-colors"
                href="https://development-awareness-website.vercel.app"
                rel="noopener noreferrer"
                target="_blank"
              >
                Development Awareness. Lab
              </a>
              <span className="hidden xl:inline-flex items-center px-1.5 py-0.5 rounded-none bg-[var(--studio-surface-2)] border border-[var(--studio-border)] font-mono text-[9px] uppercase tracking-[0.06em] text-[var(--studio-ink-muted)]">
                {lot.state} · MGA{mgaZone.mgaZone} · PASCAL BIM
              </span>
            </div>
            <input
              aria-label="Project Name"
              type="text"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              maxLength={160}
              className="w-40 sm:w-64 bg-transparent text-[11px] text-[var(--studio-ink-muted)] focus:text-[var(--studio-ink)] focus:outline-none truncate"
            />
          </div>
        </div>

        <nav
          aria-label="Studio Workspaces"
          className="order-3 lg:order-2 flex w-full lg:w-auto items-center gap-0.5 overflow-x-auto no-scrollbar max-w-full py-0.5"
        >
          {(
            [
              ['studio', '3D & 2D Studio'],
              ['elevations', 'Elevations & A–A’'],
              ['schedules', 'Schedules & QS'],
              ['estates', 'Trading Estates'],
              ['imports', 'CAD / BIM Imports'],
              ['exports', 'Exports & History'],
            ] as const
          ).map(([tabKey, label]) => (
            <button
              key={tabKey}
              type="button"
              onClick={() => navigateTab(tabKey)}
              className={`px-2.5 py-1 rounded-none font-mono text-[10px] uppercase tracking-[0.05em] whitespace-nowrap cursor-pointer border ${
                activeTab === tabKey
                  ? 'border-[var(--studio-ink)] bg-[var(--studio-ink)] text-[var(--studio-bg)] font-semibold'
                  : 'border-transparent text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)] hover:border-[var(--studio-border)] hover:bg-[var(--studio-surface-2)]'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="order-2 lg:order-3 flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setSolverOpen(true)}
            className="hidden md:inline-flex h-8 items-center gap-1.5 px-2.5 rounded-none border border-[var(--studio-border-strong)] bg-[var(--studio-surface-2)] text-[var(--studio-ink)] hover:border-[var(--studio-accent)] hover:text-[var(--studio-accent)] text-[11px] font-medium cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--studio-accent)]" />
            <span>Solve Lot</span>
          </button>

          <button
            type="button"
            aria-label={isDark ? 'Switch to light paper theme' : 'Switch to dark theme'}
            data-mode={isDark ? 'dark' : 'light'}
            onClick={() => setStudioTheme((t) => (t === 'paper' ? 'graphite' : 'paper'))}
            title={isDark ? 'Switch to light paper theme' : 'Switch to dark theme'}
            className="h-8 w-8 rounded-full border border-[var(--studio-border-strong)] bg-transparent flex items-center justify-center text-[var(--studio-ink)] hover:bg-[var(--sel)] cursor-pointer shrink-0"
          >
            <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24">
              <circle
                cx="12"
                cy="12"
                fill="none"
                r="7.5"
                stroke="currentColor"
                strokeWidth="1.5"
              />
              <path
                d="M12 4.5a7.5 7.5 0 0 1 0 15Z"
                fill="currentColor"
                style={{
                  transformOrigin: '12px 12px',
                  transform: isDark ? 'rotate(0deg)' : 'rotate(180deg)',
                  transition: 'transform 0.45s cubic-bezier(.2,.7,.1,1)',
                }}
              />
            </svg>
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveProject()}
            className="inline-flex h-8 items-center gap-1.5 px-3 rounded-none bg-[var(--studio-accent)] hover:bg-[var(--studio-accent-hover)] text-[var(--studio-accent-ink)] text-xs font-semibold disabled:opacity-60 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving...' : 'Save Design'}</span>
          </button>

          {session.isGuest ? (
            <button
              type="button"
              onClick={() => promptForLabAuth()}
              title="Optional Cloud Sync and private account storage"
              className="inline-flex h-8 items-center gap-1.5 px-2.5 rounded-none border border-[var(--studio-border)] bg-transparent text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)] hover:border-[var(--studio-border-strong)] font-mono text-[10px] uppercase tracking-[0.04em] cursor-pointer"
            >
              <Cloud className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Cloud Sync</span>
            </button>
          ) : (
            <div className="inline-flex items-center gap-1">
              <span
                className="hidden xl:inline-flex h-8 items-center px-2 border border-[var(--studio-border)] bg-[var(--studio-surface-2)] font-mono text-[10px] text-[var(--studio-ink-muted)] max-w-[120px] truncate"
                title={session.email}
              >
                {session.displayName}
              </span>
              <button
                type="button"
                title={`Sign out (${session.email})`}
                aria-label="Sign out"
                onClick={handleSignOut}
                className="inline-flex h-8 items-center gap-1 px-2 rounded-none border border-[var(--studio-border)] bg-transparent text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)] hover:border-[var(--studio-border-strong)] font-mono text-[10px] uppercase tracking-[0.04em] cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sign out</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Row 2: Practice Depth + Live Architectural Telemetry Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--studio-border)] bg-[var(--studio-surface-2)]/80 px-2.5 sm:px-3.5 py-1 text-[11px]">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <span className="hidden md:inline font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--studio-ink-soft)]">
            Practice Depth:
          </span>
          <div className="hidden sm:flex items-center gap-1">
            {PRACTICE_STAGES.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setLifecycleStage(st.id)}
                className={`px-2 py-0.5 rounded-none text-[10px] font-mono cursor-pointer border ${
                  lifecycleStage === st.id
                    ? 'bg-[var(--studio-surface)] text-[var(--studio-ink)] border-[var(--studio-border-strong)] font-semibold'
                    : 'border-transparent text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)]'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
          <select
            aria-label="Practice Depth"
            value={lifecycleStage}
            onChange={(e) => setLifecycleStage(e.target.value as LifecycleStage)}
            className="sm:hidden rounded-none border border-[var(--studio-border)] bg-[var(--studio-surface)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--studio-ink)]"
          >
            {PRACTICE_STAGES.map((st) => (
              <option key={st.id} value={st.id}>
                {st.short}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] text-[var(--studio-ink-muted)] tabular-nums">
          <span>
            <strong className="text-[var(--studio-ink)]">{report.totalGfaSqm} m²</strong> (
            {report.australianSquares} sq)
          </span>
          <span>·</span>
          <span>Cover {report.siteCoveragePct}%</span>
          <span className="hidden sm:inline">·</span>
          <span className="hidden sm:inline">
            QS{' '}
            <strong className="text-[var(--studio-ink)]">
              ${report.estimatedBuildCostAud.toLocaleString('en-AU')}
            </strong>
          </span>
          <span>·</span>
          <span
            className="inline-flex items-center gap-1 font-semibold"
            style={{ color: report.readyForSubmission ? 'var(--studio-ok)' : 'var(--studio-err)' }}
          >
            {report.readyForSubmission ? (
              <>
                <CheckCircle2 className="w-3 h-3" />
                DUAL-GATE PASS
              </>
            ) : (
              <>
                <Building2 className="w-3 h-3" />
                {failCount} ALERT{failCount === 1 ? '' : 'S'}
              </>
            )}
          </span>
        </div>
      </div>

      {statusBanner && (
        <div
          role={statusBanner.tone === 'err' ? 'alert' : 'status'}
          className="flex items-center justify-between gap-2 border-t px-3 py-1.5 text-xs"
          style={{
            borderColor:
              statusBanner.tone === 'err'
                ? 'var(--studio-err)'
                : statusBanner.tone === 'ok'
                  ? 'var(--studio-ok)'
                  : 'var(--studio-border)',
            backgroundColor:
              statusBanner.tone === 'err'
                ? 'var(--studio-err-bg)'
                : statusBanner.tone === 'ok'
                  ? 'var(--studio-ok-bg)'
                  : 'var(--studio-surface-2)',
            color:
              statusBanner.tone === 'err'
                ? 'var(--studio-err)'
                : statusBanner.tone === 'ok'
                  ? 'var(--studio-ok)'
                  : 'var(--studio-ink)',
          }}
        >
          <span>{statusBanner.text}</span>
          <button
            type="button"
            aria-label="Dismiss status notice"
            onClick={() => setStatusBanner(null)}
            className="p-0.5 hover:opacity-75 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </header>
  );

  return (
    <HomeLabStudioContext.Provider value={studioContextValue}>
      <div
        className={`flex flex-col h-dvh w-screen overflow-hidden bg-[var(--studio-canvas)] text-[var(--studio-ink)] ${
          isDark ? 'dark theme-graphite' : ''
        }`}
        data-theme={isDark ? 'dark' : 'light'}
      >
        {studioNavbar}

        <div className="relative flex-1 min-h-0 w-full overflow-hidden">
          <div
            aria-hidden={activeTab !== 'studio'}
            className={
              activeTab === 'studio'
                ? 'h-full w-full'
                : 'h-full w-full invisible pointer-events-none'
            }
          >
            <Editor
              columnTabId="homelab-audit"
              disablePostFx={false}
              floorplanSceneSlot={
                <PascalLotOverlay2D lot={lot} report={report} sceneData={scene} />
              }
              guardAgainstSceneWipe
              layoutVersion="v2"
              navbarSlot={null}
              onLoad={handlePascalLoad}
              onLoaderChange={handlePascalLoaderChange}
              onSave={async () => {
                // Host manages explicit owner-isolated saves via Save Design button & auto-draft
              }}
              projectId={activeProjectId ?? 'homelab-active'}
              projectName={projectName}
              sidebarTabs={sidebarTabs}
              viewerSceneSlot={
                <PascalResCodeOverlay3D
                  key={overlaySyncTick}
                  lot={lot}
                  report={report}
                  sceneData={scene}
                  showB17Prism={showB17Prism}
                />
              }
              viewerToolbarLeft={activeTab === 'studio' ? <PascalViewerToolbarLeft /> : null}
              viewerToolbarRight={activeTab === 'studio' ? <PascalViewerToolbarRight /> : null}
            />
          </div>

          {/* Non-3D commercial workspaces sit cleanly at z-[80] above Pascal's mobile bottom sheet & dock */}
          {stageOverlay && (
            <div className="absolute inset-0 z-[80] overflow-hidden bg-[var(--studio-canvas)]">
              {stageOverlay}
            </div>
          )}
        </div>

        {solverOpen && (
          <LotSolverModal
            estate={estate}
            lot={lot}
            onApplyOption={handleApplySolverOption}
            onClose={() => setSolverOpen(false)}
            options={solverOptions}
          />
        )}

        {authModalOpen && (
          <AuthWelcomeScreen
            accessDeniedNotice={authNotice}
            onAuthenticated={handleAuthenticated}
            onClose={() => setAuthModalOpen(false)}
          />
        )}

        {platePreview && (
          <div
            aria-label="ArchViz Presentation Plate Preview"
            aria-modal="true"
            role="dialog"
            className="fixed inset-0 z-[95] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div className="w-full max-w-4xl rounded-none border border-[var(--studio-border-strong)] bg-[var(--studio-surface)] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-[var(--studio-accent)]" />
                  <div>
                    <div className="font-display text-sm font-bold text-[var(--studio-ink)]">
                      Architectural Presentation Plate
                    </div>
                    <div className="text-[11px] font-mono text-[var(--studio-ink-muted)]">
                      {platePreview.provider} · 1600 × 960 PNG
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    download={platePreview.fileName}
                    href={platePreview.dataUrl}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-none bg-[var(--studio-accent)] text-[var(--studio-accent-ink)] text-xs font-semibold hover:bg-[var(--studio-accent-hover)]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Plate .PNG
                  </a>
                  <button
                    type="button"
                    aria-label="Close plate preview"
                    onClick={() => setPlatePreview(null)}
                    className="p-1.5 rounded-none border border-[var(--studio-border)] text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              {platePreview.notice && (
                <div
                  role="status"
                  className="rounded-none border px-3 py-2 text-xs"
                  style={{
                    borderColor: 'var(--studio-warn)',
                    backgroundColor: 'var(--studio-warn-bg)',
                    color: 'var(--studio-ink)',
                  }}
                >
                  {platePreview.notice}
                </div>
              )}
              <img
                alt="High-resolution graded architectural presentation plate"
                className="w-full h-auto rounded-none border border-[var(--studio-border)]"
                src={platePreview.dataUrl}
              />
            </div>
          </div>
        )}
      </div>
    </HomeLabStudioContext.Provider>
  );
}
